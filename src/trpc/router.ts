import { initTRPC } from '@trpc/server';
import { observable } from '@trpc/server/observable';
import { z } from 'zod';
import { RtAudio } from 'audify';
import { ConfigManager } from '../util/configManager';
import { Speech } from '../speech';
import { GoogleV1 } from '../engines/GoogleV1';
import { GoogleV2 } from '../engines/GoogleV2';
import { April } from '../engines/April';
import { captionBus, micBus, displayCtrlBus, watchdogBus, MicStatusPayload, DisplayControlEvent } from '../util/eventBus';
import { Frame } from '../types/Frame';
import { Context, createContext } from './context';
import { CloudSync } from '../util/cloudSync';
import { YouTubeCaptionPusher } from '../util/youtubeCaptionPusher';
import { LAYOUT_KEYS, MAX_OUTPUT } from '../frontend/shared/outputs';

const outputNumber = z.number().int().min(0).max(MAX_OUTPUT);
const outputName = z.string().trim().min(1).max(60);

export interface RouterDeps {
    config: ConfigManager;
    cloudSync: CloudSync;
    youtubeCaptionPusher: YouTubeCaptionPusher;
    getSpeechServices: () => Speech<GoogleV1 | GoogleV2 | April>[];
    getRtAudio: () => RtAudio;
    restart: () => void;
    onDisplayConnect: () => void;
    onDisplayDisconnect: () => void;
    onSettingsConnect: () => void;
    onSettingsDisconnect: () => void;
}

export function createAppRouter(deps: RouterDeps) {
    const t = initTRPC.context<Context>().create();
    const router = t.router;
    const publicProcedure = t.procedure;

    // Output and Global changes reach caption pages and pushers without a restart.
    function saveOutputs() {
        deps.config.save();
        displayCtrlBus.emit('event', { type: 'config' });
        deps.youtubeCaptionPusher.reconcile();
        deps.cloudSync.pushConfig();
    }

    return router({
        config: router({
            get: publicProcedure.query(() => {
                return deps.config.get();
            }),
            set: publicProcedure
                .input(z.object({ key: z.string(), value: z.string() }))
                .mutation(({ input }) => {
                    deps.config.set(input.key, input.value);
                    deps.config.save();
                    displayCtrlBus.emit('event', { type: 'config' });
                    deps.cloudSync.pushConfig();
                }),
            setJson: publicProcedure
                .input(z.object({ key: z.string(), value: z.any() }))
                .mutation(({ input }) => {
                    if (input.key === 'server.google') {
                        deps.config.server.google = input.value;
                    }
                    deps.config.save();
                    displayCtrlBus.emit('event', { type: 'config' });
                    deps.cloudSync.pushConfig();
                }),
            setArray: publicProcedure
                .input(z.object({ key: z.enum(['transcription.filter', 'transcription.phraseSets']), value: z.array(z.string()) }))
                .mutation(({ input }) => {
                    if (input.key === 'transcription.filter') {
                        deps.config.transcription.filter = input.value;
                    } else {
                        deps.config.transcription.phraseSets = input.value;
                    }
                    deps.config.save();
                    deps.cloudSync.pushConfig();
                }),
            setInputs: publicProcedure
                .input(z.array(z.any()))
                .mutation(({ input }) => {
                    deps.config.transcription.inputs = input as any;
                    deps.config.save();
                    deps.cloudSync.pushConfig();
                }),
        }),

        display: router({
            // output absent = every output.
            hide: publicProcedure
                .input(z.object({ value: z.boolean(), output: outputNumber.optional() }))
                .mutation(({ input }) => {
                    deps.config.setHidden(input.output, input.value);
                    deps.config.save();
                    displayCtrlBus.emit('event', { type: 'hide', value: input.value, output: input.output });
                    deps.cloudSync.pushConfig();
                }),
            clear: publicProcedure
                .input(z.object({ output: outputNumber.optional() }).optional())
                .mutation(({ input }) => {
                    displayCtrlBus.emit('event', { type: 'clear', output: input?.output });
                }),
            // One layout value for one caption output (output 0 = display.*).
            setLayout: publicProcedure
                .input(z.object({
                    output: outputNumber,
                    key: z.enum(LAYOUT_KEYS),
                    value: z.string().max(200),
                }))
                .mutation(({ input }) => {
                    deps.config.setLayout(input.output, input.key, input.value);
                    deps.config.save();
                    displayCtrlBus.emit('event', { type: 'config' });
                    deps.cloudSync.pushConfig();
                }),
            // One layout value for every output (the All view).
            setLayoutAll: publicProcedure
                .input(z.object({ key: z.enum(LAYOUT_KEYS), value: z.string().max(200) }))
                .mutation(({ input }) => {
                    deps.config.setLayoutAll(input.key, input.value);
                    deps.config.save();
                    displayCtrlBus.emit('event', { type: 'config' });
                    deps.cloudSync.pushConfig();
                }),
        }),

        outputs: router({
            add: publicProcedure
                .input(z.object({ name: outputName }))
                .mutation(({ input }) => {
                    const id = deps.config.addOutput(input.name);
                    saveOutputs();
                    return { id };
                }),
            rename: publicProcedure
                .input(z.object({ output: outputNumber, name: outputName }))
                .mutation(({ input }) => {
                    deps.config.renameOutput(input.output, input.name);
                    saveOutputs();
                }),
            remove: publicProcedure
                .input(z.object({ output: outputNumber.min(1) }))
                .mutation(({ input }) => {
                    deps.config.removeOutput(input.output);
                    saveOutputs();
                }),
        }),

        inputs: router({
            // Takes effect without a restart: routing reads the config per frame.
            setGlobal: publicProcedure
                .input(z.object({ id: z.number().int(), global: z.boolean() }))
                .mutation(({ input }) => {
                    deps.config.setGlobal(input.id, input.global);
                    saveOutputs();
                }),
        }),

        server: router({
            restart: publicProcedure.mutation(() => {
                console.log('[RESTART] triggered via TRPC server.restart mutation');
                deps.restart();
            }),
            // The display page's watchdog reports here before it reloads or
            // restarts, so /api/events clients can see it fire.
            watchdogFired: publicProcedure
                .input(z.object({ action: z.enum(['reload', 'restart']), reason: z.string().max(500) }))
                .mutation(({ input }) => {
                    console.log(`[WATCHDOG] ${input.action}: ${input.reason}`);
                    watchdogBus.emit('fired', input);
                }),
        }),

        devices: router({
            list: publicProcedure.query(() => {
                return deps.getRtAudio().getDevices();
            }),
        }),

        cloud: router({
            connect: publicProcedure
                .input(z.object({ pin: z.string() }))
                .mutation(async ({ input }) => {
                    return deps.cloudSync.connect(input.pin);
                }),
            disconnect: publicProcedure
                .mutation(() => {
                    deps.cloudSync.disconnect();
                }),
            status: publicProcedure.query(() => {
                return {
                    connected: !!deps.config.server.cloud.deviceToken,
                    deviceName: deps.config.server.cloud.deviceName,
                };
            }),
        }),

        // output absent = output 0 (the AV Assistant and cloud set output 0).
        youtubeCaptions: router({
            setUrl: publicProcedure
                .input(z.object({ url: z.string().nullable(), output: outputNumber.optional() }))
                .mutation(({ input }) => {
                    const url = input.url && input.url.trim() ? input.url.trim() : null;
                    deps.config.setYouTube(input.output ?? 0, { url });
                    deps.config.save();
                    deps.youtubeCaptionPusher.reconcile();
                    deps.cloudSync.pushConfig();
                }),
            setEnabled: publicProcedure
                .input(z.object({ enabled: z.boolean(), output: outputNumber.optional() }))
                .mutation(({ input }) => {
                    deps.config.setYouTube(input.output ?? 0, { enabled: input.enabled });
                    deps.config.save();
                    deps.youtubeCaptionPusher.reconcile();
                    deps.cloudSync.pushConfig();
                }),
            pushStatus: publicProcedure
                .input(z.object({ output: outputNumber.optional() }).optional())
                .query(({ input }) => {
                    return deps.youtubeCaptionPusher.getStatus(input?.output ?? 0);
                }),
            pushStatusAll: publicProcedure.query(() => {
                return deps.youtubeCaptionPusher.getAllStatus();
            }),
        }),

        volumes: publicProcedure.subscription(() => {
            return observable<{ devices: { id: number; volume: number; threshold: number; state: number; error?: string; }[] }>((emit) => {
                deps.onSettingsConnect();

                const interval = setInterval(() => {
                    const services = deps.getSpeechServices();
                    emit.next({
                        devices: services.map(s => ({
                            id: s.inputConfig.id,
                            volume: Math.round(s.volume),
                            threshold: Math.round(s.effectiveThreshold),
                            state: s.getState,
                            error: s.getLastError,
                        })),
                    });
                }, 50);

                return () => {
                    clearInterval(interval);
                    deps.onSettingsDisconnect();
                };
            });
        }),

        captions: publicProcedure.subscription(() => {
            return observable<Frame>((emit) => {
                deps.onDisplayConnect();

                const handler = (frame: Frame) => emit.next(frame);
                captionBus.on('frame', handler);

                return () => {
                    captionBus.off('frame', handler);
                    deps.onDisplayDisconnect();
                };
            });
        }),

        micStatus: publicProcedure.subscription(() => {
            return observable<MicStatusPayload>((emit) => {
                const handler = (payload: MicStatusPayload) => emit.next(payload);
                micBus.on('status', handler);
                return () => {
                    micBus.off('status', handler);
                };
            });
        }),

        displayControl: publicProcedure.subscription(() => {
            return observable<DisplayControlEvent>((emit) => {
                const handler = (event: DisplayControlEvent) => emit.next(event);
                displayCtrlBus.on('event', handler);
                return () => {
                    displayCtrlBus.off('event', handler);
                };
            });
        }),
    });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

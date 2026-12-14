import { existsSync, mkdirSync, appendFileSync } from 'fs';
import { RtAudio, RtAudioApi } from 'audify';
import { Server } from './server';
import { Speech, StreamingState } from './speech';
import { ConfigManager } from './util/configManager';
import { InputConfig } from './types/Config';
import { updateBadWordsList, updateTransformations } from './util/downloadBadWordsFIM';
import { update } from './util/updater';
import { GoogleV2 } from './engines/GoogleV2';
import { GoogleV1 } from './engines/GoogleV1';
import { April, downloadDependencies } from './engines/April';
import { createAppRouter } from './trpc/router';
import { micBus, errorBus, engineBus } from './util/eventBus';
import { AvEventHub } from './util/avEvents';
import { YouTubeCaptionPusher } from './util/youtubeCaptionPusher';
import { inputLabel } from './frontend/shared/outputs';

// Fallback listener so Node.js doesn't crash if no other handler is registered
// (e.g. when cloud sync init fails and subscribeErrors() is never called)
errorBus.on('error', (err) => {
    console.error('Speech engine error (unrelayed):', err.message, err.context ?? '');
});
import { CloudSync } from './util/cloudSync';

export const PROGRAM_FOLDER = process.platform === 'win32'
    ? process.env.APPDATA + '/live-captions'
    : process.env.HOME + '/.config/live-captions';

let server: Server;
let cloudSync: CloudSync | null = null;
let youtubeCaptionPusher: YouTubeCaptionPusher | null = null;

let speechServices: Speech<GoogleV1 | GoogleV2 | April>[] = [];
let isStarting: boolean = false;
let currentConfig: ConfigManager | null = null;

// Optional event stream for the FIM AV Assistant (GET /api/events). Created
// once so connected clients survive a restart and see it happen.
const avEvents = new AvEventHub({
    version: require('../package.json').version as string,
    getYouTubeStatus: () => youtubeCaptionPusher?.getStatus() ?? null,
    getConfig: () => currentConfig?.get() ?? null,
    getInputs: () => {
        const inputs = (currentConfig?.transcription.inputs ?? []) as InputConfig[];
        return inputs.map(i => {
            const s = speechServices.find(s => s.inputConfig.id === i.id);
            return {
                id: i.id,
                deviceName: i.deviceName ?? null,
                // The event stream's speaker field carries the device and channel label.
                speaker: inputLabel(i),
                active: !!s && s.volume >= s.effectiveThreshold,
            };
        });
    },
});

// The app runs as a windowless packaged exe, so anything printed to stderr on a
// crash is invisible. Persist crashes to a log file in the program folder so a
// silent quit can actually be diagnosed after the fact. Logging-only - we do NOT
// swallow the error, so behavior is otherwise unchanged.
function crashLog(kind: string, err: unknown): void {
    const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
    const line = `[${new Date().toISOString()}] ${kind}: ${detail}\n`;
    try {
        if (!existsSync(PROGRAM_FOLDER)) mkdirSync(PROGRAM_FOLDER, { recursive: true });
        appendFileSync(PROGRAM_FOLDER + '/crash.log', line);
    } catch { /* last resort - nothing we can do */ }
    console.error(line);
}
process.on('uncaughtException', (err) => crashLog('uncaughtException', err));
process.on('unhandledRejection', (err) => crashLog('unhandledRejection', err));

if (!process.argv.includes('--skip-update-check')) {
    update().then(start).catch((err) => crashLog('startup', err));
} else {
    start().catch((err) => crashLog('startup', err));
}

let volumeInterval: NodeJS.Timeout;
let updateInterval: NodeJS.Timeout;

async function start() {
    // Prevent multiple simultaneous start() calls
    if (isStarting) {
        console.log('start() already in progress, skipping duplicate call');
        return;
    }
    isStarting = true;
    engineBus.emit('state', { state: 'restarting', error: null });
    // Create program folder
    if (!existsSync(PROGRAM_FOLDER)) {
        mkdirSync(PROGRAM_FOLDER);
        console.log('Created ' + PROGRAM_FOLDER);
    }

    // Generate/load config
    const config = new ConfigManager(PROGRAM_FOLDER + '/config.json');
    currentConfig = config;
    try {
        await updateBadWordsList(config);
        await updateTransformations(config);
    } catch (err) {
        console.error('Failed to update bad words list or transformations', err);
    }

    const engine = config.transcription.engine;

    if (engine === 'april') {
        await downloadDependencies();
    }

    // Kill server and speeches if they're already running
    if (server) {
        server.stop();
    }

    if (engine === 'april' && speechServices.length > 0) {
        let promises = [];
        for (let speech of speechServices) {
            promises.push(speech.destroy());
        }
        await Promise.all(promises);
    } else {
        for (let speech of speechServices) {
            speech.destroy();
        }
    }
    speechServices = [];


    // Create a asio interface
    const rtAudio = new RtAudio(RtAudioApi.WINDOWS_WASAPI);

    let noClientsPauseTimer: NodeJS.Timeout | undefined;

    function cancelPauseTimer() {
        if (noClientsPauseTimer) {
            clearTimeout(noClientsPauseTimer);
            noClientsPauseTimer = undefined;
        }
    }

    // Track subscription counts for pause/suspend scheduling
    let displaySubCount = 0;
    let settingsSubCount = 0;

    function schedulePauseIfEmpty() {
        // Pause only after 30s with no display or settings clients at all
        if (displaySubCount > 0 || settingsSubCount > 0) {
            cancelPauseTimer();
        } else if (!noClientsPauseTimer) {
            noClientsPauseTimer = setTimeout(() => {
                noClientsPauseTimer = undefined;
                console.log('No clients for 30s - pausing speech engines');
                speechServices.forEach(s => s.suspend());
            }, 30000);
        }
    }

    cloudSync?.stopConnections();
    cloudSync = new CloudSync(config, () => speechServices, () => rtAudio.getDevices(), start);
    await cloudSync.initialize();

    if (!youtubeCaptionPusher) {
        youtubeCaptionPusher = new YouTubeCaptionPusher(config);
    } else {
        youtubeCaptionPusher.setConfig(config);
    }

    const appRouter = createAppRouter({
        config,
        cloudSync,
        youtubeCaptionPusher,
        getSpeechServices: () => speechServices,
        getRtAudio: () => rtAudio,
        restart: start,
        onDisplayConnect: () => {
            displaySubCount++;
            console.log(`[WS] display client connected (displaySubCount=${displaySubCount})`);
            cancelPauseTimer();
            speechServices.forEach(s => s.unsuspend());
        },
        onDisplayDisconnect: () => {
            displaySubCount = Math.max(0, displaySubCount - 1);
            console.log(`[WS] display client disconnected (displaySubCount=${displaySubCount})`);
            schedulePauseIfEmpty();
        },
        onSettingsConnect: () => {
            settingsSubCount++;
            console.log(`[WS] settings client connected (settingsSubCount=${settingsSubCount})`);
            cancelPauseTimer();
        },
        onSettingsDisconnect: () => {
            settingsSubCount = Math.max(0, settingsSubCount - 1);
            console.log(`[WS] settings client disconnected (settingsSubCount=${settingsSubCount})`);
            schedulePauseIfEmpty();
        },
    });

    // Start web server
    server = new Server(config, rtAudio, appRouter, avEvents.handle);
    server.start();


    if (volumeInterval) clearInterval(volumeInterval);

    let volumeTickCount = 0;
    volumeInterval = setInterval(() => {
        // Send mic active status to display clients once per second (every 20 × 50ms ticks)
        if (volumeTickCount % 20 === 0) {
            micBus.emit('status', {
                devices: speechServices.map((s: Speech<GoogleV1 | GoogleV2 | April>) => ({
                    id: s.inputConfig.id,
                    active: s.volume >= s.effectiveThreshold
                }))
            });
        }
        volumeTickCount++;
    }, 50);

    if (updateInterval) clearInterval(updateInterval);

    updateInterval = setInterval(async () => {
        try {
            await updateBadWordsList(config);
            await updateTransformations(config);
        } catch (err) {
            console.error('Failed to update bad words list or transformations', err);
        }
    }, 60e3 * 15); // 15 minutes

    // For development testing simulating semi-realistic captions
    if (process.argv.includes('--gibberish')) {
        require('./util/developmentGibberish').gibberish(config.transcription.inputs.map((i: InputConfig) => i.id));
        engineBus.emit('state', { state: 'running', error: null });
        isStarting = false;
        return;
    }

    // Start speech recognition
    for (let input of <InputConfig[]>config.transcription.inputs) {
        if (engine === 'googlev1') {
            const speech = new Speech(config, input, GoogleV1, start);
            speech.startStreaming();
            speechServices.push(speech);
        } else if (engine === 'april') {
            const speech = new Speech(config, input, April, start);
            speech.startStreaming();
            speechServices.push(speech);
        } else {
            const speech = new Speech(config, input, GoogleV2, start);
            speech.startStreaming();
            speechServices.push(speech);
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
    }

    const missingGoogleKey = engine !== 'april'
        && (config.server.google.credentials.client_email === '' || config.server.google.credentials.private_key === '');
    const engineErrored = speechServices.some(s => s.getState === StreamingState.ERRORED);
    if (speechServices.length === 0) {
        engineBus.emit('state', { state: 'stopped', error: null });
    } else if (missingGoogleKey) {
        engineBus.emit('state', { state: 'error', error: 'Google API credentials missing' });
    } else if (!engineErrored) {
        engineBus.emit('state', { state: 'running', error: null });
    }

    isStarting = false;
};

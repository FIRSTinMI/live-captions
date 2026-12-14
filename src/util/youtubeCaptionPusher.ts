import { ConfigManager } from './configManager';
import { captionBus, configBus, displayCtrlBus, youtubeBus, DisplayControlEvent } from './eventBus';
import type { JSONConfig } from '../types/Config';
import { Frame } from '../types/Frame';
import { inputsForOutput } from '../frontend/shared/outputs';

const FLUSH_INTERVAL_MS = 500;
const MAX_QUEUE_DEPTH = 500;
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30_000;

interface QueuedCue {
    timestamp: number;
    text: string;
}

export interface PushStatus {
    output: number;
    enabled: boolean;
    url: string | null;
    running: boolean;
    lastPushAt: number | null;
    queueDepth: number;
    lastError: string | null;
}

function buildSeqUrl(rawUrl: string, seq: number): string {
    try {
        const u = new URL(rawUrl);
        u.searchParams.delete('seq');
        u.searchParams.set('seq', String(seq));
        return u.toString();
    } catch {
        const sep = rawUrl.includes('?') ? '&' : '?';
        return `${rawUrl.replace(/([?&])seq=[^&]*&?/, '$1').replace(/[?&]$/, '')}${sep}seq=${seq}`;
    }
}

// Pushes one output's final captions (its home inputs plus Global inputs) to
// that output's YouTube ingestion URL.
class OutputCaptionPusher {
    private config: ConfigManager;
    public readonly output: number;
    private queue: QueuedCue[] = [];
    private lastTimestamp = 0;
    private flushTimer: NodeJS.Timeout | null = null;
    private inFlight = false;
    private consecutiveFailures = 0;
    private nextAllowedFlush = 0;
    private lastPushAt: number | null = null;
    private lastError: string | null = null;
    private seq = 0;
    private captionHandler: (frame: Frame) => void;

    constructor(config: ConfigManager, output: number) {
        this.config = config;
        this.output = output;
        this.captionHandler = (frame: Frame) => {
            if (!frame.isFinal) return;
            const text = frame.text.trim();
            if (!text) return;
            if (!inputsForOutput(this.config.transcription.inputs, this.output).some(i => i.id === frame.device)) return;
            const now = Date.now();
            const ts = Math.max(now, this.lastTimestamp + 1);
            this.lastTimestamp = ts;
            this.queue.push({ timestamp: ts, text });
            if (this.queue.length > MAX_QUEUE_DEPTH) {
                this.queue.splice(0, this.queue.length - MAX_QUEUE_DEPTH);
            }
        };
    }

    public setConfig(config: ConfigManager) {
        this.config = config;
    }

    public reconcile() {
        const { enabled, url } = this.config.youtubeFor(this.output);
        const shouldRun = enabled && !!url;
        if (shouldRun && !this.flushTimer) {
            this.start();
        } else if (!shouldRun && this.flushTimer) {
            this.stop();
        }
    }

    public getStatus(): PushStatus {
        const { enabled, url } = this.config.youtubeFor(this.output);
        return {
            output: this.output,
            enabled,
            url,
            running: this.flushTimer !== null,
            lastPushAt: this.lastPushAt,
            queueDepth: this.queue.length,
            lastError: this.lastError,
        };
    }

    private start() {
        this.seq = 0;
        captionBus.on('frame', this.captionHandler);
        this.flushTimer = setInterval(() => this.flush(), FLUSH_INTERVAL_MS);
        console.log(`[youtubeCaptions] output ${this.output} pusher started`);
    }

    public stop() {
        captionBus.off('frame', this.captionHandler);
        if (this.flushTimer) {
            clearInterval(this.flushTimer);
            this.flushTimer = null;
        }
        console.log(`[youtubeCaptions] output ${this.output} pusher stopped`);
    }

    private async flush() {
        if (this.inFlight) return;
        if (this.queue.length === 0) return;
        if (Date.now() < this.nextAllowedFlush) return;
        const url = this.config.youtubeFor(this.output).url;
        if (!url) return;

        const batch = this.queue.splice(0, this.queue.length);
        const body = batch.map(c => {
            const ts = new Date(c.timestamp).toISOString().replace(/Z$/, '');
            return `${ts}\n${c.text}`;
        }).join('\n') + '\n';

        const seqUrl = buildSeqUrl(url, this.seq);

        this.inFlight = true;
        try {
            const res = await fetch(seqUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
                body,
            });
            if (!res.ok) {
                const respText = await res.text().catch(() => '');
                throw new Error(`HTTP ${res.status} ${res.statusText}${respText ? ` — ${respText.slice(0, 200)}` : ''}`);
            }
            this.lastPushAt = Date.now();
            this.lastError = null;
            this.consecutiveFailures = 0;
            this.nextAllowedFlush = 0;
            this.seq++;
            youtubeBus.emit('change', 'success');
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            this.lastError = message;
            this.consecutiveFailures++;
            // Requeue at the front so retries don't drop cues
            this.queue.unshift(...batch);
            if (this.queue.length > MAX_QUEUE_DEPTH) {
                this.queue.splice(0, this.queue.length - MAX_QUEUE_DEPTH);
            }
            const backoff = Math.min(BACKOFF_BASE_MS * 2 ** (this.consecutiveFailures - 1), BACKOFF_MAX_MS);
            this.nextAllowedFlush = Date.now() + backoff;
            console.warn(`[youtubeCaptions] output ${this.output} push failed (${message}); retry in ${backoff}ms`);
            youtubeBus.emit('change', 'error');
        } finally {
            this.inFlight = false;
        }
    }
}

// One pusher per output. getStatus() with no output is output 0, the push the
// AV Assistant event stream and older callers know about.
export class YouTubeCaptionPusher {
    private config: ConfigManager;
    private pushers = new Map<number, OutputCaptionPusher>();

    private onDisplayEvent = (e: DisplayControlEvent) => {
        if (e.type === 'config') this.reconcile();
    };
    // Every config save (settings page, tRPC, cloud sync) can change a URL,
    // an enabled flag or the outputs, so follow the saved config directly.
    // Ignore saves from a ConfigManager this pusher is not using (e.g. a new
    // one mid-restart).
    private onSaved = (saved: JSONConfig) => {
        if (saved.youtubeCaptions === this.config.youtubeCaptions) this.reconcile();
    };

    constructor(config: ConfigManager) {
        this.config = config;
        displayCtrlBus.on('event', this.onDisplayEvent);
        configBus.on('saved', this.onSaved);
        this.reconcile();
    }

    /** Stop every push and stop listening (tests and shutdown). */
    public dispose() {
        displayCtrlBus.off('event', this.onDisplayEvent);
        configBus.off('saved', this.onSaved);
        for (const p of this.pushers.values()) p.stop();
        this.pushers.clear();
    }

    /** start() builds a new ConfigManager on every restart; follow it. */
    public setConfig(config: ConfigManager) {
        this.config = config;
        for (const p of this.pushers.values()) p.setConfig(config);
        this.reconcile();
    }

    public reconcile() {
        const ids = this.config.outputIds();
        for (const [id, p] of this.pushers) {
            if (!ids.includes(id)) {
                p.stop();
                this.pushers.delete(id);
            }
        }
        for (const id of ids) {
            let p = this.pushers.get(id);
            if (!p) {
                p = new OutputCaptionPusher(this.config, id);
                this.pushers.set(id, p);
            }
            p.reconcile();
        }
        youtubeBus.emit('change', 'state');
    }

    public getStatus(output = 0): PushStatus {
        const p = this.pushers.get(output);
        if (p) return p.getStatus();
        const { enabled, url } = this.config.youtubeFor(output);
        return { output, enabled, url, running: false, lastPushAt: null, queueDepth: 0, lastError: null };
    }

    public getAllStatus(): PushStatus[] {
        return this.config.outputIds().map(id => this.getStatus(id));
    }
}

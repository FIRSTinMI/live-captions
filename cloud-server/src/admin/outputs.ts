// Caption outputs, as the device app stores them (src/frontend/shared/outputs.ts
// in the device app; the cloud build cannot import it). Output 0 uses the
// top-level display and YouTube settings; output N keeps its own values in
// display.outputs[N] and youtubeCaptions.outputs[N], falling back to output 0
// for any layout value not set.

export const LAYOUT_KEYS = ['position', 'align', 'size', 'lines', 'timeout', 'chromaKey'] as const;
export type LayoutKey = typeof LAYOUT_KEYS[number];
export const MAX_OUTPUT = 99;

export type Layout = {
    position: number;
    align: string;
    size: number;
    lines: number;
    timeout: number;
    chromaKey: string;
};

export type OutputSettings = Partial<Layout> & { name?: string; hidden?: boolean };
export type OutputYouTube = { url: string | null; enabled: boolean };

export type DisplayConfig = Layout & { hidden: boolean; outputs?: Record<string, OutputSettings> };
export type YouTubeConfig = OutputYouTube & { outputs?: Record<string, OutputYouTube> };

type HasOutput = { output?: number; global?: boolean };

export const DEFAULT_LAYOUT: Layout = {
    position: 0, align: 'center', size: 42, lines: 2, timeout: 5, chromaKey: '#00B140',
};

export function inputOutput(input: { output?: number }): number {
    return Number.isInteger(input.output) && (input.output as number) >= 0 ? (input.output as number) : 0;
}

export function homeInputs<T extends HasOutput>(inputs: T[], output: number): T[] {
    return inputs.filter(i => inputOutput(i) === output);
}

export function inputsForOutput<T extends HasOutput>(inputs: T[], output: number): T[] {
    return inputs.filter(i => inputOutput(i) === output || i.global === true);
}

export function outputIds(display: { outputs?: Record<string, unknown> } | undefined, inputs: { output?: number }[]): number[] {
    const ids = new Set<number>([0]);
    for (const key of Object.keys(display?.outputs ?? {})) {
        if (/^\d+$/.test(key)) ids.add(parseInt(key, 10));
    }
    for (const input of inputs) ids.add(inputOutput(input));
    return [...ids].sort((a, b) => a - b);
}

export function outputName(display: { outputs?: Record<string, OutputSettings> } | undefined, output: number): string {
    const name = display?.outputs?.[String(output)]?.name;
    return name && name.trim() ? name.trim() : `Output ${output}`;
}

export function outputHidden(display: DisplayConfig, output: number): boolean {
    if (output === 0) return display.hidden ?? false;
    return display.outputs?.[String(output)]?.hidden ?? false;
}

export function baseLayout(display: Partial<DisplayConfig> | undefined): Layout {
    const layout = { ...DEFAULT_LAYOUT };
    for (const key of LAYOUT_KEYS) {
        if (display?.[key] !== undefined) (layout as Record<LayoutKey, unknown>)[key] = display[key];
    }
    return layout;
}

export function layoutForOutput(display: DisplayConfig, output: number): Layout {
    const layout = baseLayout(display);
    if (output === 0) return layout;
    const own = display.outputs?.[String(output)] ?? {};
    for (const key of LAYOUT_KEYS) {
        if (own[key] !== undefined) (layout as Record<LayoutKey, unknown>)[key] = own[key];
    }
    return layout;
}

// One value per key where every output agrees; missing where they differ.
export function commonLayout(display: DisplayConfig, outputs: number[]): Partial<Layout> {
    const layouts = outputs.map(o => layoutForOutput(display, o));
    const common: Partial<Layout> = {};
    for (const key of LAYOUT_KEYS) {
        const first = layouts[0]?.[key];
        if (layouts.every(l => l[key] === first)) (common as Record<LayoutKey, unknown>)[key] = first;
    }
    return common;
}

export function youtubeForOutput(youtube: Partial<YouTubeConfig> | undefined, output: number): OutputYouTube {
    if (output === 0) return { url: youtube?.url ?? null, enabled: youtube?.enabled ?? false };
    return youtube?.outputs?.[String(output)] ?? { url: null, enabled: false };
}

export function captionPagePath(output: number): string {
    return output === 0 ? '/' : `/?output=${output}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeInto(target: Record<string, unknown>, source: Record<string, unknown>) {
    for (const key of Object.keys(source)) {
        if (isObject(source[key]) && isObject(target[key])) {
            target[key] = { ...(target[key] as Record<string, unknown>) };
            mergeInto(target[key] as Record<string, unknown>, source[key] as Record<string, unknown>);
        } else {
            target[key] = source[key];
        }
    }
}

// The config a device will have once it applies the pending cloud settings,
// for showing an offline device. Same order as the device app
// (cloudSync.mergeSettings): top-level values, which apply to every output,
// then per-output values.
export function withPending<T extends Record<string, unknown>>(config: T, pending: Record<string, unknown> | null | undefined): T {
    if (!pending) return config;
    const result = structuredClone(config) as Record<string, unknown>;
    const display = isObject(pending.display) ? { ...pending.display } : undefined;
    const outputs = display && isObject(display.outputs) ? display.outputs : undefined;
    if (display) delete display.outputs;
    mergeInto(result, display ? { ...pending, display } : pending);
    const target = (isObject(result.display) ? result.display : (result.display = {})) as Record<string, unknown>;
    if (display) {
        const entries = (isObject(target.outputs) ? target.outputs : (target.outputs = {})) as Record<string, unknown>;
        for (const entry of Object.values(entries)) {
            if (!isObject(entry)) continue;
            for (const key of LAYOUT_KEYS) if (key in display) delete entry[key];
        }
        if (typeof display.hidden === 'boolean') {
            const transcription = isObject(result.transcription) ? result.transcription : {};
            const inputs = Array.isArray(transcription.inputs) ? transcription.inputs as { output?: number }[] : [];
            for (const id of outputIds(target as { outputs?: Record<string, unknown> }, inputs)) {
                if (id === 0) continue;
                const entry = isObject(entries[String(id)]) ? entries[String(id)] as Record<string, unknown> : {};
                entries[String(id)] = { ...entry, hidden: display.hidden };
            }
        }
    }
    for (const [id, patch] of Object.entries(outputs ?? {})) {
        if (!isObject(patch)) continue;
        if (id === '0') {
            for (const key of LAYOUT_KEYS) if (patch[key] !== undefined) target[key] = patch[key];
            if (typeof patch.hidden === 'boolean') target.hidden = patch.hidden;
            const { name } = patch;
            if (typeof name === 'string') mergeInto(target, { outputs: { '0': { name } } });
        } else {
            mergeInto(target, { outputs: { [id]: patch } });
        }
    }
    return result as T;
}

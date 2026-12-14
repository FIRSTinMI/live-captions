// Caption outputs. Each input has a home output (default 0) and may be
// Global, which shows it on every output. Each caption page shows one output
// (`/?output=N`, default 0). Output 0 uses the top-level display settings;
// other outputs keep their own settings in display.outputs, falling back to
// output 0 for any layout value not set. display.outputs["0"] holds only the
// name of output 0.

export const LAYOUT_KEYS = ['position', 'align', 'size', 'lines', 'timeout', 'chromaKey'] as const;
export type LayoutKey = typeof LAYOUT_KEYS[number];

export const MAX_OUTPUT = 99;

export interface Layout {
    position: number;
    align: 'left' | 'center' | 'right';
    size: number;
    lines: number;
    timeout: number;
    chromaKey: string;
}

export interface OutputSettings extends Partial<Layout> {
    name?: string;
    hidden?: boolean;
}

export type OutputLayouts = Record<string, OutputSettings>;

export interface OutputYouTube {
    url: string | null;
    enabled: boolean;
}

interface HasOutput {
    id: number;
    output?: number;
    global?: boolean;
}

interface LabelledInput {
    device: number;
    deviceName?: string;
    channel: number;
}

interface DisplayWithOutputs extends Layout {
    hidden: boolean;
    outputs?: OutputLayouts;
}

export function inputOutput(input: { output?: number }): number {
    return Number.isInteger(input.output) && (input.output as number) >= 0 ? (input.output as number) : 0;
}

// Output number from a caption page URL query. Missing or not a whole
// number >= 0 means output 0, the page as it was before outputs existed.
export function outputFromSearch(search: string): number {
    const raw = new URLSearchParams(search).get('output');
    if (raw === null || !/^\d+$/.test(raw.trim())) return 0;
    return parseInt(raw.trim(), 10);
}

// Inputs whose home output is this one (the Inputs tab list).
export function homeInputs<T extends HasOutput>(inputs: T[], output: number): T[] {
    return inputs.filter(input => inputOutput(input) === output);
}

// Inputs a caption page, watchdog or YouTube push for this output uses:
// its home inputs plus every Global input.
export function inputsForOutput<T extends HasOutput>(inputs: T[], output: number): T[] {
    return inputs.filter(input => inputOutput(input) === output || input.global === true);
}

// How an input is named everywhere: device and channel.
export function inputLabel(input: LabelledInput): string {
    const device = input.deviceName && input.deviceName.trim() ? input.deviceName.trim() : `Device ${input.device}`;
    return `${device} · Ch ${(input.channel ?? 0) + 1}`;
}

// Every output in use: 0, each output in display.outputs, and each output an
// input points at (configs saved before outputs had names).
export function outputIds(display: { outputs?: OutputLayouts }, inputs: { output?: number }[]): number[] {
    const ids = new Set<number>([0]);
    for (const key of Object.keys(display.outputs ?? {})) {
        if (/^\d+$/.test(key)) ids.add(parseInt(key, 10));
    }
    for (const input of inputs) ids.add(inputOutput(input));
    return [...ids].sort((a, b) => a - b);
}

export function outputName(display: { outputs?: OutputLayouts }, output: number): string {
    const name = display.outputs?.[String(output)]?.name;
    return name && name.trim() ? name.trim() : `Output ${output}`;
}

export function outputHidden(display: DisplayWithOutputs, output: number): boolean {
    if (output === 0) return display.hidden;
    return display.outputs?.[String(output)]?.hidden ?? false;
}

export function layoutForOutput(display: DisplayWithOutputs, output: number): Layout {
    const base: Layout = {
        position: display.position,
        align: display.align,
        size: display.size,
        lines: display.lines,
        timeout: display.timeout,
        chromaKey: display.chromaKey,
    };
    if (output === 0) return base;
    const own = display.outputs?.[String(output)] ?? {};
    const layout = { ...base };
    for (const key of LAYOUT_KEYS) {
        if (own[key] !== undefined) (layout as Record<LayoutKey, unknown>)[key] = own[key];
    }
    return layout;
}

// One value per layout key when every output agrees, undefined where they
// differ ("Mixed values" in the All view).
export function commonLayout(display: DisplayWithOutputs, outputs: number[]): Partial<Layout> {
    const layouts = outputs.map(o => layoutForOutput(display, o));
    const common: Partial<Layout> = {};
    for (const key of LAYOUT_KEYS) {
        const first = layouts[0]?.[key];
        if (layouts.every(l => l[key] === first)) (common as Record<LayoutKey, unknown>)[key] = first;
    }
    return common;
}

export function youtubeForOutput(
    youtube: OutputYouTube & { outputs?: Record<string, OutputYouTube> },
    output: number,
): OutputYouTube {
    if (output === 0) return { url: youtube.url, enabled: youtube.enabled };
    return youtube.outputs?.[String(output)] ?? { url: null, enabled: false };
}

export function captionPageUrl(origin: string, output: number): string {
    return output === 0 ? `${origin}/` : `${origin}/?output=${output}`;
}

// Parse one layout value as the config stores it. Returns null when the
// value does not fit the key.
export function parseLayoutValue(key: LayoutKey, value: string): Layout[LayoutKey] | null {
    switch (key) {
        case 'position':
        case 'size':
        case 'lines':
        case 'timeout': {
            const n = parseInt(value, 10);
            return Number.isFinite(n) ? n : null;
        }
        case 'align':
            return value === 'left' || value === 'center' || value === 'right' ? value : null;
        case 'chromaKey':
            return value;
    }
}

// Caption outputs: each input is assigned an output number (default 0) and
// each caption page shows one output (`/?output=N`, default 0). Output 0 uses
// the top-level display settings; other outputs keep their own layout in
// display.outputs, falling back to output 0 for anything not set.

export const LAYOUT_KEYS = ['position', 'align', 'size', 'lines', 'timeout', 'chromaKey'] as const;
export type LayoutKey = typeof LAYOUT_KEYS[number];

export interface Layout {
    position: number;
    align: 'left' | 'center' | 'right';
    size: number;
    lines: number;
    timeout: number;
    chromaKey: string;
}

export type OutputLayouts = Record<string, Partial<Layout>>;

interface HasOutput {
    output?: number;
}

interface DisplayWithOutputs extends Layout {
    outputs?: OutputLayouts;
}

export function inputOutput(input: HasOutput): number {
    return Number.isInteger(input.output) && (input.output as number) >= 0 ? (input.output as number) : 0;
}

// Output number from a caption page URL query. Missing or not a whole
// number >= 0 means output 0, the page as it was before outputs existed.
export function outputFromSearch(search: string): number {
    const raw = new URLSearchParams(search).get('output');
    if (raw === null || !/^\d+$/.test(raw.trim())) return 0;
    return parseInt(raw.trim(), 10);
}

export function inputsForOutput<T extends HasOutput>(inputs: T[], output: number): T[] {
    return inputs.filter(input => inputOutput(input) === output);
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
    return { ...base, ...(display.outputs?.[String(output)] ?? {}) };
}

// Every output in use: 0, any output an input is assigned to, and any output
// with a saved layout. Sorted ascending.
export function knownOutputs(inputs: HasOutput[], display: { outputs?: OutputLayouts }): number[] {
    const set = new Set<number>([0]);
    for (const input of inputs) set.add(inputOutput(input));
    for (const key of Object.keys(display.outputs ?? {})) {
        if (/^\d+$/.test(key)) set.add(parseInt(key, 10));
    }
    return [...set].sort((a, b) => a - b);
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

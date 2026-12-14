import { describe, it, expect, afterEach } from "bun:test";
import { existsSync, unlinkSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";
import {
    Layout, OutputLayouts, commonLayout, homeInputs, inputLabel, inputsForOutput, layoutForOutput,
    outputFromSearch, outputHidden, outputIds, outputName, parseLayoutValue,
} from "../frontend/shared/outputs";
import { ConfigManager } from "../util/configManager";
import { YouTubeCaptionPusher } from "../util/youtubeCaptionPusher";
import { captionBus } from "../util/eventBus";
import { InputConfig } from "../types/Config";

const display: Layout & { hidden: boolean; outputs?: OutputLayouts } = {
    position: 0, size: 42, lines: 2, chromaKey: 'rgba(0,0,0,0)', timeout: 5,
    align: 'left', hidden: false,
};

describe("caption outputs: one output (no outputs set)", () => {
    const inputs: { id: number; output?: number }[] = [{ id: 0 }, { id: 1 }, { id: 2 }];

    it("page without ?output shows every input", () => {
        const output = outputFromSearch('');
        expect(output).toBe(0);
        expect(inputsForOutput(inputs, output).map(i => i.id)).toEqual([0, 1, 2]);
    });

    it("existing URL params still work and mean output 0", () => {
        expect(outputFromSearch('?fontSize=50&speaker=1')).toBe(0);
    });

    it("layout is the top-level display settings", () => {
        expect(layoutForOutput(display, 0)).toEqual({
            position: 0, align: 'left', size: 42, lines: 2, timeout: 5, chromaKey: 'rgba(0,0,0,0)',
        });
    });
});

describe("caption outputs: two outputs", () => {
    const inputs: { id: number; output?: number }[] = [{ id: 0 }, { id: 1, output: 1 }, { id: 2, output: 0 }, { id: 3, output: 1 }];

    it("each page shows only its own inputs", () => {
        expect(inputsForOutput(inputs, outputFromSearch('?output=0')).map(i => i.id)).toEqual([0, 2]);
        expect(inputsForOutput(inputs, outputFromSearch('?output=1')).map(i => i.id)).toEqual([1, 3]);
        expect(inputsForOutput(inputs, outputFromSearch('?output=2'))).toEqual([]);
    });

    it("a bad output value falls back to output 0", () => {
        expect(outputFromSearch('?output=abc')).toBe(0);
        expect(outputFromSearch('?output=-1')).toBe(0);
        expect(outputFromSearch('?output=1.5')).toBe(0);
    });

    it("output layout overrides output 0 only where set", () => {
        const d = { ...display, outputs: { '1': { position: 1, align: 'right' as const } } };
        expect(layoutForOutput(d, 1)).toEqual({ ...layoutForOutput(display, 0), position: 1, align: 'right' });
        expect(layoutForOutput(d, 0)).toEqual(layoutForOutput(display, 0));
    });

    it("parses layout values", () => {
        expect(parseLayoutValue('size', '50')).toBe(50);
        expect(parseLayoutValue('size', 'x')).toBeNull();
        expect(parseLayoutValue('align', 'middle')).toBeNull();
    });
});

describe("ConfigManager.setLayout", () => {
    let file: string;
    afterEach(() => { if (file && existsSync(file)) unlinkSync(file); });

    it("output 0 writes display.* and adds no outputs key", () => {
        file = join(tmpdir(), `test-config-${randomUUID()}.json`);
        const cm = new ConfigManager(file);
        cm.setLayout(0, 'size', '60');
        cm.save();
        const saved = JSON.parse(readFileSync(file, 'utf8'));
        expect(saved.display.size).toBe(60);
        expect('outputs' in saved.display).toBe(false);
    });

    it("output 1 is stored apart and survives a reload", () => {
        file = join(tmpdir(), `test-config-${randomUUID()}.json`);
        const cm = new ConfigManager(file);
        cm.setLayout(1, 'position', '1');
        cm.setLayout(1, 'align', 'right');
        cm.save();
        const reloaded = new ConfigManager(file);
        expect(reloaded.display.outputs).toEqual({ '1': { position: 1, align: 'right' } });
        expect(reloaded.display.position).toBe(0);
    });

    it("rejects a value that does not fit the key", () => {
        file = join(tmpdir(), `test-config-${randomUUID()}.json`);
        const cm = new ConfigManager(file);
        expect(() => cm.setLayout(1, 'lines', 'many')).toThrow();
    });
});

describe("caption outputs: Global inputs", () => {
    const inputs = [{ id: 0 }, { id: 1, output: 1 }, { id: 2, output: 0, global: true }, { id: 3, output: 2 }];

    it("a Global input shows on every output as well as its home output", () => {
        expect(inputsForOutput(inputs, 0).map(i => i.id)).toEqual([0, 2]);
        expect(inputsForOutput(inputs, 1).map(i => i.id)).toEqual([1, 2]);
        expect(inputsForOutput(inputs, 2).map(i => i.id)).toEqual([2, 3]);
    });

    it("the Inputs tab lists home inputs only", () => {
        expect(homeInputs(inputs, 1).map(i => i.id)).toEqual([1]);
        expect(homeInputs(inputs, 0).map(i => i.id)).toEqual([0, 2]);
    });
});

describe("caption outputs: names and ids", () => {
    it("an input is named by device and channel", () => {
        expect(inputLabel({ device: 3, deviceName: 'Shure SLX-D', channel: 2 })).toBe('Shure SLX-D · Ch 3');
        expect(inputLabel({ device: 3, channel: 0 })).toBe('Device 3 · Ch 1');
    });

    it("outputs in use come from display.outputs and from inputs", () => {
        expect(outputIds({}, [])).toEqual([0]);
        expect(outputIds({ outputs: { '2': { name: 'B' } } }, [{ output: 5 }, {}])).toEqual([0, 2, 5]);
    });

    it("an output without a name is Output N", () => {
        expect(outputName({ outputs: { '1': { name: 'Field B' } } }, 1)).toBe('Field B');
        expect(outputName({}, 4)).toBe('Output 4');
    });

    it("All view shows a common value only where every output agrees", () => {
        const d = { ...display, outputs: { '1': { size: 60 } } };
        const common = commonLayout(d, [0, 1]);
        expect(common.size).toBeUndefined();
        expect(common.position).toBe(0);
    });

    it("hidden is per output", () => {
        const d = { ...display, hidden: true, outputs: { '1': { hidden: false } } };
        expect(outputHidden(d, 0)).toBe(true);
        expect(outputHidden(d, 1)).toBe(false);
        expect(outputHidden(d, 2)).toBe(false);
    });
});

function input(id: number, extra: Partial<InputConfig> = {}): InputConfig {
    return { id, device: 0, channel: id, sampleRate: 16000, color: '#fff', driver: 7, threshold: 10, languages: ['en-us'], ...extra } as InputConfig;
}

describe("ConfigManager outputs", () => {
    let file: string;
    afterEach(() => { if (file && existsSync(file)) unlinkSync(file); });
    const fresh = () => { file = join(tmpdir(), `test-config-${randomUUID()}.json`); return new ConfigManager(file); };

    it("add, rename and remove an output; removed output's inputs go to output 0", () => {
        const cm = fresh();
        const a = cm.addOutput('Field B');
        expect(a).toBe(1);
        const b = cm.addOutput('Field C');
        expect(b).toBe(2);
        cm.renameOutput(2, 'Practice');
        cm.transcription.inputs = [input(0), input(1, { output: 2, global: true }), input(2, { output: 1 })];
        cm.setYouTube(2, { url: 'https://x.test/cc', enabled: true });
        cm.removeOutput(2);
        cm.save();
        const r = new ConfigManager(file);
        expect(r.outputIds()).toEqual([0, 1]);
        expect(outputName(r.display, 1)).toBe('Field B');
        expect(r.transcription.inputs[1].output).toBeUndefined();
        expect(r.transcription.inputs[1].global).toBe(true);
        expect(r.transcription.inputs[2].output).toBe(1);
        expect(r.youtubeCaptions.outputs?.['2']).toBeUndefined();
    });

    it("output 0 cannot be removed", () => {
        const cm = fresh();
        expect(() => cm.removeOutput(0)).toThrow();
    });

    it("All view layout value replaces every output's own value", () => {
        const cm = fresh();
        cm.addOutput('B');
        cm.setLayout(1, 'size', '70');
        cm.setLayout(1, 'align', 'right');
        cm.setLayoutAll('size', '50');
        expect(layoutForOutput(cm.display, 0).size).toBe(50);
        expect(layoutForOutput(cm.display, 1).size).toBe(50);
        expect(layoutForOutput(cm.display, 1).align).toBe('right');
        expect(outputName(cm.display, 1)).toBe('B');
    });

    it("hide one output or all outputs", () => {
        const cm = fresh();
        cm.addOutput('B');
        cm.setHidden(1, true);
        expect(outputHidden(cm.display, 0)).toBe(false);
        expect(outputHidden(cm.display, 1)).toBe(true);
        cm.setHidden(undefined, false);
        expect(outputHidden(cm.display, 1)).toBe(false);
        cm.setHidden(undefined, true);
        expect(outputHidden(cm.display, 0)).toBe(true);
        expect(outputHidden(cm.display, 1)).toBe(true);
    });

    it("Global is set on one input and cleared without leaving a false flag", () => {
        const cm = fresh();
        cm.transcription.inputs = [input(0), input(1)];
        cm.setGlobal(1, true);
        expect(cm.transcription.inputs[1].global).toBe(true);
        cm.setGlobal(1, false);
        expect('global' in cm.transcription.inputs[1]).toBe(false);
    });

    it("YouTube output 0 stays at the top level, other outputs apart", () => {
        const cm = fresh();
        cm.setYouTube(0, { url: 'https://a.test', enabled: true });
        cm.setYouTube(1, { url: 'https://b.test' });
        expect(cm.youtubeCaptions.url).toBe('https://a.test');
        expect(cm.youtubeFor(1)).toEqual({ url: 'https://b.test', enabled: false });
    });

    it("a cloud display push clears per-output values", () => {
        const cm = fresh();
        cm.addOutput('B');
        cm.setLayout(1, 'position', '1');
        cm.clearLayoutOverrides(['position']);
        expect(layoutForOutput(cm.display, 1).position).toBe(0);
    });
});

describe("YouTube push per output", () => {
    let file: string;
    const realFetch = globalThis.fetch;
    afterEach(() => {
        globalThis.fetch = realFetch;
        if (file && existsSync(file)) unlinkSync(file);
    });

    it("each output's stream gets its own inputs plus Global inputs, never another output's", async () => {
        file = join(tmpdir(), `test-config-${randomUUID()}.json`);
        const cm = new ConfigManager(file);
        cm.addOutput('B');
        cm.transcription.inputs = [input(0), input(1, { output: 1 }), input(2, { global: true })];
        cm.setYouTube(0, { url: 'https://yt.test/a', enabled: true });
        cm.setYouTube(1, { url: 'https://yt.test/b', enabled: true });

        const bodies: Record<string, string[]> = { a: [], b: [] };
        globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
            const key = String(url).includes('/a') ? 'a' : 'b';
            bodies[key].push(String(init?.body ?? ''));
            return new Response('', { status: 200 });
        }) as typeof fetch;

        const pusher = new YouTubeCaptionPusher(cm);
        const frame = (device: number, text: string) =>
            captionBus.emit('frame', { type: 'words', device, isFinal: true, text, confidence: 1 });
        frame(0, 'from zero');
        frame(1, 'from one');
        frame(2, 'from global');
        await new Promise(r => setTimeout(r, 700));

        const a = bodies.a.join('');
        const b = bodies.b.join('');
        expect(a).toContain('from zero');
        expect(a).toContain('from global');
        expect(a).not.toContain('from one');
        expect(b).toContain('from one');
        expect(b).toContain('from global');
        expect(b).not.toContain('from zero');
        expect(pusher.getStatus(1).output).toBe(1);
        expect(pusher.getAllStatus().map(s => s.output)).toEqual([0, 1]);

        pusher.dispose();
    });
});

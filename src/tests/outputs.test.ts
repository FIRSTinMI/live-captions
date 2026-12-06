import { describe, it, expect, afterEach } from "bun:test";
import { existsSync, unlinkSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";
import {
    Layout, OutputLayouts, inputsForOutput, knownOutputs, layoutForOutput, outputFromSearch, parseLayoutValue,
} from "../frontend/shared/outputs";
import { ConfigManager } from "../util/configManager";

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

    it("only output 0 is known, so the settings output picker stays hidden", () => {
        expect(knownOutputs(inputs, display)).toEqual([0]);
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
        expect(knownOutputs(inputs, d)).toEqual([0, 1]);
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

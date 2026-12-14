import { describe, it, expect, afterEach } from "bun:test";
import { existsSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";
import { ConfigManager } from "../util/configManager";
import { CloudSync } from "../util/cloudSync";
import { layoutForOutput, outputHidden, outputName } from "../frontend/shared/outputs";
import { InputConfig } from "../types/Config";
import { mergePushedSettings } from "../../cloud-server/src/util/pushedSettings";
import { withPending } from "../../cloud-server/src/admin/outputs";

const input = (id: number, extra: Partial<InputConfig> = {}): InputConfig => ({
    id, device: 0, channel: id, sampleRate: 16000, color: '#ffffff', threshold: 10,
    languages: ['en-US'], driver: 0, ...extra,
} as InputConfig);

type CloudInternals = {
    handleRelayCommand(msg: Record<string, unknown>): void;
    mergeSettings(settings: Record<string, unknown>): void;
};

let file: string;
afterEach(() => { if (file && existsSync(file)) unlinkSync(file); });

function setup() {
    file = join(tmpdir(), `test-config-${randomUUID()}.json`);
    const config = new ConfigManager(file);
    config.addOutput('Field B');
    config.addOutput('Field C');
    config.transcription.inputs = [input(0), input(1, { output: 1 }), input(2, { output: 2 })];
    const cloud = new CloudSync(config, () => [], () => [], () => {}) as unknown as CloudInternals;
    return { config, cloud };
}

describe("cloud admin: output commands on the device", () => {
    it("setLayout changes one output; setLayoutAll changes every output", () => {
        const { config, cloud } = setup();
        cloud.handleRelayCommand({ type: 'setLayout', output: 2, key: 'size', value: '60' });
        expect(layoutForOutput(config.display, 2).size).toBe(60);
        expect(layoutForOutput(config.display, 1).size).toBe(config.display.size);
        cloud.handleRelayCommand({ type: 'setLayoutAll', key: 'size', value: '30' });
        for (const id of [0, 1, 2]) expect(layoutForOutput(config.display, id).size).toBe(30);
    });

    it("hide and show one output or every output", () => {
        const { config, cloud } = setup();
        cloud.handleRelayCommand({ type: 'hide', value: true, output: 1 });
        expect([0, 1, 2].map(id => outputHidden(config.display, id))).toEqual([false, true, false]);
        cloud.handleRelayCommand({ type: 'hide', value: true });
        expect([0, 1, 2].map(id => outputHidden(config.display, id))).toEqual([true, true, true]);
    });

    it("add, rename, remove outputs and set Global", () => {
        const { config, cloud } = setup();
        cloud.handleRelayCommand({ type: 'addOutput', name: 'Practice' });
        expect(config.outputIds()).toEqual([0, 1, 2, 3]);
        cloud.handleRelayCommand({ type: 'renameOutput', output: 3, name: 'Pits' });
        expect(outputName(config.display, 3)).toBe('Pits');
        cloud.handleRelayCommand({ type: 'removeOutput', output: 2 });
        expect(config.outputIds()).toEqual([0, 1, 3]);
        expect(config.transcription.inputs[2].output).toBeUndefined();
        cloud.handleRelayCommand({ type: 'setGlobal', id: 1, value: true });
        expect(config.transcription.inputs[1].global).toBe(true);
    });

    it("a bad command changes nothing and is logged", () => {
        const { config, cloud } = setup();
        const before = JSON.stringify(config.get());
        cloud.handleRelayCommand({ type: 'removeOutput', output: 0 });
        cloud.handleRelayCommand({ type: 'setLayout', output: 1, key: 'nope', value: '1' });
        cloud.handleRelayCommand({ type: 'addOutput', name: '   ' });
        expect(JSON.stringify(config.get())).toBe(before);
        expect((cloud as unknown as { errorQueue: unknown[] }).errorQueue.length).toBe(3);
    });
});

describe("cloud admin: pending settings for an offline device", () => {
    it("per-output value saved after an All value survives on the device", () => {
        let pending: Record<string, unknown> = {};
        pending = mergePushedSettings(pending, { display: { size: 40 } });
        pending = mergePushedSettings(pending, { display: { outputs: { '2': { size: 70 } } } });
        const { config, cloud } = setup();
        cloud.mergeSettings(pending);
        expect([0, 1, 2].map(id => layoutForOutput(config.display, id).size)).toEqual([40, 40, 70]);
    });

    it("All value saved after a per-output value wins on every output", () => {
        let pending: Record<string, unknown> = {};
        pending = mergePushedSettings(pending, { display: { outputs: { '2': { size: 70, lines: 3 } } } });
        pending = mergePushedSettings(pending, { display: { size: 40 } });
        const { config, cloud } = setup();
        cloud.mergeSettings(pending);
        expect([0, 1, 2].map(id => layoutForOutput(config.display, id).size)).toEqual([40, 40, 40]);
        expect(layoutForOutput(config.display, 2).lines).toBe(3);
    });

    it("output 0 values go to the top level without changing other outputs", () => {
        const { config, cloud } = setup();
        config.setLayout(1, 'size', '55');
        cloud.mergeSettings({ display: { outputs: { '0': { size: 33 } } } });
        expect(config.display.size).toBe(33);
        expect(config.display.outputs?.['0']?.size).toBeUndefined();
        expect(layoutForOutput(config.display, 1).size).toBe(55);
        expect(layoutForOutput(config.display, 2).size).toBe(33);
    });

    it("group Hide All hides every output", () => {
        const { config, cloud } = setup();
        cloud.mergeSettings({ display: { hidden: true } });
        expect([0, 1, 2].map(id => outputHidden(config.display, id))).toEqual([true, true, true]);
    });

    it("YouTube per output", () => {
        const { config, cloud } = setup();
        cloud.mergeSettings({ youtubeCaptions: { outputs: { '2': { url: 'https://x.test/cc', enabled: true } } } });
        expect(config.youtubeFor(2)).toEqual({ url: 'https://x.test/cc', enabled: true });
        expect(config.youtubeFor(1)).toEqual({ url: null, enabled: false });
    });

    it("admin preview of pending settings matches what the device ends up with", () => {
        const pendings = [
            mergePushedSettings(mergePushedSettings({}, { display: { size: 40 } }), { display: { outputs: { '2': { size: 70 }, '0': { align: 'right' } } } }),
            mergePushedSettings(mergePushedSettings({}, { display: { outputs: { '1': { lines: 4 } } } }), { display: { lines: 1, hidden: true } }),
        ];
        for (const pending of pendings) {
            const { config, cloud } = setup();
            config.setLayout(1, 'size', '55');
            const preview = withPending(structuredClone(config.get()) as unknown as Record<string, unknown>, pending) as unknown as ReturnType<ConfigManager['get']>;
            cloud.mergeSettings(pending);
            for (const id of [0, 1, 2]) {
                expect(layoutForOutput(preview.display, id)).toEqual(layoutForOutput(config.display, id));
                expect(outputHidden(preview.display, id)).toBe(outputHidden(config.display, id));
            }
        }
    });
});

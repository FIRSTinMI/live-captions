// Pending settings the cloud holds for a device until it acks them.

export function deepMergeSettings(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
    const result = { ...target };
    for (const key of Object.keys(source)) {
        if (source[key] !== null && typeof source[key] === 'object' && !Array.isArray(source[key]) && target[key] !== null && typeof target[key] === 'object') {
            result[key] = deepMergeSettings(target[key] as Record<string, unknown>, source[key] as Record<string, unknown>);
        } else {
            result[key] = source[key];
        }
    }
    return result;
}

// Keys a top-level display push sets for every output on the device.
const ALL_OUTPUT_DISPLAY_KEYS = ['position', 'align', 'size', 'lines', 'timeout', 'chromaKey', 'hidden'];

// Pending settings for a device. A top-level display value applies to every
// output, so it drops the same key from any pending per-output value
// (display.outputs[N]) saved before it; the device applies per-output
// values after top-level ones.
export function mergePushedSettings(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
    const display = incoming.display as Record<string, unknown> | undefined;
    const pendingDisplay = existing.display as Record<string, unknown> | undefined;
    const pendingOutputs = pendingDisplay?.outputs as Record<string, Record<string, unknown>> | undefined;
    let base = existing;
    if (display && typeof display === 'object' && pendingOutputs && typeof pendingOutputs === 'object') {
        const keys = ALL_OUTPUT_DISPLAY_KEYS.filter(k => k in display);
        if (keys.length) {
            const outputs: Record<string, Record<string, unknown>> = {};
            for (const [id, entry] of Object.entries(pendingOutputs)) {
                const copy = { ...entry };
                for (const key of keys) delete copy[key];
                outputs[id] = copy;
            }
            base = { ...existing, display: { ...pendingDisplay, outputs } };
        }
    }
    return deepMergeSettings(base, incoming);
}

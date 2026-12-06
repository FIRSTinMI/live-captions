import React, { useState } from 'react';
import { AppConfig } from '../../shared/types';
import { trpc } from '../../shared/trpc';
import styles from '../settings.module.css';
import { LayoutKey, knownOutputs, layoutForOutput } from '../../shared/outputs';

interface Props {
    config: AppConfig;
    onRefresh: () => void;
}

export function DisplayTab({ config, onRefresh }: Props) {
    const set = trpc.config.set.useMutation({ onSuccess: onRefresh });
    const [layoutError, setLayoutError] = useState<string | null>(null);
    const setLayout = trpc.display.setLayout.useMutation({
        onSuccess: () => { setLayoutError(null); onRefresh(); },
        onError: (err) => {
            console.error('[display-tab] layout save failed', err);
            setLayoutError(`Save failed: ${err.message}`);
        },
    });
    const hide = trpc.display.hide.useMutation({ onSuccess: onRefresh });
    const clear = trpc.display.clear.useMutation();

    const outputs = knownOutputs(config.transcription.inputs, config.display);
    const [selected, setSelected] = useState(0);
    const output = outputs.includes(selected) ? selected : 0;
    const display = { ...config.display, ...layoutForOutput(config.display, output) };

    // Output 0 saves through config.set exactly as before outputs existed.
    const save = (key: LayoutKey, value: string) => output === 0
        ? set.mutate({ key: `display.${key}`, value })
        : setLayout.mutate({ output, key, value });

    return (
        <div>
            {outputs.length > 1 && (
                <div className={styles.row}>
                    <div className={styles.field}>
                        <label>Output</label>
                        <select value={output} onChange={e => setSelected(parseInt(e.target.value, 10))}>
                            {outputs.map(o => <option key={o} value={o}>Output {o}</option>)}
                        </select>
                    </div>
                    <div className={styles.field}>
                        <label>Caption Page</label>
                        <a href={`/?output=${output}`} target="_blank" rel="noreferrer">/?output={output}</a>
                    </div>
                </div>
            )}
            {layoutError && <div className={`${styles.alertBanner} ${styles.error}`} role="alert">{layoutError}</div>}
            <div key={output}>
            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Position</label>
                    <select
                        defaultValue={display.position}
                        onChange={e => save('position', e.target.value)}
                    >
                        <option value="0">Bottom</option>
                        <option value="1">Top</option>
                        <option value="2">Bottom with space for audience display</option>
                        <option value="3">Top with space for audience display</option>
                        <option value="4">Below top bar (72px)</option>
                        <option value="5">Above bottom bar (72px)</option>
                    </select>
                </div>
                <div className={styles.field}>
                    <label>Alignment</label>
                    <select
                        defaultValue={display.align}
                        onChange={e => save('align', e.target.value)}
                    >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                    </select>
                </div>
                <div className={styles.field}>
                    <label>Chroma Key</label>
                    <input
                        type="text"
                        defaultValue={display.chromaKey}
                        onBlur={e => save('chromaKey', e.target.value)}
                        placeholder="rgba(0,0,0,0)"
                    />
                </div>
            </div>
            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Text Size (px)</label>
                    <input
                        type="number"
                        defaultValue={display.size}
                        onBlur={e => save('size', e.target.value)}
                    />
                </div>
                <div className={styles.field}>
                    <label>Max Lines</label>
                    <input
                        type="number"
                        defaultValue={display.lines}
                        onBlur={e => save('lines', e.target.value)}
                    />
                </div>
                <div className={styles.field}>
                    <label>Timeout (s)</label>
                    <input
                        type="number"
                        defaultValue={display.timeout}
                        onBlur={e => save('timeout', e.target.value)}
                    />
                </div>
            </div>
            </div>
            <div className={styles.row}>
                <button
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => hide.mutate({ value: !display.hidden })}
                >
                    {display.hidden ? 'Show Captions' : 'Hide Captions'}
                </button>
                <button
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => clear.mutate()}
                >
                    Clear Captions
                </button>
            </div>
        </div>
    );
}

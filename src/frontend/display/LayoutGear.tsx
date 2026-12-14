import React, { useEffect, useRef, useState } from 'react';
import { trpc } from '../shared/trpc';
import { Layout, LayoutKey } from '../shared/outputs';

// Hidden layout dialog on the caption page. The gear shows only for a few
// seconds after the mouse moves over the page, so a vMix browser input (no
// mouse) never shows it.

const GEAR_SHOW_MS = 3000;

interface Props {
    output: number;
    layout: Layout;
}

export function LayoutGear({ output, layout }: Props) {
    const [gearVisible, setGearVisible] = useState(false);
    const [open, setOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    const setLayout = trpc.display.setLayout.useMutation({
        onSuccess: () => setError(null),
        onError: (err) => {
            console.error('[layout-gear] save failed', err);
            setError(`Save failed: ${err.message}`);
        },
    });

    useEffect(() => {
        const onMove = () => {
            setGearVisible(true);
            clearTimeout(hideTimer.current);
            hideTimer.current = setTimeout(() => setGearVisible(false), GEAR_SHOW_MS);
        };
        window.addEventListener('mousemove', onMove);
        return () => {
            window.removeEventListener('mousemove', onMove);
            clearTimeout(hideTimer.current);
        };
    }, []);

    const save = (key: LayoutKey, value: string) => setLayout.mutate({ output, key, value });

    return (
        <>
            {(gearVisible || open) && (
                <button
                    type="button"
                    className="lc-gear"
                    aria-label="Layout"
                    onClick={() => setOpen(o => !o)}
                >
                    ⚙
                </button>
            )}
            {open && (
                <div className="lc-dialog" role="dialog" aria-labelledby="lc-dialog-title">
                    <h2 id="lc-dialog-title">{output === 0 ? 'Layout' : `Layout · Output ${output}`}</h2>
                    {/* key remounts the fields when a remote change arrives */}
                    <div className="lc-dialog-fields" key={JSON.stringify(layout)}>
                        <label>
                            Position
                            <select defaultValue={layout.position} onChange={e => save('position', e.target.value)}>
                                <option value="0">Bottom</option>
                                <option value="1">Top</option>
                                <option value="2">Bottom with space for audience display</option>
                                <option value="3">Top with space for audience display</option>
                                <option value="4">Below top bar (72px)</option>
                                <option value="5">Above bottom bar (72px)</option>
                            </select>
                        </label>
                        <label>
                            Alignment
                            <select defaultValue={layout.align} onChange={e => save('align', e.target.value)}>
                                <option value="left">Left</option>
                                <option value="center">Center</option>
                                <option value="right">Right</option>
                            </select>
                        </label>
                        <label>
                            Text Size (px)
                            <input type="number" defaultValue={layout.size} onBlur={e => save('size', e.target.value)} />
                        </label>
                        <label>
                            Max Lines
                            <input type="number" defaultValue={layout.lines} onBlur={e => save('lines', e.target.value)} />
                        </label>
                        <label>
                            Timeout (s)
                            <input type="number" defaultValue={layout.timeout} onBlur={e => save('timeout', e.target.value)} />
                        </label>
                        <label>
                            Chroma Key
                            <input type="text" defaultValue={layout.chromaKey} onBlur={e => save('chromaKey', e.target.value)} />
                        </label>
                    </div>
                    {error && <div className="lc-dialog-error" role="alert">{error}</div>}
                    <button type="button" className="lc-dialog-close" onClick={() => setOpen(false)}>
                        Close
                    </button>
                </div>
            )}
        </>
    );
}

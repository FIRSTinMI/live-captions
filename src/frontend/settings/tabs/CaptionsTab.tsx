import React, { useEffect, useState } from 'react';
import { AppConfig } from '../../shared/types';
import { trpc } from '../../shared/trpc';
import {
    Layout, LayoutKey, commonLayout, inputLabel, layoutForOutput, outputHidden, outputIds, outputName, youtubeForOutput,
} from '../../shared/outputs';
import type { OutputSelection } from '../SettingsApp';
import styles from '../settings.module.css';

interface Props {
    config: AppConfig;
    selected: OutputSelection;
    onRefresh: () => void;
}

const POSITIONS: [number, string][] = [
    [0, 'Bottom'],
    [1, 'Top'],
    [2, 'Bottom with space for audience display'],
    [3, 'Top with space for audience display'],
    [4, 'Below top bar (72px)'],
    [5, 'Above bottom bar (72px)'],
];

const MIXED = 'Mixed values';

function useErrorLine(tag: string) {
    const [error, setError] = useState<string | null>(null);
    const onError = (what: string) => (err: { message: string }) => {
        console.error(`[${tag}] ${what} failed`, err);
        setError(`${what} failed: ${err.message}`);
    };
    return { error, clear: () => setError(null), onError };
}

export function CaptionsTab({ config, selected, onRefresh }: Props) {
    return selected === 'all'
        ? <AllOutputs config={config} onRefresh={onRefresh} />
        : <OneOutput key={selected} config={config} output={selected} onRefresh={onRefresh} />;
}

//#region Layout fields

interface LayoutFieldsProps {
    // undefined = outputs differ ("Mixed values").
    layout: Partial<Layout>;
    onSave: (key: LayoutKey, value: string) => void;
}

function LayoutFields({ layout, onSave }: LayoutFieldsProps) {
    const num = (key: 'size' | 'lines' | 'timeout', label: string) => (
        <div className={styles.field}>
            <label htmlFor={`layout-${key}`}>{label}</label>
            <input
                id={`layout-${key}`}
                type="number"
                defaultValue={layout[key] ?? ''}
                placeholder={layout[key] === undefined ? MIXED : undefined}
                onBlur={e => {
                    if (e.target.value === '' || e.target.value === String(layout[key] ?? '')) return;
                    onSave(key, e.target.value);
                }}
            />
        </div>
    );
    return (
        // key remounts the fields when a change arrives from elsewhere
        <div key={JSON.stringify(layout)}>
            <div className={styles.row}>
                <div className={styles.field}>
                    <label htmlFor="layout-position">Position</label>
                    <select id="layout-position" defaultValue={layout.position ?? ''} onChange={e => onSave('position', e.target.value)}>
                        {layout.position === undefined && <option value="" disabled>{MIXED}</option>}
                        {POSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                </div>
                <div className={styles.field}>
                    <label htmlFor="layout-align">Alignment</label>
                    <select id="layout-align" defaultValue={layout.align ?? ''} onChange={e => onSave('align', e.target.value)}>
                        {layout.align === undefined && <option value="" disabled>{MIXED}</option>}
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                    </select>
                </div>
                <div className={styles.field}>
                    <label htmlFor="layout-chromaKey">Chroma Key</label>
                    <input
                        id="layout-chromaKey"
                        type="text"
                        defaultValue={layout.chromaKey ?? ''}
                        placeholder={layout.chromaKey === undefined ? MIXED : 'rgba(0,0,0,0)'}
                        onBlur={e => {
                            if (e.target.value === '' || e.target.value === layout.chromaKey) return;
                            onSave('chromaKey', e.target.value);
                        }}
                    />
                </div>
            </div>
            <div className={styles.row}>
                {num('size', 'Text Size (px)')}
                {num('lines', 'Max Lines')}
                {num('timeout', 'Timeout (s)')}
            </div>
        </div>
    );
}

//#endregion

//#region One output

function OneOutput({ config, output, onRefresh }: { config: AppConfig; output: number; onRefresh: () => void }) {
    const { error, clear, onError } = useErrorLine('captions');
    const utils = trpc.useUtils();
    const setLayout = trpc.display.setLayout.useMutation({ onSuccess: () => { clear(); onRefresh(); }, onError: onError('Save') });
    const hide = trpc.display.hide.useMutation({ onSuccess: () => { clear(); onRefresh(); }, onError: onError('Hide') });
    const clearCaptions = trpc.display.clear.useMutation({ onSuccess: clear, onError: onError('Clear') });
    const setUrl = trpc.youtubeCaptions.setUrl.useMutation({
        onSuccess: () => { clear(); utils.youtubeCaptions.invalidate(); onRefresh(); },
        onError: onError('YouTube URL save'),
    });
    const setEnabled = trpc.youtubeCaptions.setEnabled.useMutation({
        onSuccess: () => { clear(); utils.youtubeCaptions.invalidate(); onRefresh(); },
        onError: onError('YouTube push save'),
    });
    const { data: status } = trpc.youtubeCaptions.pushStatus.useQuery({ output }, { refetchInterval: 1000 });

    const youtube = youtubeForOutput(config.youtubeCaptions, output);
    const [urlDraft, setUrlDraft] = useState(youtube.url ?? '');
    useEffect(() => setUrlDraft(youtube.url ?? ''), [youtube.url]);

    const hidden = outputHidden(config.display, output);
    const enabled = status?.enabled ?? youtube.enabled;
    const lastPushLabel = status?.lastPushAt
        ? `${Math.max(0, Math.round((Date.now() - status.lastPushAt) / 1000))}s ago`
        : 'never';
    const feeding = config.transcription.inputs
        .filter(i => (i.output ?? 0) === output || i.global)
        .map(i => inputLabel(i) + (i.global && (i.output ?? 0) !== output ? ' (Global)' : ''));

    function commitUrl() {
        const trimmed = urlDraft.trim();
        if (trimmed === (youtube.url ?? '')) return;
        setUrl.mutate({ output, url: trimmed === '' ? null : trimmed });
    }

    return (
        <div>
            <div className={styles.sectionHeader}><h3>Layout</h3></div>
            <LayoutFields
                layout={layoutForOutput(config.display, output)}
                onSave={(key, value) => setLayout.mutate({ output, key, value })}
            />
            <div className={styles.row}>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => hide.mutate({ output, value: !hidden })}>
                    {hidden ? 'Show Captions' : 'Hide Captions'}
                </button>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => clearCaptions.mutate({ output })}>
                    Clear Captions
                </button>
            </div>

            <div className={styles.sectionHeader} style={{ marginTop: 24 }}><h3>YouTube</h3></div>
            <div className={styles.row}>
                <div className={styles.field} style={{ flex: 3 }}>
                    <label htmlFor="yt-url">YouTube HTTP caption ingestion URL</label>
                    <input
                        id="yt-url"
                        type="text"
                        value={urlDraft}
                        onChange={e => setUrlDraft(e.target.value)}
                        onBlur={commitUrl}
                        placeholder="http://upload.youtube.com/closedcaption?cid=...&seq=..."
                    />
                </div>
                <div className={styles.field} style={{ flex: 0, minWidth: 130 }}>
                    <label>Push to YouTube</label>
                    <label className={styles.checkLine}>
                        <input
                            type="checkbox"
                            checked={enabled}
                            disabled={!youtube.url}
                            onChange={e => setEnabled.mutate({ output, enabled: e.target.checked })}
                        />
                        Enabled
                    </label>
                </div>
            </div>
            {status && (
                <div className={styles.aboutPre} style={{ margin: 0 }}>
                    <div>Running: {status.running ? 'yes' : 'no'}</div>
                    <div>Last push: {lastPushLabel}</div>
                    <div>Queue depth: {status.queueDepth}</div>
                    <div>Inputs: {feeding.length ? feeding.join(', ') : 'none'}</div>
                    {status.lastError && (
                        <div style={{ color: 'var(--danger)' }}>Last error: {status.lastError}</div>
                    )}
                </div>
            )}

            <div role="alert" className={styles.errorLine}>{error}</div>
        </div>
    );
}

//#endregion

//#region All outputs

function AllOutputs({ config, onRefresh }: { config: AppConfig; onRefresh: () => void }) {
    const { error, clear, onError } = useErrorLine('captions-all');
    const setLayoutAll = trpc.display.setLayoutAll.useMutation({ onSuccess: () => { clear(); onRefresh(); }, onError: onError('Save') });
    const hide = trpc.display.hide.useMutation({ onSuccess: () => { clear(); onRefresh(); }, onError: onError('Hide') });
    const clearCaptions = trpc.display.clear.useMutation({ onSuccess: clear, onError: onError('Clear') });
    const setGlobal = trpc.inputs.setGlobal.useMutation({ onSuccess: () => { clear(); onRefresh(); }, onError: onError('Global save') });
    const { data: pushes } = trpc.youtubeCaptions.pushStatusAll.useQuery(undefined, { refetchInterval: 1000 });

    const ids = outputIds(config.display, config.transcription.inputs);
    const inputs = config.transcription.inputs;

    const ago = (t: number | null) => t ? `${Math.max(0, Math.round((Date.now() - t) / 1000))}s ago` : 'never';

    return (
        <div>
            <div className={styles.sectionHeader}><h3>Layout</h3></div>
            <LayoutFields
                layout={commonLayout(config.display, ids)}
                onSave={(key, value) => setLayoutAll.mutate({ key, value })}
            />
            <div className={styles.row}>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => hide.mutate({ value: true })}>Hide All</button>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => hide.mutate({ value: false })}>Show All</button>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => clearCaptions.mutate({})}>Clear All</button>
            </div>

            <div className={styles.sectionHeader} style={{ marginTop: 24 }}><h3>Global Inputs</h3></div>
            {inputs.length === 0 ? (
                <p className={styles.emptyLine}>No inputs</p>
            ) : (
                <table className={styles.table}>
                    <thead><tr><th>Input</th><th>Home Output</th><th>Global</th></tr></thead>
                    <tbody>
                        {inputs.map(i => (
                            <tr key={i.id}>
                                <td>{inputLabel(i)}</td>
                                <td>{outputName(config.display, i.output ?? 0)}</td>
                                <td>
                                    <label className={styles.switch}>
                                        <input
                                            type="checkbox"
                                            aria-label={`Global: ${inputLabel(i)}`}
                                            checked={!!i.global}
                                            disabled={setGlobal.isPending}
                                            onChange={e => setGlobal.mutate({ id: i.id, global: e.target.checked })}
                                        />
                                        <span />
                                    </label>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            <div className={styles.sectionHeader} style={{ marginTop: 24 }}><h3>YouTube</h3></div>
            <table className={styles.table}>
                <thead><tr><th>Output</th><th>Push</th><th>Last Push</th><th>Last Error</th></tr></thead>
                <tbody>
                    {ids.map(id => {
                        const p = pushes?.find(s => s.output === id);
                        return (
                            <tr key={id}>
                                <td>{outputName(config.display, id)}</td>
                                <td>{p ? (p.running ? 'Running' : p.enabled ? 'On' : 'Off') : '…'}</td>
                                <td>{p ? ago(p.lastPushAt) : '…'}</td>
                                <td style={{ color: p?.lastError ? 'var(--danger)' : undefined }}>{p?.lastError ?? ''}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>

            <div role="alert" className={styles.errorLine}>{error}</div>
        </div>
    );
}

//#endregion

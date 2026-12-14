import React, { useEffect, useState } from 'react';
import { inputLabel } from '../hooks/useDeviceRelay';
import type { RemoteConfig } from '../hooks/useDeviceRelay';
import {
    LAYOUT_KEYS, MAX_OUTPUT, captionPagePath, commonLayout, inputOutput, layoutForOutput,
    outputHidden, outputIds, outputName, youtubeForOutput,
} from '../outputs';
import type { Layout, LayoutKey } from '../outputs';

export type OutputScope = number | 'all';

const inp = 'w-full border border-gray-300 dark:border-gray-600 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-700 dark:text-white disabled:opacity-50';
const label = 'text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400';
const sectionTitle = 'text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3 pb-2 border-b border-gray-100 dark:border-gray-700';
const btnPrimary = 'bg-blue-600 text-white rounded px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50';
const btnDark = 'bg-gray-600 text-white rounded px-3 py-1.5 text-xs font-medium hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed';
const btnLight = 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded px-3 py-1.5 text-xs font-medium hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed';
const th = 'text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 py-2 pr-3';
const td = 'py-2 pr-3 text-sm text-gray-900 dark:text-white align-middle';

export function scopeIds(config: RemoteConfig | null): number[] {
    return outputIds(config?.display, config?.transcription.inputs ?? []);
}

//#region Output picker

export function OutputPicker({ config, scope, onChange, onEdit }: {
    config: RemoteConfig | null;
    scope: OutputScope;
    onChange: (scope: OutputScope) => void;
    onEdit: () => void;
}) {
    const ids = scopeIds(config);
    return (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow mb-6 px-6 py-4 flex items-center gap-3">
            <label htmlFor="output-scope" className={label}>Output</label>
            <select id="output-scope" className={`${inp.replace('w-full ', '')} flex-1 min-w-0 max-w-sm`} value={String(scope)}
                onChange={e => onChange(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
                <option value="all">All Outputs</option>
                {ids.map(id => <option key={id} value={id}>{outputName(config?.display, id)}</option>)}
            </select>
            <button onClick={onEdit} aria-label="Outputs" title="Outputs"
                className="border border-gray-300 dark:border-gray-600 rounded p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
            </button>
        </div>
    );
}

//#endregion

//#region Outputs dialog

function NameCell({ value, disabled, onSave }: { value: string; disabled: boolean; onSave: (name: string) => void }) {
    const [draft, setDraft] = useState(value);
    useEffect(() => setDraft(value), [value]);
    return (
        <input className={inp} value={draft} maxLength={60} disabled={disabled} aria-label="Name"
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            onBlur={() => {
                const name = draft.trim();
                if (!name) { setDraft(value); return; }
                if (name !== value) onSave(name);
            }} />
    );
}

export function OutputsDialog({ config, online, send, onClose }: {
    config: RemoteConfig | null;
    online: boolean;
    send: (msg: unknown) => void;
    onClose: () => void;
}) {
    const ids = scopeIds(config);
    const inputs = config?.transcription.inputs ?? [];
    const port = (config?.server as { port?: number } | undefined)?.port ?? 3000;
    const [newName, setNewName] = useState('');
    const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
    const [copied, setCopied] = useState<number | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const urlFor = (id: number) => `http://localhost:${port}${captionPagePath(id)}`;

    async function copy(id: number) {
        try {
            await navigator.clipboard.writeText(urlFor(id));
            setCopied(id);
            setTimeout(() => setCopied(c => (c === id ? null : c)), 1500);
        } catch (err) {
            console.error('[outputs] copy failed', err);
            setError(`Copy failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    function add() {
        const name = newName.trim();
        if (!name) return;
        if (Math.max(...ids) >= MAX_OUTPUT) { setError(`Output limit: ${MAX_OUTPUT}`); return; }
        send({ type: 'addOutput', name });
        setNewName('');
        setError('');
    }

    return (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-auto" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div role="dialog" aria-modal="true" aria-labelledby="outputs-title"
                className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-3xl mt-16 p-6">
                <div className="flex items-center justify-between mb-4">
                    <h3 id="outputs-title" className="font-semibold text-gray-900 dark:text-white text-lg">Outputs</h3>
                    <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xl leading-none">×</button>
                </div>
                {!online && <p className="text-sm text-gray-400 mb-3">Device offline</p>}
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b border-gray-100 dark:border-gray-700">
                                <th className={th}>#</th>
                                <th className={th}>Name</th>
                                <th className={th}>Caption Page</th>
                                <th className={th}></th>
                            </tr>
                        </thead>
                        <tbody>
                            {ids.map(id => {
                                const moving = inputs.filter(i => inputOutput(i) === id).length;
                                return (
                                    <React.Fragment key={id}>
                                        <tr className="border-b border-gray-50 dark:border-gray-700">
                                            <td className={`${td} font-mono`}>{id}</td>
                                            <td className={`${td} w-56`}>
                                                <NameCell value={outputName(config?.display, id)} disabled={!online}
                                                    onSave={name => send({ type: 'renameOutput', output: id, name })} />
                                            </td>
                                            <td className={td}>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-xs text-gray-600 dark:text-gray-300 truncate">{urlFor(id)}</span>
                                                    <button onClick={() => copy(id)} className={btnLight}>{copied === id ? 'Copied' : 'Copy'}</button>
                                                </div>
                                            </td>
                                            <td className={`${td} text-right`}>
                                                {id !== 0 && (
                                                    <button onClick={() => setConfirmDelete(id)} disabled={!online}
                                                        className="text-xs text-red-500 hover:text-red-700 disabled:opacity-50">Delete</button>
                                                )}
                                            </td>
                                        </tr>
                                        {confirmDelete === id && (
                                            <tr className="bg-red-50 dark:bg-red-900/20">
                                                <td colSpan={4} className="px-3 py-2 text-sm">
                                                    <div className="flex items-center gap-3 flex-wrap">
                                                        <span className="text-red-700 dark:text-red-300">
                                                            Delete {outputName(config?.display, id)}? {moving} input(s) move to {outputName(config?.display, 0)}.
                                                        </span>
                                                        <button onClick={() => { send({ type: 'removeOutput', output: id }); setConfirmDelete(null); }}
                                                            className="bg-red-600 text-white rounded px-3 py-1 text-xs font-medium hover:bg-red-700">Delete</button>
                                                        <button onClick={() => setConfirmDelete(null)} className={btnLight}>Cancel</button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <form className="flex items-end gap-2 mt-4" onSubmit={e => { e.preventDefault(); add(); }}>
                    <div className="flex flex-col gap-1 flex-1 max-w-xs">
                        <label htmlFor="new-output-name" className={label}>Name</label>
                        <input id="new-output-name" className={inp} value={newName} maxLength={60} disabled={!online}
                            onChange={e => setNewName(e.target.value)} />
                    </div>
                    <button type="submit" disabled={!online || !newName.trim()} className={btnPrimary}>Add Output</button>
                </form>
                {error && <p role="alert" className="text-sm text-red-600 mt-3">{error}</p>}
            </div>
        </div>
    );
}

//#endregion

//#region Captions card

const POSITIONS: [number, string][] = [[0, 'Bottom'], [1, 'Top'], [2, 'Bottom (audience)'], [3, 'Top (audience)']];
const ALIGNS: [string, string][] = [['left', 'Left'], ['center', 'Center'], ['right', 'Right']];

function LayoutFields({ values, onChange, onCommit }: {
    values: Partial<Layout>;
    onChange: (key: LayoutKey, value: string) => void;
    onCommit: (key: LayoutKey, value: string) => void;
}) {
    const mixedCls = (key: LayoutKey) => values[key] === undefined ? 'text-gray-400 italic' : '';
    const select = (key: 'position' | 'align', options: [number | string, string][]) => (
        <select id={`layout-${key}`} className={`${inp} ${mixedCls(key)}`} value={values[key] === undefined ? '' : String(values[key])}
            onChange={e => { onChange(key, e.target.value); onCommit(key, e.target.value); }}>
            {values[key] === undefined && <option value="">Mixed values</option>}
            {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
    );
    const text = (key: Exclude<LayoutKey, 'position' | 'align'>, type: 'text' | 'number') => (
        <input id={`layout-${key}`} type={type} className={`${inp} ${mixedCls(key)}`}
            value={values[key] === undefined ? '' : String(values[key])}
            placeholder={values[key] === undefined ? 'Mixed values' : undefined}
            onChange={e => onChange(key, e.target.value)}
            onBlur={e => { if (e.target.value !== '') onCommit(key, e.target.value); }} />
    );
    const field = (key: LayoutKey, name: string, control: React.ReactNode) => (
        <div className="flex flex-col gap-1">
            <label htmlFor={`layout-${key}`} className={label}>{name}</label>
            {control}
        </div>
    );
    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-4">
            {field('position', 'Position', select('position', POSITIONS))}
            {field('align', 'Alignment', select('align', ALIGNS))}
            {field('chromaKey', 'Chroma Key', text('chromaKey', 'text'))}
            {field('size', 'Text Size (px)', text('size', 'number'))}
            {field('lines', 'Max Lines', text('lines', 'number'))}
            {field('timeout', 'Timeout (s)', text('timeout', 'number'))}
        </div>
    );
}

function parseLayout(key: LayoutKey, value: string): number | string | null {
    if (key === 'align' || key === 'chromaKey') return value;
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : null;
}

export function CaptionsCard({ config, scope, online, send, onSave, saving, savedMsg }: {
    config: RemoteConfig;
    scope: OutputScope;
    online: boolean;
    send: (msg: unknown) => void;
    onSave: (settings: Record<string, unknown>, section: 'display' | 'youtube') => void;
    saving: boolean;
    savedMsg: { section: 'display' | 'youtube'; text: string } | null;
}) {
    const ids = scopeIds(config);
    const display = config.display;
    const inputs = config.transcription.inputs ?? [];
    const base: Partial<Layout> = scope === 'all' ? commonLayout(display, ids) : layoutForOutput(display, scope);

    // Edited, not yet saved layout values. Save pushes only these keys, so an
    // output keeps falling back to output 0 for every value not changed here.
    const [draft, setDraft] = useState<Partial<Record<LayoutKey, string>>>({});
    const yt = scope === 'all' ? null : youtubeForOutput(config.youtubeCaptions, scope);
    const [ytUrl, setYtUrl] = useState('');
    const [ytEnabled, setYtEnabled] = useState(false);
    const scopeKey = String(scope);
    useEffect(() => { setDraft({}); }, [scopeKey]);
    useEffect(() => {
        setYtUrl(yt?.url ?? '');
        setYtEnabled(yt?.enabled ?? false);
    }, [scopeKey, yt?.url, yt?.enabled]);

    const values: Partial<Layout> = { ...base };
    for (const key of LAYOUT_KEYS) {
        if (draft[key] !== undefined) (values as Record<string, unknown>)[key] = draft[key];
    }

    function commitLive(key: LayoutKey, value: string) {
        if (!online || parseLayout(key, value) === null) return;
        if (scope === 'all') send({ type: 'setLayoutAll', key, value });
        else send({ type: 'setLayout', output: scope, key, value });
    }

    function saveDisplay() {
        const patch: Record<string, unknown> = {};
        for (const key of LAYOUT_KEYS) {
            const raw = draft[key];
            if (raw === undefined) continue;
            const parsed = parseLayout(key, raw);
            if (parsed !== null) patch[key] = parsed;
        }
        if (Object.keys(patch).length === 0) return;
        onSave(scope === 'all' ? { display: patch } : { display: { outputs: { [String(scope)]: patch } } }, 'display');
        setDraft({});
    }

    function saveYouTube() {
        if (scope === 'all') return;
        const entry = { url: ytUrl.trim() === '' ? null : ytUrl.trim(), enabled: ytUrl.trim() !== '' && ytEnabled };
        onSave(scope === 0 ? { youtubeCaptions: entry } : { youtubeCaptions: { outputs: { [String(scope)]: entry } } }, 'youtube');
    }

    const allHidden = ids.every(id => outputHidden(display, id));
    const hidden = scope === 'all' ? allHidden : outputHidden(display, scope);
    const msg = (section: 'display' | 'youtube') => savedMsg?.section === section
        ? <span className="text-sm text-green-600 dark:text-green-400">{savedMsg.text}</span> : null;
    const saveLabel = saving ? 'Saving...' : online ? 'Save & Push' : 'Save (sync on next connection)';

    return (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow mb-6 p-6 space-y-8">
            <h3 className="font-semibold text-gray-900 dark:text-white text-lg">Captions</h3>

            <section>
                <h4 className={sectionTitle}>Display</h4>
                <LayoutFields values={values}
                    onChange={(key, value) => setDraft(d => ({ ...d, [key]: value }))}
                    onCommit={commitLive} />
                <div className="flex flex-wrap gap-2 mb-4">
                    <button disabled={!online} className={btnDark}
                        onClick={() => send(scope === 'all' ? { type: 'hide', value: !allHidden } : { type: 'hide', value: !hidden, output: scope })}>
                        {scope === 'all' ? (allHidden ? 'Show All' : 'Hide All') : (hidden ? 'Show Captions' : 'Hide Captions')}
                    </button>
                    <button disabled={!online} className={btnLight}
                        onClick={() => send(scope === 'all' ? { type: 'clear' } : { type: 'clear', output: scope })}>
                        {scope === 'all' ? 'Clear All' : 'Clear Captions'}
                    </button>
                    <button disabled={!online} className={btnLight} onClick={() => send({ type: 'reloadDisplay' })}>
                        Refresh Display Clients
                    </button>
                </div>
                <div className="flex items-center gap-3">
                    <button onClick={saveDisplay} disabled={saving || Object.keys(draft).length === 0} className={btnPrimary}>{saveLabel}</button>
                    {msg('display')}
                </div>
            </section>

            {scope === 'all' ? (
                <>
                    <section>
                        <h4 className={sectionTitle}>Global Inputs</h4>
                        {inputs.length === 0 ? <p className="text-sm text-gray-400">No inputs</p> : (
                            <div className="overflow-x-auto">
                                <table className="w-full">
                                    <thead>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <th className={th}>Input</th><th className={th}>Output</th><th className={th}>Global</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {inputs.map(input => (
                                            <tr key={input.id} className="border-b border-gray-50 dark:border-gray-700">
                                                <td className={td}>{inputLabel(input)}</td>
                                                <td className={td}>{outputName(display, inputOutput(input))}</td>
                                                <td className={td}>
                                                    <input type="checkbox" aria-label={`Global ${inputLabel(input)}`} checked={input.global === true} disabled={!online}
                                                        onChange={e => send({ type: 'setGlobal', id: input.id, value: e.target.checked })} />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                    <section>
                        <h4 className={sectionTitle}>YouTube Caption Push</h4>
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr className="border-b border-gray-100 dark:border-gray-700">
                                        <th className={th}>Output</th><th className={th}>Ingestion URL</th><th className={th}>Push</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {ids.map(id => {
                                        const entry = youtubeForOutput(config.youtubeCaptions, id);
                                        return (
                                            <tr key={id} className="border-b border-gray-50 dark:border-gray-700">
                                                <td className={td}>{outputName(display, id)}</td>
                                                <td className={`${td} font-mono text-xs break-all`}>{entry.url ?? <span className="text-gray-400">None</span>}</td>
                                                <td className={td}>{entry.enabled ? 'On' : 'Off'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            ) : (
                <section>
                    <h4 className={sectionTitle}>YouTube Caption Push</h4>
                    <div className="flex flex-col gap-1 mb-3">
                        <label htmlFor="yt-url" className={label}>HTTP caption ingestion URL</label>
                        <input id="yt-url" type="text" className={inp} value={ytUrl} onChange={e => setYtUrl(e.target.value)}
                            placeholder="http://upload.youtube.com/closedcaption?cid=..." />
                    </div>
                    <div className="flex items-center gap-2 mb-3">
                        <input type="checkbox" id="yt-enabled" checked={ytEnabled} onChange={e => setYtEnabled(e.target.checked)} disabled={!ytUrl.trim()} />
                        <label htmlFor="yt-enabled" className="text-sm text-gray-700 dark:text-gray-300 cursor-pointer">Enabled</label>
                    </div>
                    <div className="flex items-center gap-3">
                        <button onClick={saveYouTube} disabled={saving} className={btnPrimary}>{saveLabel}</button>
                        {msg('youtube')}
                    </div>
                </section>
            )}
        </div>
    );
}

//#endregion

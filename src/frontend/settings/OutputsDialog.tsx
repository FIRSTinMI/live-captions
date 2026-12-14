import React, { useEffect, useState } from 'react';
import { trpc } from '../shared/trpc';
import { AppConfig } from '../shared/types';
import { captionPageUrl, homeInputs, outputIds, outputName } from '../shared/outputs';
import styles from './settings.module.css';

interface Props {
    config: AppConfig;
    onAdded: (id: number) => void;
    onRefresh: () => void;
    onClose: () => void;
}

// Every output in one place: name, caption page URL, delete, add.
export function OutputsDialog({ config, onAdded, onRefresh, onClose }: Props) {
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState<number | null>(null);
    const [newName, setNewName] = useState('');

    const fail = (what: string) => (err: { message: string }) => {
        console.error(`[outputs] ${what} failed`, err);
        setError(`${what} failed: ${err.message}`);
    };
    const rename = trpc.outputs.rename.useMutation({ onSuccess: () => { setError(null); onRefresh(); }, onError: fail('Rename') });
    const remove = trpc.outputs.remove.useMutation({ onSuccess: () => { setError(null); onRefresh(); }, onError: fail('Delete') });
    const add = trpc.outputs.add.useMutation({
        onSuccess: ({ id }) => { setError(null); setNewName(''); onAdded(id); onRefresh(); },
        onError: fail('Add'),
    });

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const ids = outputIds(config.display, config.transcription.inputs);
    const origin = window.location.origin;

    async function copy(id: number) {
        try {
            await navigator.clipboard.writeText(captionPageUrl(origin, id));
            setCopied(id);
            setTimeout(() => setCopied(c => (c === id ? null : c)), 1500);
        } catch (err) {
            console.error('[outputs] copy failed', err);
            setError(`Copy failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    function commitName(id: number, value: string) {
        const name = value.trim();
        if (!name || name === outputName(config.display, id)) return;
        rename.mutate({ output: id, name });
    }

    function confirmRemove(id: number) {
        const moved = homeInputs(config.transcription.inputs, id).length;
        const target = outputName(config.display, 0);
        const line = moved > 0
            ? `Delete ${outputName(config.display, id)}? ${moved} input(s) move to ${target}.`
            : `Delete ${outputName(config.display, id)}?`;
        if (confirm(line)) remove.mutate({ output: id });
    }

    function submitAdd(e: React.FormEvent) {
        e.preventDefault();
        const name = newName.trim();
        if (name) add.mutate({ name });
    }

    return (
        <div className={styles.dialogBackdrop} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="outputs-title">
                <div className={styles.dialogHeader}>
                    <h2 id="outputs-title">Outputs</h2>
                    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onClose}>Close</button>
                </div>

                <table className={styles.table}>
                    <thead>
                        <tr><th>#</th><th className={styles.dialogNameCol}>Name</th><th>URL</th><th /></tr>
                    </thead>
                    <tbody>
                        {ids.map(id => (
                            <tr key={id}>
                                <td className={styles.mono}>{id}</td>
                                <td>
                                    <input
                                        // key remounts the field when a rename arrives
                                        key={outputName(config.display, id)}
                                        type="text"
                                        aria-label={`Name of output ${id}`}
                                        defaultValue={outputName(config.display, id)}
                                        maxLength={60}
                                        onBlur={e => commitName(id, e.target.value)}
                                        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                    />
                                </td>
                                <td>
                                    <div className={styles.urlCell}>
                                        <input type="text" readOnly aria-label={`URL of output ${id}`} value={captionPageUrl(origin, id)} className={styles.mono} />
                                        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => copy(id)}>
                                            {copied === id ? 'Copied' : 'Copy'}
                                        </button>
                                    </div>
                                </td>
                                <td>
                                    {id !== 0 && (
                                        <button
                                            type="button"
                                            className={`${styles.btn} ${styles.btnDanger}`}
                                            onClick={() => confirmRemove(id)}
                                            disabled={remove.isPending}
                                        >
                                            Delete
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                <form className={styles.dialogAdd} onSubmit={submitAdd}>
                    <input
                        type="text"
                        aria-label="New output name"
                        placeholder="Name"
                        value={newName}
                        maxLength={60}
                        onChange={e => setNewName(e.target.value)}
                    />
                    <button type="submit" className={`${styles.btn} ${styles.btnSuccess}`} disabled={!newName.trim() || add.isPending}>
                        Add Output
                    </button>
                </form>

                <div role="alert" className={styles.dialogError}>{error}</div>
            </div>
        </div>
    );
}

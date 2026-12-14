import React, { useState } from 'react';
import { AppConfig } from '../../shared/types';
import { trpc } from '../../shared/trpc';
import styles from '../settings.module.css';

interface Props {
    config: AppConfig;
    onRefresh: () => void;
}

export function SystemTab({ config, onRefresh }: Props) {
    const utils = trpc.useUtils();
    const set = trpc.config.set.useMutation({ onSuccess: onRefresh });
    const setJson = trpc.config.setJson.useMutation({ onSuccess: onRefresh });
    const connect = trpc.cloud.connect.useMutation({
        onSuccess: () => { utils.cloud.status.invalidate(); onRefresh(); },
    });
    const disconnect = trpc.cloud.disconnect.useMutation({
        onSuccess: () => { utils.cloud.status.invalidate(); onRefresh(); },
    });
    const { data: cloudStatus } = trpc.cloud.status.useQuery();
    const setArray = trpc.config.setArray.useMutation({ onSuccess: onRefresh });
    const restart = trpc.server.restart.useMutation({
        onError: err => console.error('[system] restart failed', err),
    });

    const [pin, setPin] = useState('');
    const [connectError, setConnectError] = useState('');

    const isManaged = cloudStatus?.connected ?? false;

    function handleConnect() {
        setConnectError('');
        connect.mutate(
            { pin },
            {
                onSuccess: () => setPin(''),
                onError: (e) => setConnectError(e.message),
            }
        );
    }

    function handleDisconnect() {
        if (confirm('Disconnect from cloud management? API key will be cleared.')) {
            disconnect.mutate();
        }
    }

    return (
        <div>
            <div className={styles.sectionHeader}><h3>Transcription</h3></div>
            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Transcription Engine</label>
                    <select
                        defaultValue={config.transcription.engine}
                        onChange={e => set.mutate({ key: 'transcription.engine', value: e.target.value })}
                    >
                        <option value="googlev1">Google V1</option>
                        <option value="googlev2">Google V2</option>
                        <option value="april">April ASR (local) - Beta</option>
                    </select>
                </div>
            </div>

            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Profanity Filter</label>
                    <textarea
                        className={styles.blurredTextarea}
                        defaultValue={config.transcription.filter.join('\n')}
                        onBlur={e => setArray.mutate({
                            key: 'transcription.filter',
                            value: e.target.value.split('\n').filter(Boolean),
                        })}
                    />
                    <span className={styles.supporting}>
                        One word per line - +word adds, -word removes. Click to reveal.
                    </span>
                </div>
            </div>

            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Phrase Sets</label>
                    <textarea
                        defaultValue={config.transcription.phraseSets.join('\n')}
                        onBlur={e => setArray.mutate({
                            key: 'transcription.phraseSets',
                            value: e.target.value.split('\n').filter(Boolean),
                        })}
                    />
                    <span className={styles.supporting}>Must be configured with GCloud</span>
                </div>
            </div>

            <div className={styles.row}>
                <div className={styles.field}>
                    <label>
                        <input
                            type="checkbox"
                            defaultChecked={config.transcription.watchdogEnabled ?? true}
                            onChange={e => set.mutate({ key: 'transcription.watchdogEnabled', value: String(e.target.checked) })}
                            style={{ marginRight: 6 }}
                        />
                        Watchdog (auto-restart if mic is active but no captions for ~45s)
                    </label>
                </div>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                <button
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() => restart.mutate()}
                    disabled={restart.isPending}
                >
                    {restart.isPending ? 'Restarting…' : 'Apply & Restart'}
                </button>
                {restart.isSuccess && (
                    <span style={{ fontSize: 12, color: 'var(--success)' }}>✓ Restarted</span>
                )}
                {restart.isError && (
                    <span role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>Restart failed: {restart.error.message}</span>
                )}
            </div>

            <div className={styles.sectionHeader} style={{ marginTop: 24 }}><h3>Server</h3></div>
            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Port</label>
                    <input
                        type="number"
                        defaultValue={config.server.port}
                        onBlur={e => set.mutate({ key: 'server.port', value: e.target.value })}
                    />
                    <span className={styles.supporting}>Port for webserver</span>
                </div>
            </div>

            {/* Cloud managed device section */}
            <div className={styles.row}>
                <div className={styles.field}>
                    <label>Managed Device</label>
                    {isManaged ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <p style={{ color: 'var(--success)', fontWeight: 600 }}>
                                ✓ Connected as: {cloudStatus?.deviceName ?? 'Unknown'}
                            </p>
                            <span className={styles.supporting}>API key and credentials are managed by your administrator.</span>
                            <button className={`${styles.btn} ${styles.btnDanger}`} onClick={handleDisconnect} disabled={disconnect.isPending}
                                style={{ alignSelf: 'flex-start' }}>
                                {disconnect.isPending ? 'Disconnecting...' : 'Disconnect'}
                            </button>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <input
                                    type="text"
                                    value={pin}
                                    onChange={e => setPin(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && pin && handleConnect()}
                                    placeholder="Enter device PIN"
                                    style={{ flex: 1 }}
                                />
                                <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={handleConnect} disabled={connect.isPending || !pin}>
                                    {connect.isPending ? 'Connecting...' : 'Connect'}
                                </button>
                            </div>
                            {connectError && (
                                <span className={styles.supporting} style={{ color: 'var(--danger)' }}>{connectError}</span>
                            )}
                            <span className={styles.supporting}>Enter your device PIN to connect to cloud management.</span>
                        </div>
                    )}
                </div>
            </div>

            {/* Google credentials - hidden when managed */}
            {!isManaged && (
                <div className={styles.row}>
                    <div className={styles.field}>
                        <label>Google API Authentication</label>
                        <textarea
                            defaultValue={JSON.stringify(config.server.google, null, 4)}
                            onBlur={e => {
                                try {
                                    const parsed = JSON.parse(e.target.value);
                                    setJson.mutate({ key: 'server.google', value: parsed });
                                } catch {
                                    alert('Invalid JSON');
                                }
                            }}
                        />
                    </div>
                </div>
            )}

        </div>
    );
}

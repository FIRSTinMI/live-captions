import React, { useState, useEffect } from 'react';
import { trpc } from '../shared/trpc';
import { AppConfig, PhysicalDevice } from '../shared/types';
import { inputLabel, inputsForOutput, outputIds, outputName } from '../shared/outputs';
import { useVolumes, ConnectionStatus } from './useVolumes';
import { CaptionsTab } from './tabs/CaptionsTab';
import { InputsTab } from './tabs/InputsTab';
import { SystemTab } from './tabs/SystemTab';
import { AboutTab } from './tabs/AboutTab';
import { OutputsDialog } from './OutputsDialog';
import styles from './settings.module.css';

type Tab = 'captions' | 'inputs' | 'system' | 'about';

// Selected output in the header: one output number, or every output.
export type OutputSelection = number | 'all';

const TABS: { id: Tab; label: string; scoped: boolean }[] = [
    { id: 'captions', label: 'Captions', scoped: true },
    { id: 'inputs',   label: 'Inputs',   scoped: true },
    { id: 'system',   label: 'System',   scoped: false },
    { id: 'about',    label: 'About',    scoped: false },
];

// Links saved before the tabs were renamed.
const OLD_TABS: Record<string, Tab> = {
    display: 'captions',
    vmix: 'captions',
    transcription: 'inputs',
    server: 'system',
};

function tabFromHash(hash: string): Tab {
    const id = hash.slice(1);
    if (TABS.some(t => t.id === id)) return id as Tab;
    return OLD_TABS[id] ?? 'captions';
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
    const label = status === 'connected' ? 'Connected'
        : status === 'connecting'        ? 'Connecting…'
        :                                  'Disconnected';
    return (
        <div className={`${styles.connectionBadge} ${styles[status]}`}>
            <div className={styles.connectionDot} />
            {label}
        </div>
    );
}

export function SettingsApp() {
    const [activeTab, setActiveTab] = useState<Tab>(tabFromHash(window.location.hash));
    const [selected, setSelected] = useState<OutputSelection>(0);
    const [outputsOpen, setOutputsOpen] = useState(false);

    const configQuery = trpc.config.get.useQuery();
    const devicesQuery = trpc.devices.list.useQuery();
    const utils = trpc.useUtils();

    // Single volumes subscription - shared across header badge + InputsTab
    const { volumes, connected } = useVolumes();

    useEffect(() => {
        window.history.replaceState(null, document.title, `/settings.html#${activeTab}`);
    }, [activeTab]);

    function refresh() {
        utils.config.get.invalidate();
        utils.devices.list.invalidate();
    }

    const config = configQuery.data as AppConfig | undefined;
    const ids = config ? outputIds(config.display, config.transcription.inputs) : [0];

    // A deleted output falls back to output 0.
    useEffect(() => {
        if (selected !== 'all' && !ids.includes(selected)) setSelected(0);
    }, [ids.join(','), selected]);

    const isLoading = !config || !devicesQuery.data;
    const scoped = TABS.find(t => t.id === activeTab)?.scoped ?? false;

    function scopeLine(c: AppConfig): string {
        if (selected === 'all') return `All outputs: ${ids.map(id => outputName(c.display, id)).join(', ')}`;
        const feeding = inputsForOutput(c.transcription.inputs, selected)
            .map(i => inputLabel(i) + (i.global && (i.output ?? 0) !== selected ? ' (Global)' : ''));
        return `${outputName(c.display, selected)}: ${feeding.length ? feeding.join(', ') : 'No inputs'}`;
    }

    return (
        <div className={styles.container}>
            <div className={styles.appHeader}>
                <span className={styles.appTitle}>Live Captions - Settings</span>
                <span className={styles.appVersion}>v{__APP_VERSION__}</span>
                {config && (
                    <div className={`${styles.outputPicker} ${scoped ? '' : styles.outputPickerOff}`}>
                        <label htmlFor="output-select">Output</label>
                        <select
                            id="output-select"
                            value={String(selected)}
                            disabled={!scoped}
                            onChange={e => setSelected(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))}
                        >
                            <option value="all">All</option>
                            {ids.map(id => (
                                <option key={id} value={id}>{outputName(config.display, id)}</option>
                            ))}
                        </select>
                        <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSecondary} ${styles.iconBtn}`}
                            aria-label="Outputs"
                            title="Outputs"
                            onClick={() => setOutputsOpen(true)}
                        >
                            ✎
                        </button>
                    </div>
                )}
                <ConnectionBadge status={connected} />
            </div>

            {connected === 'disconnected' && (
                <div className={`${styles.alertBanner} ${styles.error}`}>
                    ⚠ Lost connection to the server. Mic levels and changes may not apply until reconnected.
                </div>
            )}

            {isLoading ? (
                <div style={{ padding: 40, color: 'var(--text-muted)', textAlign: 'center' }}>
                    Loading settings…
                </div>
            ) : (
                <>
                    <div className={styles.tabs}>
                        {TABS.map(t => (
                            <button
                                key={t.id}
                                className={`${styles.tab} ${activeTab === t.id ? styles.tabActive : ''}`}
                                onClick={() => setActiveTab(t.id)}
                            >
                                {t.label}
                            </button>
                        ))}
                        <a
                            href="https://docs.fimav.us/docs/software-guides/captions/"
                            target="_blank"
                            rel="noreferrer"
                            className={styles.tab}
                            style={{ textDecoration: 'none' }}
                        >
                            Docs
                        </a>
                    </div>

                    {scoped && <div className={styles.scopeLine}>{scopeLine(config)}</div>}

                    {activeTab === 'captions' && (
                        <CaptionsTab config={config} selected={selected} onRefresh={refresh} />
                    )}
                    {activeTab === 'inputs' && (
                        <InputsTab
                            config={config}
                            selected={selected}
                            physicalDevices={devicesQuery.data as PhysicalDevice[]}
                            volumes={volumes}
                            connected={connected}
                            onRefresh={refresh}
                        />
                    )}
                    {activeTab === 'system' && (
                        <SystemTab config={config} onRefresh={refresh} />
                    )}
                    {activeTab === 'about' && (
                        <AboutTab />
                    )}

                    {outputsOpen && (
                        <OutputsDialog
                            config={config}
                            onAdded={id => setSelected(id)}
                            onRefresh={refresh}
                            onClose={() => setOutputsOpen(false)}
                        />
                    )}
                </>
            )}
        </div>
    );
}

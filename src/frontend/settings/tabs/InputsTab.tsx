import React, { useEffect, useState } from 'react';
import { AppConfig, InputConfig, PhysicalDevice } from '../../shared/types';
import { trpc } from '../../shared/trpc';
import { outputIds, outputName } from '../../shared/outputs';
import { DeviceRow } from '../devices/DeviceRow';
import { VolumeEntry, ConnectionStatus } from '../useVolumes';
import type { OutputSelection } from '../SettingsApp';
import styles from '../settings.module.css';

const DEFAULT_COLORS = ['#EF5350', '#42A5F5', '#FFC107', '#D500F9', '#8BC34A', '#FFFFFF'];

interface Props {
    config: AppConfig;
    selected: OutputSelection;
    physicalDevices: PhysicalDevice[];
    volumes: Map<number, VolumeEntry>;
    connected: ConnectionStatus;
    onRefresh: () => void;
}

function makeNewDevice(id: number, count: number, output: number): InputConfig {
    return {
        id,
        device: 0,
        channel: 0,
        sampleRate: 16000,
        color: DEFAULT_COLORS[Math.min(count, DEFAULT_COLORS.length - 1)],
        driver: 7,
        threshold: 10,
        autoThreshold: true,
        thresholdLastSet: undefined,
        languages: ['en-us'],
        // 0 is the default output; leave it unset.
        ...(output > 0 ? { output } : {}),
    };
}

export function InputsTab({ config, selected, physicalDevices, volumes, connected, onRefresh }: Props) {
    const [devices, setDevices] = useState<InputConfig[]>(config.transcription.inputs);
    const [error, setError] = useState<string | null>(null);

    const setInputs = trpc.config.setInputs.useMutation();
    const restart = trpc.server.restart.useMutation();

    const outputs = outputIds(config.display, config.transcription.inputs)
        .map(id => ({ id, name: outputName(config.display, id) }));
    const globalIds = new Set(config.transcription.inputs.filter(i => i.global).map(i => i.id));
    const idsKey = outputs.map(o => o.id).join(',');

    // An output deleted from the Outputs dialog moved its inputs to output 0
    // on the server; move unsaved inputs here too, so Apply does not bring it back.
    useEffect(() => {
        const valid = new Set(outputs.map(o => o.id));
        setDevices(prev => prev.map(d => (d.output !== undefined && !valid.has(d.output) ? { ...d, output: undefined } : d)));
    }, [idsKey]);

    const visible = devices
        .map((device, index) => ({ device, index }))
        .filter(({ device }) => selected === 'all' || (device.output ?? 0) === selected);

    function addDevice(output: number) {
        setDevices(prev => {
            const id = prev.reduce((max, d) => Math.max(max, d.id), -1) + 1;
            return [...prev, makeNewDevice(id, prev.length, output)];
        });
    }

    function removeDevice(index: number) {
        setDevices(prev => prev.filter((_, i) => i !== index));
    }

    function updateDevice(index: number, updated: InputConfig) {
        setDevices(prev => prev.map((d, i) => i === index ? updated : d));
    }

    function applyAndRestart() {
        // Global is set from Captions > All and saves at once; keep the saved value.
        // Input names were removed; drop any name an older config still holds.
        const toSave = devices.map(d => {
            const { global: _stale, speaker: _name, ...rest } = d as InputConfig & { speaker?: string };
            return { ...rest, driver: 7, ...(globalIds.has(d.id) ? { global: true } : {}) };
        });
        const fail = (what: string) => (err: { message: string }) => {
            console.error(`[inputs] ${what} failed`, err);
            setError(`${what} failed: ${err.message}`);
        };
        setInputs.mutate(toSave, {
            onSuccess: () => {
                restart.mutate(undefined, {
                    onSuccess: () => {
                        setError(null);
                        alert('Settings saved, restarting server.');
                        onRefresh();
                    },
                    onError: fail('Restart'),
                });
            },
            onError: fail('Save'),
        });
    }

    const row = ({ device, index }: { device: InputConfig; index: number }) => (
        <DeviceRow
            key={`${device.id}:${idsKey}`}
            device={device}
            global={globalIds.has(device.id)}
            physicalDevices={physicalDevices}
            volumeEntry={volumes.get(device.id)}
            connected={connected === 'connected'}
            onRemove={() => removeDevice(index)}
            onChange={updated => updateDevice(index, updated)}
        />
    );

    // One output selected: its inputs, added to it. All: every output's
    // inputs under that output's name, each with its own add button.
    const groups = selected === 'all' ? outputs : outputs.filter(o => o.id === selected);

    return (
        <div>
            {groups.map(o => {
                const list = visible.filter(({ device }) => (device.output ?? 0) === o.id);
                return (
                    <div key={o.id} style={{ marginBottom: 24 }}>
                        <div className={styles.sectionHeader}>
                            <h3>{selected === 'all' ? o.name : 'Inputs'}</h3>
                            <button className={`${styles.btn} ${styles.btnSuccess}`} onClick={() => addDevice(o.id)}>
                                + Add Input
                            </button>
                        </div>
                        {list.length === 0 && <p className={styles.emptyLine}>No inputs</p>}
                        {list.map(row)}
                    </div>
                );
            })}

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 16 }}>
                <button
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={applyAndRestart}
                    disabled={setInputs.isPending || restart.isPending}
                >
                    {(setInputs.isPending || restart.isPending) ? 'Saving…' : 'Apply & Restart'}
                </button>
                {restart.isSuccess && (
                    <span style={{ fontSize: 12, color: 'var(--success)' }}>✓ Restarted</span>
                )}
            </div>
            <div role="alert" className={styles.errorLine}>{error}</div>
        </div>
    );
}

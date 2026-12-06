import React from 'react';
import { AppConfig } from '../../shared/types';
import { trpc } from '../../shared/trpc';
import styles from '../settings.module.css';

// Layout (position, size, lines, timeout, chroma key) is edited only from
// the gear on each caption page (display/LayoutGear.tsx).

interface Props {
    config: AppConfig;
    onRefresh: () => void;
}

export function DisplayTab({ config, onRefresh }: Props) {
    const hide = trpc.display.hide.useMutation({ onSuccess: onRefresh });
    const clear = trpc.display.clear.useMutation();

    const { display } = config;

    return (
        <div>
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

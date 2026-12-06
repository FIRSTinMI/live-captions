import { RtAudioApi } from "audify";
import type { OutputLayouts } from "../frontend/shared/outputs";

export interface DisplayConfig {
    position: number,
    size: number,
    lines: number,
    chromaKey: string,
    timeout: number,
    align: 'left' | 'center' | 'right',
    hidden: boolean;
    // Layout of outputs 1 and up, keyed by output number. Output 0 uses the
    // fields above. Absent until a layout is saved for another output.
    outputs?: OutputLayouts;
}

export interface ServerConfig {
    port: number;
    google: {
        projectId: string,
        scopes: string,
        credentials: {
            client_email: string,
            private_key: string;
        };
    };
    cloud: {
        deviceToken: string | null;
        deviceName: string | null;
    };
}

export interface TranscriptionConfig {
    filter: string[],
    streamingTimeout: number,
    inputs: InputConfig[],
    phraseSets: string[],
    engine: 'googlev1' | 'googlev2' | 'april';
    watchdogEnabled: boolean;
}

export type TransformationsConfig = { regex: RegExp, replacement: string; }[];

export interface YouTubeCaptionsConfig {
    url: string | null;
    enabled: boolean;
}

export interface InputConfig {
    id: number,
    device: number,
    deviceName?: string,
    speaker?: string,
    channel: number,
    sampleRate: number,
    color: string,
    driver: RtAudioApi.WINDOWS_ASIO | RtAudioApi.WINDOWS_DS | RtAudioApi.WINDOWS_WASAPI,
    threshold: number,
    autoThreshold?: boolean,
    thresholdLastSet?: number,
    languages: string[];
    // Caption output this input feeds (default 0). See frontend/shared/outputs.ts.
    output?: number;
}

export interface JSONConfig {
    display: DisplayConfig,
    server: ServerConfig,
    transcription: TranscriptionConfig,
    transformations: TransformationsConfig,
    youtubeCaptions: YouTubeCaptionsConfig;
}
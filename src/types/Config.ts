import { RtAudioApi } from "audify";
import type { OutputLayouts, OutputYouTube } from "../frontend/shared/outputs";

export interface DisplayConfig {
    position: number,
    size: number,
    lines: number,
    chromaKey: string,
    timeout: number,
    align: 'left' | 'center' | 'right',
    hidden: boolean;
    // Settings of each output keyed by output number: name, hidden and the
    // layout of outputs 1 and up. Output 0's layout and hidden are the fields
    // above; display.outputs["0"] holds only its name.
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
    // Output 0's push.
    url: string | null;
    enabled: boolean;
    // Push of outputs 1 and up, keyed by output number.
    outputs?: Record<string, OutputYouTube>;
}

export interface InputConfig {
    id: number,
    device: number,
    deviceName?: string,
    channel: number,
    sampleRate: number,
    color: string,
    driver: RtAudioApi.WINDOWS_ASIO | RtAudioApi.WINDOWS_DS | RtAudioApi.WINDOWS_WASAPI,
    threshold: number,
    autoThreshold?: boolean,
    thresholdLastSet?: number,
    languages: string[];
    // Home output of this input (default 0). See frontend/shared/outputs.ts.
    output?: number;
    // Shown on every output as well as its home output.
    global?: boolean;
}

export interface JSONConfig {
    display: DisplayConfig,
    server: ServerConfig,
    transcription: TranscriptionConfig,
    transformations: TransformationsConfig,
    youtubeCaptions: YouTubeCaptionsConfig;
}
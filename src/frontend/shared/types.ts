import type { OutputLayouts, OutputYouTube } from './outputs';

export interface Frame {
    type: 'words';
    device: number;
    isFinal: boolean;
    text: string;
    confidence: number;
    speaker?: string;
    skip?: number;
}

export interface DisplayConfig {
    position: number;
    size: number;
    lines: number;
    chromaKey: string;
    timeout: number;
    align: 'left' | 'center' | 'right';
    hidden: boolean;
    outputs?: OutputLayouts;
}

export interface ServerConfig {
    port: number;
    google: object;
}

export interface InputConfig {
    id: number;
    device: number;
    deviceName?: string;
    channel: number;
    sampleRate: number;
    color: string;
    driver: number;
    threshold: number;
    autoThreshold?: boolean;
    thresholdLastSet?: number;
    languages: string[];
    output?: number;
    global?: boolean;
}

export interface TranscriptionConfig {
    filter: string[];
    streamingTimeout: number;
    inputs: InputConfig[];
    phraseSets: string[];
    engine: 'googlev1' | 'googlev2' | 'april';
    watchdogEnabled?: boolean;
}

export interface YouTubeCaptionsConfig {
    url: string | null;
    enabled: boolean;
    outputs?: Record<string, OutputYouTube>;
}

export interface AppConfig {
    display: DisplayConfig;
    server: ServerConfig;
    transcription: TranscriptionConfig;
    youtubeCaptions: YouTubeCaptionsConfig;
}

// output absent = every caption page.
export type DisplayControlEvent =
    | { type: 'clear'; output?: number }
    | { type: 'hide'; value: boolean; output?: number }
    | { type: 'config' }
    | { type: 'reload' };

export interface MicStatusPayload {
    devices: { id: number; active: boolean }[];
}

export interface PhysicalDevice {
    id: number;
    name: string;
    inputChannels: number;
    outputChannels: number;
}

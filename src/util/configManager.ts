import { existsSync, readFileSync, writeFileSync } from 'fs';
import { DisplayConfig, JSONConfig, ServerConfig, TranscriptionConfig, TransformationsConfig, YouTubeCaptionsConfig } from '../types/Config';
import { configBus } from './eventBus';
import { LayoutKey, MAX_OUTPUT, OutputYouTube, outputIds, parseLayoutValue, youtubeForOutput } from '../frontend/shared/outputs';

export class ConfigManager {
    private file: string;

    public display: DisplayConfig = {
        position: 0,
        size: 42,
        lines: 2,
        chromaKey: 'rgba(0,0,0,0)',
        timeout: 5,
        align: 'left',
        hidden: false
    };

    public server: ServerConfig = {
        port: 3000,
        google: {
            projectId: '',
            scopes: 'https://www.googleapis.com/auth/cloud-platform',
            credentials: {
                client_email: '',
                private_key: ''
            }
        },
        cloud: {
            deviceToken: null,
            deviceName: null
        }
    };

    public transcription: TranscriptionConfig = {
        filter: [
            '-balls',
            '+gun',
            '+guns',
            '+pistol',
            '+pistols'
        ],
        streamingTimeout: 60e3,
        inputs: [],
        phraseSets: [
            'projects/829228050742/locations/global/phraseSets/fim-team-names',
            'projects/829228050742/locations/global/phraseSets/frc-terms'
        ],
        engine: 'googlev2',
        watchdogEnabled: true,
    };

    public youtubeCaptions: YouTubeCaptionsConfig = {
        url: null,
        enabled: false,
    };

    public transformations: TransformationsConfig = [
        {
            regex: /(\d\d)(\.| )(\d\d)/gm,
            replacement: "$1$3"
        },
        {
            regex: /(fucking?|bucking|bucket) gears/gmi,
            replacement: "Buc'n'Gears"
        },
        {
            regex: /(zoo buttocks|zubats)/gmi,
            replacement: "ZooBOTix"
        },
        {
            regex: /t(ea)? and t(ea)?/gmi,
            replacement: "TnT"
        },
        {
            regex: /blue (lines?|lions?)/gmi,
            replacement: "Blue Alliance"
        },
        {
            regex: /red (lines?|lions?)/gmi,
            replacement: "Red Alliance"
        },
        {
            regex: /the bears/gmi,
            replacement: "Da Bears"
        },
        {
            regex: /try sonic's/gmi,
            replacement: "TriSonics"
        },
        {
            regex: /soccer tr?uck/gmi,
            replacement: "Saugatuck"
        },
        {
            regex: /so (i've|i) (been|can) driving/gmi,
            replacement: "step up and drive"
        },
        {
            regex: /drivers? behind a lines?/gmi,
            replacement: 'drivers behind the lines'
        },
        {
            regex: /drunk town thunder/gmi,
            replacement: "Truck Town Thunder"
        },
        {
            regex: /rubble eagles/gmi,
            replacement: "RoboEagles"
        },
        {
            regex: /bender butts/gmi,
            replacement: "Vander Bots"
        },
        {
            regex: /woody/gmi,
            replacement: "Woodie"
        },
        {
            regex: /app to field/gmi,
            replacement: "Aptiv Field"
        },
        {
            regex: /active field/gmi,
            replacement: "Aptiv Field"
        },
        {
            regex: /(\d\d)( ?)(\d)(:| )(\d\d)/gm,
            replacement: "$1$3$5"
        },
        {
            regex: /butts/gmi,
            replacement: "bots"
        },
        {
            regex: /tally up/gmi,
            replacement: "teleop"
        },
        {
            regex: /reef escape/gim,
            replacement: "Reefscape"
        }
    ];

    constructor(file: string) {
        this.file = file;
        this.load();
    }

    public save() {
        const save = this.get();
        const newTransformations = [];
        for (let transformation of save.transformations) {
            newTransformations.push({
                regex: transformation.regex.toString(),
                replacement: transformation.replacement
            });
        }
        writeFileSync(this.file, JSON.stringify({
            ...save,
            transformations: newTransformations
        }, null, 4));
        configBus.emit('saved', save);
    }

    public load() {
        if (!existsSync(this.file)) {
            this.save();
        }

        const json = JSON.parse(readFileSync(this.file).toString());
        this.display = overloadConfig(this.display, json.display);
        this.server = overloadConfig(this.server, json.server);
        const parsedTransformations = parseTransformations(json.transformations);
        for (let transformation of parsedTransformations) {
            if (!this.transformations.find(t => t.regex.toString() === transformation.regex.toString())) {
                this.transformations.push(transformation);
            }
        }

        this.transcription = overloadConfig(this.transcription, json.transcription);
        this.youtubeCaptions = overloadConfig(this.youtubeCaptions, json.youtubeCaptions);
        this.save();
    }

    public get(): JSONConfig {
        return {
            display: this.display,
            server: this.server,
            transcription: this.transcription,
            transformations: this.transformations,
            youtubeCaptions: this.youtubeCaptions
        };
    }

    //#region Caption outputs

    // Save one layout value for a caption output. Output 0 is the top-level
    // display settings, exactly as display.<key> through set().
    public setLayout(output: number, key: LayoutKey, value: string) {
        if (output === 0) {
            this.set(`display.${key}`, value);
            return;
        }
        const parsed = parseLayoutValue(key, value);
        if (parsed === null) throw new Error(`${key} not valid: ${value}`);
        const entry = this.outputEntry(output);
        (entry as Record<string, unknown>)[key] = parsed;
    }

    // One layout value for every output: output 0 takes the value and the
    // other outputs drop their own, so they all fall back to output 0.
    public setLayoutAll(key: LayoutKey, value: string) {
        if (parseLayoutValue(key, value) === null) throw new Error(`${key} not valid: ${value}`);
        this.set(`display.${key}`, value);
        this.clearLayoutOverrides([key]);
    }

    public clearLayoutOverrides(keys: readonly LayoutKey[]) {
        for (const entry of Object.values(this.display.outputs ?? {})) {
            for (const key of keys) delete entry[key];
        }
    }

    // output undefined = every output.
    public setHidden(output: number | undefined, value: boolean) {
        if (output === undefined) {
            this.display.hidden = value;
            for (const id of this.outputIds()) {
                if (id !== 0) this.outputEntry(id).hidden = value;
            }
            return;
        }
        if (output === 0) this.display.hidden = value;
        else this.outputEntry(output).hidden = value;
    }

    public outputIds(): number[] {
        return outputIds(this.display, this.transcription.inputs);
    }

    public addOutput(name: string): number {
        const id = Math.max(...this.outputIds()) + 1;
        if (id > MAX_OUTPUT) throw new Error(`Output limit is ${MAX_OUTPUT}`);
        this.outputEntry(id).name = name.trim();
        return id;
    }

    public renameOutput(output: number, name: string) {
        if (!this.outputIds().includes(output)) throw new Error(`No output ${output}`);
        this.outputEntry(output).name = name.trim();
    }

    // Output 0 cannot be removed. The removed output's inputs move to output 0.
    public removeOutput(output: number) {
        if (output === 0) throw new Error('Output 0 cannot be removed');
        if (!this.outputIds().includes(output)) throw new Error(`No output ${output}`);
        delete this.display.outputs?.[String(output)];
        delete this.youtubeCaptions.outputs?.[String(output)];
        for (const input of this.transcription.inputs) {
            if (input.output === output) delete input.output;
        }
    }

    public setGlobal(inputId: number, global: boolean) {
        const input = this.transcription.inputs.find(i => i.id === inputId);
        if (!input) throw new Error(`No input ${inputId}`);
        if (global) input.global = true;
        else delete input.global;
    }

    public youtubeFor(output: number): OutputYouTube {
        return youtubeForOutput(this.youtubeCaptions, output);
    }

    public setYouTube(output: number, patch: Partial<OutputYouTube>) {
        if (output === 0) {
            if (patch.url !== undefined) this.youtubeCaptions.url = patch.url;
            if (patch.enabled !== undefined) this.youtubeCaptions.enabled = patch.enabled;
            return;
        }
        const outputs = this.youtubeCaptions.outputs ?? {};
        outputs[String(output)] = { ...this.youtubeFor(output), ...patch };
        this.youtubeCaptions.outputs = outputs;
    }

    private outputEntry(output: number) {
        const outputs = this.display.outputs ?? {};
        const entry = outputs[String(output)] ?? {};
        outputs[String(output)] = entry;
        this.display.outputs = outputs;
        return entry;
    }

    //#endregion

    public set(path: string, value: any) {
        switch (path) {
            case 'server.port':
                this.server.port = parseInt(value);
                break;
            case 'display.position':
                this.display.position = parseInt(value);
                break;
            case 'display.size':
                this.display.size = parseInt(value);
                break;
            case 'display.lines':
                this.display.lines = parseInt(value);
                break;
            case 'display.chromaKey':
                this.display.chromaKey = value;
                break;
            case 'display.timeout':
                this.display.timeout = parseInt(value);
                break;
            case 'display.align':
                this.display.align = value;
                break;
            case 'transcription.engine':
                this.transcription.engine = value;
                break;
            case 'transcription.hidden':
                this.display.hidden = value;
                break;
            case 'transcription.watchdogEnabled':
                this.transcription.watchdogEnabled = value === 'true';
                break;
            case 'server.cloud.deviceToken':
                this.server.cloud.deviceToken = value === '' ? null : value;
                break;
            case 'server.cloud.deviceName':
                this.server.cloud.deviceName = value === '' ? null : value;
                break;
            case 'youtubeCaptions.url':
                this.youtubeCaptions.url = value === '' ? null : value;
                break;
            case 'youtubeCaptions.enabled':
                this.youtubeCaptions.enabled = value === 'true';
                break;
        }
    }
}

/*
* objA: Default object
* objB: Loaded object from config
*/
function overloadConfig(objA: any, objB: any, parent?: any, key?: string) {
    if (objB === undefined && objA) {
        // If loaded undefined, use default
        return objA;
    } else if (objA === undefined && parent && key) {
        // If loaded has option that's not default, preserve it
        return objB;
    } else if (Array.isArray(objB)) {
        // If loaded is array, replace it
        objA = objB;
    } else if (typeof objB === 'object') {
        // If loaded is object, then recurse
        for (let key in objB) {
            objA[key] = overloadConfig(objA[key], objB[key], objA, key);
        }
    } else {
        // If loaded is not undefined, array, or object, then it's something else and just preserve it
        objA = objB;
    }
    return objA;
}

export function parseTransformations(transformations: { regex: string, replacement: string; }[]) {
    const newTransformations: { regex: RegExp, replacement: string; }[] = [];
    if (!transformations) return newTransformations;
    for (let transformation of transformations) {
        const splitRegex = transformation.regex.split('/');
        const options = splitRegex.pop();
        const regex = splitRegex.slice(1).join('/');
        newTransformations.push({
            regex: new RegExp(regex, options),
            replacement: transformation.replacement
        });
    }
    return newTransformations;
}
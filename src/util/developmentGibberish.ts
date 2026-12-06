import { Frame } from '../types/Frame';
import { captionBus } from './eventBus';
import { LoremIpsum } from "lorem-ipsum";

const lorem = new LoremIpsum({
    sentencesPerParagraph: {
        max: 8,
        min: 4
    },
    wordsPerSentence: {
        max: 16,
        min: 4
    }
});

function dispatchSentence(frame: Frame, wordsLeft: string[], resolve: () => void) {
    if (wordsLeft.length < 1) {
        frame.isFinal = true;
    } else {
        frame.text += ' ' + wordsLeft[0];
        frame.text = frame.text.trim();
        wordsLeft = wordsLeft.slice(1);
    }

    captionBus.emit('frame', { ...frame });

    if (frame.isFinal) return resolve();
    setTimeout(() => dispatchSentence(frame, wordsLeft, resolve), Math.round((Math.random() * 1000) + 100));
}

async function startGibberishLoop(i: number) {
    await new Promise<void>((resolve) => {
        dispatchSentence({
            device: i,
            type: 'words',
            isFinal: false,
            text: '',
            confidence: 1
        }, lorem.generateSentences(1).replace('.', '').split(' '), resolve);
    });
    setTimeout(() => startGibberishLoop(i), Math.round((Math.random() * 10000) + 1000));
}

// Fake caption frames for each input id, on the same bus real engines use.
export function gibberish(deviceIds: number[]) {
    for (const id of deviceIds) {
        startGibberishLoop(id);
    }
}

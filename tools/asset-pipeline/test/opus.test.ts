import { decodeWav } from '@open-northland/formats/audio/wav';
import { RECORDING_PROFILES } from '@open-northland/map-format';
import { encodeRecording } from '@open-northland/map-import/recording';
import { describe, expect, it } from 'vitest';
import { monoRecording, pipelineOpus } from '../src/opus.js';
import { pcmWav } from './support/wav.js';

const SAMPLE_RATE = 22_050;
const FRAMES = SAMPLE_RATE / 2;

/** Half a second of a different tone in each of `channels`. */
function tones(channels: number): Uint8Array {
  const samples = Int16Array.from({ length: FRAMES * channels }, (_, i) =>
    Math.round(8000 * Math.sin(Math.floor(i / channels) * 0.05 * (1 + (i % channels)))),
  );
  return pcmWav(samples, SAMPLE_RATE, channels);
}

describe('monoRecording', () => {
  it.each([{ channels: 1 }, { channels: 2 }])(
    'is the recording the map import makes of a voice of $channels channel(s)',
    async ({ channels }) => {
      const wav = tones(channels);
      const { bitrate } = RECORDING_PROFILES.voice;
      expect(await monoRecording.run({ wav, bitrate })).toEqual(
        encodeRecording(decodeWav(wav), await pipelineOpus()),
      );
    },
  );
});

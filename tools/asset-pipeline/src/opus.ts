import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { lazyOggOpusEncoder, OGG_OPUS_WASM } from '@open-northland/formats/audio/opus';
import { mixToMono } from '@open-northland/formats/audio/pcm';
import { decodeWav } from '@open-northland/formats/audio/wav';
import type { Task } from './work/task.js';

/** The Ogg Opus encoder the stages share. */
export const pipelineOpus = lazyOggOpusEncoder(() =>
  readFile(createRequire(import.meta.url).resolve(OGG_OPUS_WASM)),
);

/** A wav clip and the mono recording to make of it. */
interface MonoRecording {
  readonly wav: Uint8Array;
  readonly bitrate: number;
}

/** A wav mixed to mono as an Ogg Opus file, kept between runs under a digest of the code this module
 *  reaches: `encodeRecording` of the map import, whose package changes with the rules, for a voice. */
export const monoRecording: Task<MonoRecording, Uint8Array> = {
  module: import.meta.url,
  name: 'monoRecording',
  run: async ({ wav, bitrate }) => {
    const { channels, sampleRate } = decodeWav(wav);
    return (await pipelineOpus())([mixToMono(channels)], sampleRate, bitrate);
  },
  kept: () => true,
};

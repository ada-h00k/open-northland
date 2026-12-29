import { type ContextFactory, webAudioContextFactory } from '@open-northland/audio';
import { diag } from '@open-northland/platform/log';

/** Creating an audio context opens the output device synchronously, which has blocked the main thread
 *  for seconds on some Windows machines. A creation this slow is logged, so a freeze report names it
 *  even without a stack. */
const SLOW_AUDIO_CONTEXT_MS = 500;

/** An audio context, logging a call that took {@link SLOW_AUDIO_CONTEXT_MS} or longer. */
export const timedAudioContext: ContextFactory = () => {
  const startMs = performance.now();
  const ctx = webAudioContextFactory();
  const ms = Math.round(performance.now() - startMs);
  if (ms >= SLOW_AUDIO_CONTEXT_MS) {
    diag.warn('audio', `audio context took ${ms} ms to create`, {
      ms,
      sampleRate: ctx?.sampleRate ?? null,
      baseLatency: ctx?.baseLatency ?? null,
    });
  }
  return ctx;
};

/** A tenth of a second of silence as an 8 kHz mono 8-bit wav: the header with the first sample, then three
 *  samples to a group. */
const SILENT_WAV = `data:audio/wav;base64,UklGRkYDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSIDAACA${'gICA'.repeat(267)}`;
/** A clip played through this fast says the device is awake. A slower one is played again: Chromium waits
 *  about 10 s for a device and then goes on without it. On a healthy Windows laptop the first clip of a
 *  page took 660 to 760 ms. */
const AWAKE_MS = 2000;
/** A clip not through by now gets a new one, since a stream can hang where the next one would play. */
const TRY_MS = 10_000;
/** After this many clips the context is created all the same. */
const WAKE_TRIES = 5;

/** Whether a page keeps the right to start sound past the gesture's own task, as Chromium's does: other
 *  browsers start a context only inside it. */
export function soundOutlivesGesture(): boolean {
  return 'userAgentData' in navigator;
}

/**
 * Settles once the output device plays. Creating a context asks for the device too, but holds the main
 * thread until the answer. An audio element asks without holding it, and the context created next finds
 * the device open. A clip that only started is too early: the device still opens, and the context waits.
 */
export async function outputDeviceAwake(): Promise<void> {
  for (let tries = 0; tries < WAKE_TRIES; tries++) {
    const startMs = performance.now();
    try {
      await Promise.race([
        playThrough(new Audio(SILENT_WAV)),
        new Promise((resolve) => setTimeout(resolve, TRY_MS)),
      ]);
    } catch {
      return; // The context finds out by itself what the element may not play.
    }
    if (performance.now() - startMs < AWAKE_MS) return;
  }
}

async function playThrough(clip: HTMLAudioElement): Promise<void> {
  const over = new Promise<void>((resolve) => {
    clip.onended = () => resolve();
    clip.onerror = () => resolve();
  });
  await clip.play();
  await over;
}

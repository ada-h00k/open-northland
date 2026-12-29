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
/** A device that answers this fast is awake. A cold one took 240 to 290 ms on a healthy Windows laptop. */
const AWAKE_MS = 1000;
/** Chromium stops waiting for a device after about 10 s: one slower than that is asked again, this many
 *  times before the context is created all the same. */
const WAKE_TRIES = 5;

/** Whether a page keeps the right to start sound past the gesture's own task, as Chromium's does: other
 *  browsers start a context only inside it. */
export function soundOutlivesGesture(): boolean {
  return 'userAgentData' in navigator;
}

/**
 * Settles once the output device answers. Creating a context asks for the device too, but holds the main
 * thread until the answer. An audio element asks without holding it, and the context created next finds
 * the device open.
 */
export async function outputDeviceAwake(): Promise<void> {
  for (let tries = 0; tries < WAKE_TRIES; tries++) {
    const startMs = performance.now();
    try {
      await new Audio(SILENT_WAV).play();
    } catch {
      return; // The context finds out by itself what the element may not play.
    }
    if (performance.now() - startMs < AWAKE_MS) return;
  }
}

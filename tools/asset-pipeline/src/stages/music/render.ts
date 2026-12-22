import { integratedLoudness, levellingGainDb, samplePeakDb } from '@open-northland/formats/audio/loudness';
import {
  decodeSegmentAudiopath,
  decodeSegmentTiming,
  musicTimeToSeconds,
} from '@open-northland/formats/audio/sgt';
import type { Task } from '../../work/task.js';
import type { SegmentEvents } from './events.js';
import { interpretSegment } from './interpret.js';
import { encodeOgg } from './ogg-encode.js';
import { applyWavesReverb } from './reverb.js';
import { type DlsSource, loadDlsBank, synthesizeEvents } from './synthesize.js';

// A track is kept between runs under a digest of the code this module reaches, so it imports no value of
// `@open-northland/data`, which changes with the rules.

/** Synth render parameters: 44.1 kHz stereo, encoder quality ~mid VBR. */
const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const VBR_QUALITY = 3;
/**
 * Brings the mix back inside full scale: 12 of the 64 segments peak above it once the reverb's wet
 * sum is added, and this scaling is what keeps them from clipping rather than a spare margin over
 * one. Uniform, so the files keep the original's relative loudness (original behavior: music level
 * follows only the master volume and the jingle duck); the manifest's per-track `gainDb` levels them
 * at playback instead. The runtime music bus undoes this file headroom. Anything that raises levels
 * here lands on 0 dBFS.
 */
const MASTER_GAIN = 10 ** (-3 / 20);
/** Synthesized headroom over the two rendered passes, in whole seconds; trimmed away at encode. */
const RENDER_TAIL_S = 1;
/**
 * Longest segment this stage will render. `mtLength` is four unvalidated bytes that size every buffer
 * downstream, so a corrupt or hostile header must be rejected here rather than allocating from it. The
 * owned corpus tops out near 128 s per pass.
 */
const MAX_SEGMENT_S = 300;

/** A segment and the DLS collections its bands name. */
interface TrackSource {
  readonly segment: Uint8Array;
  readonly banks: readonly DlsSource[];
}

/** A rendered track: the ogg, its ring-loop region and its loudness correction, as the manifest names
 *  them. */
interface RenderedTrack {
  readonly ogg: Uint8Array;
  readonly loopStartS: number;
  readonly loopEndS: number;
  readonly loudnessLufs: number | null;
  readonly gainDb: number;
}

/** The lower-cased file names of the DLS collections `segment` plays. Throws for a segment no track
 *  renders from. */
export function collectionsOf(segment: Uint8Array): Set<string> {
  return new Set(interpretTrack(segment).events.instances.map(({ dls }) => dls.toLowerCase()));
}

/** The segment's events over the two passes a track carries. */
function interpretTrack(segment: Uint8Array): { events: SegmentEvents; renderSeconds: number } {
  const timing = decodeSegmentTiming(segment);
  if (timing === undefined) throw new Error('no segh header');
  const totalS = musicTimeToSeconds(timing.lengthTicks, timing.tempos);
  if (!(totalS > 0) || totalS > MAX_SEGMENT_S) {
    throw new Error(`segment length ${timing.lengthTicks} ticks is out of range`);
  }
  const renderSeconds = Math.ceil(totalS * 2) + RENDER_TAIL_S;
  const events = interpretSegment(segment, {
    sampleRate: SAMPLE_RATE,
    audioChannels: CHANNELS,
    renderSeconds,
  });
  return { events, renderSeconds };
}

async function renderSegment({ segment, banks }: TrackSource): Promise<RenderedTrack> {
  const { events, renderSeconds } = interpretTrack(segment);
  const [loopStartFrame, loopEndFrame] = events.segmentEndFrames;
  if (loopStartFrame === undefined || loopEndFrame === undefined) {
    throw new Error('the render window did not reach two segment ends');
  }
  // Equal ends mean the frame clock never ran: no band ever opened a performance channel.
  if (loopEndFrame <= loopStartFrame) throw new Error('the segment opened no performance channel');
  const loaded = new Map(banks.map((source) => [source.file.toLowerCase(), loadDlsBank(source)]));
  const synthesized = await synthesizeEvents(events, loaded, SAMPLE_RATE, renderSeconds * SAMPLE_RATE);
  const audiopath = decodeSegmentAudiopath(segment);
  if (audiopath?.reverb !== undefined) applyWavesReverb(synthesized, SAMPLE_RATE, audiopath.reverb);
  for (const channel of synthesized) {
    for (let i = 0; i < channel.length; i++) channel[i] = (channel[i] ?? 0) * MASTER_GAIN;
  }
  if (loopEndFrame > (synthesized[0]?.length ?? 0)) {
    throw new Error(`second segment end at frame ${loopEndFrame} lies past the synthesized buffer`);
  }
  // Measured over the published file, both passes, after the uniform headroom scaling.
  const loudness = integratedLoudness(synthesized, loopEndFrame, SAMPLE_RATE);
  return {
    ogg: await encodeOgg(synthesized, loopEndFrame, SAMPLE_RATE, VBR_QUALITY),
    loopStartS: loopStartFrame / SAMPLE_RATE,
    loopEndS: loopEndFrame / SAMPLE_RATE,
    loudnessLufs: Number.isFinite(loudness) ? loudness : null,
    gainDb: levellingGainDb(loudness, samplePeakDb(synthesized, loopEndFrame)),
  };
}

export const musicTrack: Task<TrackSource, RenderedTrack> = {
  module: import.meta.url,
  name: 'musicTrack',
  run: renderSegment,
  kept: () => true,
};

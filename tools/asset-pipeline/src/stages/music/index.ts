import { createHash } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  FNV_OFFSET_BASIS,
  fnvHex,
  fnvMixWord,
  MUSIC_MANIFEST_VERSION,
  type MusicManifestTrack,
} from '@open-northland/data';
import { errorMessage } from '../../errors.js';
import { statIfExists, writeFileWithParents } from '../../files.js';
import { reportMissing } from '../../report.js';
import { findPathCaseInsensitive, type SourceRoots } from '../../roots.js';
import { inOrder, runTask } from '../../work/task.js';
import { writeJsonFile } from '../content-tree.js';
import { collectionsOf, musicTrack } from './render.js';

/**
 * Music stage: render the `DataX/DM2` DirectMusic segments to one ogg track each. The performance
 * interpreter turns each segment into timed note/controller events; spessasynth synthesizes them
 * from the game's DLS banks. The authored Waves Reverb from each segment's embedded audiopath
 * applies to the whole mix (the original creates the music audiopath from the segment's own config;
 * deviation: it builds that path once, from the first segment played, where this render honours
 * each segment's own values).
 * The original plays a segment with infinite repeats and no break (repeat count -1), so each track carries two
 * passes: the first opens from silence, the second starts under the first's decay tails, and the
 * published loop points ring-loop that second pass. Both points come from the interpreter's own
 * segment-end frames, so they cannot drift from the events.
 * Deviation: the audiopath's 22050 Hz port rate is a synth-port request, not an output format, and
 * is not applied - the owned install's `music_mode 3` initialises the synth at 44100 Hz, and most
 * DLS samples are 44.1 kHz. Without `DataX/DM2` under the mod root, or a segment in it, the stage reports
 * the soundtrack missing and writes none.
 */

/** The renderer's revision the manifest names beside its sources; nothing decides by either. */
const RENDER_VERSION = 17;

export const MUSIC_DIR = 'music';
export const MUSIC_MANIFEST_NAME = 'manifest.json';

export interface MusicStageResult {
  readonly rendered: number;
  /** Segments that failed to decode or render, each reported. */
  readonly failed: number;
  /** Why the stage did nothing, when it was skipped entirely. */
  readonly skipped?: string;
}

/** FNV-1a over the input sizes, so the manifest carries one short token instead of a file list. */
async function sourcesFingerprint(dm2: string, files: readonly string[]): Promise<string> {
  let hash = FNV_OFFSET_BASIS;
  for (const file of files) {
    const size = (await statIfExists(join(dm2, file)))?.size ?? 0;
    const text = `${file.toLowerCase()}:${size};`;
    for (let i = 0; i < text.length; i++) hash = fnvMixWord(hash, text.charCodeAt(i));
  }
  return fnvHex(hash);
}

function skipMusic(reason: string): MusicStageResult {
  reportMissing('music', 'soundtrack', reason);
  return { rendered: 0, failed: 0, skipped: reason };
}

/**
 * Render every `*.sgt` under the mod's `DataX/DM2` into `<outDir>/music/<stem>.ogg` plus the track
 * manifest. The directory is rebuilt from scratch, so no track of an earlier run survives. A segment
 * that fails leaves the others alone.
 */
export async function renderMusicStage(roots: SourceRoots, outDir: string): Promise<MusicStageResult> {
  const dm2 = await findPathCaseInsensitive(roots.data, ['DataX', 'DM2']);
  if (dm2 === undefined) return skipMusic('no DataX/DM2 under the mod root');
  const entries = await readdir(dm2, { withFileTypes: true });
  const filesOf = (extension: string): string[] =>
    entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(extension))
      .map((entry) => entry.name)
      .sort();
  const segments = filesOf('.sgt');
  if (segments.length === 0) return skipMusic('no segments in DataX/DM2');
  const collections = filesOf('.dls');

  const musicDir = join(outDir, MUSIC_DIR);
  await rm(musicDir, { recursive: true, force: true });
  const rendered = await inOrder(segments, async (segment) => {
    const stem = segment.replace(/\.sgt$/i, '').toLowerCase();
    const file = `${stem}.ogg`;
    try {
      const bytes = await readFile(join(dm2, segment));
      const named = collectionsOf(bytes);
      const banks = await Promise.all(
        collections
          .filter((collection) => named.has(collection.toLowerCase()))
          .map(async (collection) => ({ file: collection, bytes: await readFile(join(dm2, collection)) })),
      );
      const { ogg, ...track } = await runTask(musicTrack, { segment: bytes, banks });
      await writeFileWithParents(join(musicDir, file), ogg);
      const segmentSha256 = createHash('sha256').update(bytes).digest('hex');
      return [stem, { file, ...track, segmentSha256 }] satisfies [string, MusicManifestTrack];
    } catch (err) {
      reportMissing('music', segment, errorMessage(err));
      return undefined;
    }
  });
  const tracks = rendered.filter((track) => track !== undefined).sort(([a], [b]) => a.localeCompare(b));
  await writeJsonFile(outDir, `${MUSIC_DIR}/${MUSIC_MANIFEST_NAME}`, {
    version: MUSIC_MANIFEST_VERSION,
    renderVersion: RENDER_VERSION,
    sources: await sourcesFingerprint(dm2, [...segments, ...collections]),
    tracks: Object.fromEntries(tracks),
  });
  return { rendered: tracks.length, failed: segments.length - tracks.length };
}

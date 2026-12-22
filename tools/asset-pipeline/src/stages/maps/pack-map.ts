import { createHash } from 'node:crypto';
import { inspectWav } from '@open-northland/formats/audio/wav';
import { type MapConversionView, RECORDING_PROFILES } from '@open-northland/map-format';
import {
  type ConversionTables,
  type ConvertedMap,
  type ConvertOptions,
  conversionTables,
  convertMapFolder,
  MAP_DAT_FILE,
  MapImportError,
  type MapImportFailure,
  type MapOverlaySource,
  type MapProvenanceKind,
  type MapTree,
  NO_IMPORT_LIMITS,
} from '@open-northland/map-import';
import { recordingRefusal } from '@open-northland/map-import/recording';
import { type CorrectionMarks, decodedCorrections, type SourceCorrection } from '../../corrections.js';
import { monoRecording, pipelineOpus } from '../../opus.js';
import { reportNote } from '../../report.js';
import type { SourceRoots } from '../../roots.js';
import { correctMapStrings, mapStringCorrector, type StringCorrection } from '../../string-corrections.js';
import { inOrder, runTask, type Task } from '../../work/task.js';
import { mapOverlaySource } from './overlays.js';
import { type MinimapTable, minimapSynthesizer } from './synth-minimap.js';

/** What the content gives every map of a run. */
export interface MapContent {
  readonly view: MapConversionView;
  /** Without one no map gets a minimap. */
  readonly minimap?: MinimapTable;
}

/** One map folder of the pack to convert. */
export interface PackMap {
  /** The folder's files, under their paths in the pack's whole tree. */
  readonly tree: MapTree;
  /** The folder's lower-cased path in `tree`. */
  readonly key: string;
  /** The id the map is published under instead of its folder's slug. */
  readonly id?: string;
  readonly provenance: MapProvenanceKind;
  /** Whether a source-language overlay may apply to it. */
  readonly sourceLanguageOverlays: boolean;
}

/** All one map's conversion reads, as plain data a thread can take. */
interface PackMapConversion extends Pick<PackMap, 'tree' | 'key' | 'id' | 'provenance'> {
  /** A {@link MapContent} as JSON, by which a thread knows the one it built its tables of. */
  readonly content: string;
  /** The corrections of the folder's `map.cif` and `map.dat`. */
  readonly corrections: readonly SourceCorrection[];
  /** The shipped bytes of the folder's corrected text files, by lower-cased tree path. */
  readonly shipped: ReadonlyMap<string, Uint8Array>;
  /** The briefing clips already converted, by lower-cased tree path; `tree` goes without their wavs. */
  readonly recordings: ReadonlyMap<string, Uint8Array>;
  readonly stringCorrections: readonly StringCorrection[];
  readonly overlays?: {
    readonly filed: ReturnType<MapOverlaySource['mapOverlays']>;
    readonly allowSourceLanguages: boolean;
  };
}

/** A map that does not convert, as `MapImportError` data: an error's class does not cross threads. */
interface RefusedMap {
  readonly kind: MapImportFailure;
  readonly message: string;
}

interface PackMapResult {
  readonly map: ConvertedMap | RefusedMap;
  readonly corrected: CorrectionMarks;
  readonly stringsCorrected: CorrectionMarks;
}

/**
 * Converts maps of the pack side by side through the corrections and the overlays: `read` gives an
 * item's map, and `take` makes the item's result of the converted map or of why it does not convert.
 * Both may throw, which fails the run as any other failure does.
 */
export async function convertPackMaps<Item, Result>(
  roots: SourceRoots,
  content: MapContent,
  items: readonly Item[],
  read: (item: Item) => Promise<PackMap>,
  take: (item: Item, map: ConvertedMap | MapImportError) => Result,
): Promise<Result[]> {
  const contentJson = JSON.stringify(content);
  const results = await inOrder(items, async (item) => {
    const conversion = await conversionOf(roots, contentJson, await read(item));
    const { map, ...marks } = await runTask(packMapConversion, conversion);
    const taken = take(item, 'message' in map ? new MapImportError(map.kind, map.message) : map);
    return { taken, ...marks };
  });
  // Marked in item order, since maps that share an id share its string corrections.
  return results.map(({ taken, corrected, stringsCorrected }) => {
    for (const [id, mark] of corrected) roots.corrections?.marks.set(id, mark);
    for (const [entry, mark] of stringsCorrected) roots.mapStringCorrections?.marks.set(entry, mark);
    return taken;
  });
}

async function conversionOf(roots: SourceRoots, content: string, map: PackMap): Promise<PackMapConversion> {
  const { key, id, provenance } = map;
  const prefix = key === '' ? '' : `${key}/`;
  const recordings = await recordingsOf(map.tree.files);
  const files = new Map([...map.tree.files].filter(([path]) => !recordings.has(path)));
  const shipped = [...files.keys()].flatMap((path) => {
    const bytes = roots.corrections?.shipped(path);
    return bytes === undefined ? [] : [[path, bytes] as const];
  });
  const overlays = mapOverlaySource(roots, map.sourceLanguageOverlays);
  const dat = files.get(prefix + MAP_DAT_FILE);
  return {
    tree: { files, names: map.tree.names },
    key,
    provenance,
    content,
    ...(id === undefined ? {} : { id }),
    corrections: roots.corrections?.list.filter(({ file }) => file.toLowerCase().startsWith(prefix)) ?? [],
    shipped: new Map(shipped),
    recordings,
    stringCorrections: roots.mapStringCorrections?.list ?? [],
    ...(overlays === undefined || dat === undefined
      ? {}
      : {
          overlays: {
            filed: overlays.mapOverlays(createHash('sha256').update(dat).digest('hex')),
            allowSourceLanguages: overlays.allowSourceLanguages,
          },
        }),
  };
}

/** The recordings of the briefing clips among a map tree's `files`, the only wavs it holds, by path: one
 *  task each, since one map can hold most of a pack's. A clip that gives none is left to the map's
 *  conversion, which says why. */
async function recordingsOf(files: ReadonlyMap<string, Uint8Array>): Promise<Map<string, Uint8Array>> {
  const recordings = new Map<string, Uint8Array>();
  const { bitrate } = RECORDING_PROFILES.voice;
  await Promise.all(
    [...files].map(async ([path, wav]) => {
      if (!path.endsWith('.wav')) return;
      try {
        if (recordingRefusal(inspectWav(wav)) !== null) return;
        recordings.set(path, await runTask(monoRecording, { wav, bitrate }));
      } catch {
        // The conversion meets the same failure and reports it.
      }
    }),
  );
  return recordings;
}

type ContentOptions = { readonly tables: ConversionTables } & Pick<ConvertOptions, 'minimap'>;

/** The tables this thread built last; a run's maps share their content. */
let built: { readonly content: string; readonly options: ContentOptions } | undefined;

function contentOptions(content: string): ContentOptions {
  if (built?.content !== content) {
    const { view, minimap } = JSON.parse(content) as MapContent;
    const options: ContentOptions = {
      tables: conversionTables(view),
      ...(minimap === undefined ? {} : { minimap: minimapSynthesizer(minimap) }),
    };
    built = { content, options };
  }
  return built.options;
}

async function convertPackMap(input: PackMapConversion): Promise<PackMapResult> {
  const { tree, key, id, provenance, overlays, shipped, recordings } = input;
  const corrected: CorrectionMarks = new Map();
  const stringsCorrected: CorrectionMarks = new Map();
  const correct = mapStringCorrector(input.stringCorrections, stringsCorrected);
  const result = (map: PackMapResult['map']): PackMapResult => ({ map, corrected, stringsCorrected });
  try {
    return result(
      await convertMapFolder(tree, key, {
        ...(id === undefined ? {} : { id }),
        provenance,
        limits: NO_IMPORT_LIMITS,
        ...contentOptions(input.content),
        ...decodedCorrections(input.corrections, corrected),
        shippedFile: (file) => shipped.get(file.toLowerCase()),
        correctStrings: (mapId, tables) => correctMapStrings({ correct }, mapId, tables),
        ...(overlays === undefined
          ? {}
          : {
              overlays: {
                mapOverlays: () => overlays.filed,
                allowSourceLanguages: overlays.allowSourceLanguages,
              },
            }),
        opus: pipelineOpus,
        recording: (file) => recordings.get(file.toLowerCase()),
        onWarning: reportNote,
      }),
    );
  } catch (err) {
    if (!(err instanceof MapImportError)) throw err;
    return result({ kind: err.kind, message: err.message });
  }
}

export const packMapConversion: Task<PackMapConversion, PackMapResult> = {
  module: import.meta.url,
  name: 'packMapConversion',
  run: convertPackMap,
};

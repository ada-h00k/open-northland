import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { MAP_ADDITIONS_FILE, type MapsIndexEntry } from '@open-northland/data';
import {
  type ConvertedMap,
  findMapFolders,
  isMapTreePath,
  MAP_DAT_FILE,
  MAP_FILE_SUFFIXES,
  MapImportError,
  type MapOverlayOutcome,
  type MapTree,
  mapAdditionsGame,
  mapFiles,
  NO_IMPORT_LIMITS,
  type ScriptLiftReport,
  type ServedMapParts,
  treeFromFolder,
} from '@open-northland/map-import';
import { writeFileWithParents } from '../../files.js';
import { reportMissing } from '../../report.js';
import { collectSourceFiles, readSourceFile, type SourceFile, type SourceRoots } from '../../roots.js';
import { MAPS_DIR } from '../content-tree.js';
import { convertPackMaps, type MapContent } from './pack-map.js';
import { mapProvenanceKind, takesSourceLanguageOverlays } from './provenance.js';

/** One emitted map, summarized for the run log, the listings and the verb check. */
export interface MapDatConversion {
  /** The map's slug id, the same key as its `map.cif` `MapInfo`. */
  readonly id: string;
  /** The map's `maps-index.json` row. */
  readonly index: MapsIndexEntry;
  readonly width: number;
  readonly height: number;
  /** The terrain document's path relative to `outDir`. */
  readonly output: string;
  /** What the lift of the map's script kept raw, kept as lines, left out and changed. */
  readonly scriptReport: ScriptLiftReport;
  /** Whether the map's briefing holds a page. */
  readonly briefing: boolean;
  /** Whether the map's texts document holds a text. */
  readonly strings: boolean;
  /** The `[StaticObjects]` verbs the decoder skipped because it does not know them, sorted. */
  readonly unknownStaticVerbs: readonly string[];
  /** The raw `map.dat`'s SHA-256, the name its translation overlays are filed under. */
  readonly datDigest: string;
  /** What became of each language's translation overlays filed under `datDigest`. */
  readonly overlays: readonly MapOverlayOutcome[];
}

/**
 * Fails the run when any converted map carries a `[StaticObjects]` verb the decoder does not know, so a
 * verb the corpus gains is decoded or named as one the original skips rather than dropped silently.
 */
export function assertStaticVerbsKnown(maps: readonly MapDatConversion[]): void {
  const unknown = maps.filter((m) => m.unknownStaticVerbs.length > 0);
  if (unknown.length === 0) return;
  const list = unknown.map((m) => `${m.id} (${m.unknownStaticVerbs.join(', ')})`).join('; ');
  throw new Error(`[StaticObjects] verbs the decoder does not know: ${list}`);
}

/** The run-log and listings summary of one converted map. */
export function summarizeConversion(map: ConvertedMap): MapDatConversion {
  return {
    id: map.id,
    index: map.index,
    width: map.terrainDocument.width,
    height: map.terrainDocument.height,
    output: `${MAPS_DIR}/${map.id}${MAP_FILE_SUFFIXES.terrain}`,
    scriptReport: map.scriptReport,
    briefing: map.documents.briefing.pages.length > 0,
    strings: Object.keys(map.documents.texts.texts).length > 0,
    unknownStaticVerbs: map.unknownStaticVerbs,
    datDigest: map.datDigest,
    overlays: map.overlays,
  };
}

/** Every map folder file under the base data root, read through the corrections as the maps stage reads
 *  it; `include` narrows the lower-cased paths read. */
export async function readBaseMapTree(
  roots: SourceRoots,
  include: (path: string) => boolean = () => true,
): Promise<MapTree> {
  return readMapTree(roots, await collectSourceFiles(roots, (path) => isMapTreePath(path) && include(path)));
}

/** `files` of the base data root as a map tree, read through the corrections. */
function readMapTree(roots: SourceRoots, files: readonly SourceFile[]): Promise<MapTree> {
  const pathByRel = new Map(files.map(({ rel, path }) => [rel, path]));
  return treeFromFolder(
    pathByRel.keys(),
    (rel) => readSourceFile(roots, pathByRel.get(rel) ?? join(roots.data, rel)),
    NO_IMPORT_LIMITS,
  );
}

/** The files under each of `folders` (lower-cased paths). */
function filesByFolder(
  files: readonly SourceFile[],
  folders: readonly string[],
): ReadonlyMap<string, readonly SourceFile[]> {
  const byFolder = new Map(folders.map((folder) => [folder, [] as SourceFile[]]));
  for (const file of files) {
    let folder = file.rel.toLowerCase();
    while (folder !== '') {
      folder = folder.slice(0, Math.max(0, folder.lastIndexOf('/')));
      byFolder.get(folder)?.push(file);
    }
  }
  return byFolder;
}

/**
 * Converts every map folder under the mod root, in path-sorted order so a re-run is reproducible.
 * The map files are read through the corrections, their decoded strings through the map-string
 * corrections, then the translation overlays; a source-language overlay applies to a community map
 * only. Two folders with one slug convert to one id, the later one winning. A `map.dat` that fails
 * to decode is logged and skipped; a missing mod root propagates.
 */
export async function convertMapDatTree(roots: SourceRoots, content: MapContent): Promise<ConvertedMap[]> {
  const files = await collectSourceFiles(roots, isMapTreePath);
  const isDat = ({ rel }: SourceFile): boolean => `/${rel.toLowerCase()}`.endsWith(`/${MAP_DAT_FILE}`);
  const folders = findMapFolders(await readMapTree(roots, files.filter(isDat)));
  const folderFiles = filesByFolder(files, folders);
  const maps = await convertPackMaps(roots, content, folders, async (key) => {
    const tree = await readMapTree(roots, folderFiles.get(key) ?? []);
    return {
      tree,
      key,
      // The provenance reads the folder path case-folded, so the lower-cased key classifies it alike.
      provenance: mapProvenanceKind(key),
      sourceLanguageOverlays: takesSourceLanguageOverlays(key, mapAdditionsGame(tree, key)),
    };
  });
  const byId = new Map<string, ConvertedMap>();
  for (const [index, key] of folders.entries()) {
    const map = maps[index];
    if (map === undefined) continue;
    if (map instanceof MapImportError) {
      // A pack map's own additions file is ours to keep valid: a broken one fails the build.
      const additions = `${key}/${MAP_ADDITIONS_FILE}`;
      if (folderFiles.get(key)?.some(({ rel }) => rel.toLowerCase() === additions)) throw map;
      reportMissing('maps', key, map.message);
      continue;
    }
    // A same-id twin converted earlier keeps its place in the order and gives up its files.
    byId.set(map.id, map);
  }
  return [...byId.values()];
}

/** Writes each map's files into `<outDir>/maps/<id>.*`, its sub-maps' and assets among them, in place
 *  of everything the directory held: this is the only writer under it. */
export async function writeMapTree(outDir: string, maps: readonly ServedMapParts[]): Promise<void> {
  await rm(join(outDir, MAPS_DIR), { recursive: true, force: true });
  for (const map of maps)
    for (const [name, data] of mapFiles(map)) await writeFileWithParents(join(outDir, MAPS_DIR, name), data);
}

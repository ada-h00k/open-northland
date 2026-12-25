import { intSqrt } from '../../../core/fixed.js';
import { HALF_ROW_PX } from '../../../nav/node-circle.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { FILE_PX, pixelLength, pixelX, pixelY } from './strip.js';

/** One man of a march: where he starts and the place he was sent to. */
export interface Marcher<K extends number = number> {
  readonly key: K;
  readonly start: NodeId;
  readonly goal: NodeId;
}

/** Men who walk one behind another, each with his place, and the farthest of their places, where the
 *  file's lane ends. */
export interface MarchFile<K extends number = number> {
  readonly men: readonly Marcher<K>[];
  readonly farthest: NodeId;
}

/** How many guide nodes the heading at either end of a march is read over. Authored. */
const END_HEADING_NODES = 14;

/** A heading in pixels. */
interface Heading {
  readonly x: number;
  readonly y: number;
}

/** A man or a place along and to the right of a heading, by his index. */
interface Placed {
  readonly along: number;
  readonly across: number;
  readonly index: number;
}

/**
 * Sort a march into files. The men, sorted across the heading they leave with, are dealt out from the left,
 * so the left flank stays the left flank however the way winds. When their places are `interchangeable`
 * those are cut into strips along the heading the band arrives with, and within a file the front man takes
 * the farthest place: nobody crosses the band or walks past a man already standing.
 */
export function marchFiles<K extends number>(
  terrain: TerrainGraph,
  guide: readonly NodeId[],
  marchers: readonly Marcher<K>[],
  interchangeable: boolean,
): MarchFile<K>[] {
  const { leaving, arriving } = endHeadings(terrain, guide);
  const men = acrossHeading(
    terrain,
    marchers.map((m) => m.start),
    leaving,
  );
  const places = acrossHeading(
    terrain,
    marchers.map((m) => m.goal),
    arriving,
  );
  const breadth = Math.max(
    breadthOf(men, pixelLength(leaving.x, leaving.y)),
    breadthOf(places, pixelLength(arriving.x, arriving.y)),
  );
  const crowd = 2 * new Set(marchers.map((m) => m.goal)).size < marchers.length;
  const count = fileCount(marchers.length, breadth, crowd);
  const spread = (places.at(-1)?.across ?? 0) - (places[0]?.across ?? 0);
  const inLine = spread < pixelLength(arriving.x, arriving.y) * HALF_ROW_PX;
  const sizes = crowd || inLine ? evenSizes(marchers.length, count) : fileSizes(places, count);
  const ownPlaces: Placed[] = [];
  if (interchangeable && inLine) {
    // Places one behind another are filled from the front, whatever file a man walks in.
    const deepest = [...places].sort(byDepth);
    [...men].sort(byDepth).forEach((man, rank) => {
      ownPlaces[man.index] = deepest[rank] as Placed;
    });
  } else for (const place of places) ownPlaces[place.index] = place;
  const files: MarchFile<K>[] = [];
  let first = 0;
  for (const size of sizes) {
    if (size === 0) continue;
    const inFile = men.slice(first, first + size).sort(byDepth);
    const filled =
      interchangeable && !inLine
        ? places.slice(first, first + size).sort(byDepth)
        : inFile.map(({ index }) => ownPlaces[index] as Placed);
    const goalOf = (place: Placed): NodeId => (marchers[place.index] as Marcher<K>).goal;
    files.push({
      men: inFile.map(({ index }, i) => {
        const { key, start } = marchers[index] as Marcher<K>;
        return { key, start, goal: goalOf(filled[i] as Placed) };
      }),
      farthest: goalOf(filled.reduce((a, b) => (byDepth(a, b) <= 0 ? a : b))),
    });
    first += size;
  }
  return files;
}

/** Whether `guide` arrives heading back the way it left, as round the end of a wall or over a bridge. */
export function turnsBack(terrain: TerrainGraph, guide: readonly NodeId[]): boolean {
  const { leaving, arriving } = endHeadings(terrain, guide);
  return leaving.x * arriving.x + leaving.y * arriving.y < 0;
}

/** The headings `guide` leaves and arrives with. */
function endHeadings(
  terrain: TerrainGraph,
  guide: readonly NodeId[],
): { leaving: Heading; arriving: Heading } {
  const last = guide.length - 1;
  return {
    leaving: headingOf(terrain, nodeOf(guide, 0), nodeOf(guide, Math.min(last, END_HEADING_NODES))),
    arriving: headingOf(terrain, nodeOf(guide, Math.max(0, last - END_HEADING_NODES)), nodeOf(guide, last)),
  };
}

/** The farthest along first. */
function byDepth(a: Placed, b: Placed): number {
  return b.along - a.along || a.index - b.index;
}

/** Each node's place along and to the right of `heading`, sorted from the left. */
function acrossHeading(terrain: TerrainGraph, nodes: readonly NodeId[], heading: Heading): Placed[] {
  return nodes
    .map((node, index) => {
      const hy = terrain.yOf(node);
      const x = pixelX(terrain.xOf(node), hy);
      const y = pixelY(hy);
      return { along: x * heading.x + y * heading.y, across: heading.x * y - heading.y * x, index };
    })
    .sort((a, b) => a.across - b.across || a.index - b.index);
}

function headingOf(terrain: TerrainGraph, from: NodeId, to: NodeId): Heading {
  const fromY = terrain.yOf(from);
  const toY = terrain.yOf(to);
  return {
    x: pixelX(terrain.xOf(to), toY) - pixelX(terrain.xOf(from), fromY),
    y: pixelY(toY) - pixelY(fromY),
  };
}

/** How far `nodes`, sorted across a heading of `length` pixels, spread across it, in pixels. */
function breadthOf(nodes: readonly Placed[], length: number): number {
  return Math.trunc(((nodes.at(-1)?.across ?? 0) - (nodes[0]?.across ?? 0)) / Math.max(1, length));
}

function evenSizes(men: number, count: number): number[] {
  return Array.from(
    { length: count },
    (_, i) => Math.trunc(((i + 1) * men) / count) - Math.trunc((i * men) / count),
  );
}

/** How many men walk in each of `count` files from the left, by how many of the sorted `places` lie in each
 *  strip across the heading. */
function fileSizes(places: readonly Placed[], count: number): number[] {
  const left = places[0]?.across ?? 0;
  const spread = (places.at(-1)?.across ?? 0) - left;
  const sizes = new Array<number>(count).fill(0);
  for (const place of places) {
    const at = Math.min(count - 1, Math.trunc(((place.across - left) * count) / (spread + 1)));
    sizes[at] = (sizes[at] ?? 0) + 1;
  }
  joinThinFlanks(sizes, places.length);
  return sizes;
}

/** Take a flank of a man or two, the odd ones left over from a full square, into the file beside it: alone
 *  they would walk a lane of their own at the edge of the band. */
function joinThinFlanks(sizes: number[], men: number): void {
  const thin = (size: number | undefined): boolean =>
    size !== undefined && sizes.length > 1 && 2 * size * sizes.length < men;
  while (thin(sizes[0])) {
    const flank = sizes.shift() ?? 0;
    sizes[0] = (sizes[0] ?? 0) + flank;
  }
  while (thin(sizes.at(-1))) {
    const flank = sizes.pop() ?? 0;
    sizes[sizes.length - 1] = (sizes.at(-1) ?? 0) + flank;
  }
}

/** How many files a band of `men` marches in, `breadth` pixels being the broader of how it stands and how its
 *  places lie: as many as fit in it, but no more than keep the band deep and no fewer than keep it from
 *  filing off in a line. A `crowd`, sent to a few places it cannot stand on together, says nothing of its
 *  order by them and goes in a body. Authored. */
function fileCount(men: number, breadth: number, crowd: boolean): number {
  // The files of a band as many men deep as broad: a crowd walks at least two thirds of them abreast, any
  // other band at least a third and at most two more.
  const square = intSqrt(men - 1) + 1;
  const least = crowd ? Math.trunc((square * 2) / 3) : Math.max(2, Math.trunc(square / 3));
  const beside = Math.trunc((breadth + FILE_PX / 2) / FILE_PX) + 1;
  return Math.max(1, Math.min(men, Math.max(least, Math.min(square + 2, beside))));
}

function nodeOf(guide: readonly NodeId[], index: number): NodeId {
  const node = guide[index];
  if (node === undefined) throw new Error('a march needs a guide');
  return node;
}

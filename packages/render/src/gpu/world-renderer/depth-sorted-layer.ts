import {
  type Batch,
  Container,
  type ContainerChild,
  type InstructionSet,
  type Renderer,
  type RenderLayer,
} from 'pixi.js';
import type { Viewport } from '../../data/projection/index.js';
import { paintsUnderSortedPass, rowOfDepth } from '../../data/scene/index.js';
import { drawRenderGroup, drawsRenderGroup } from '../pixi-app/inherited-group-uniforms.js';
import type { StillBandCollector } from '../still-mesh/still-mesh.js';
import { tellsQuadReach } from '../world-batch/quad-reach.js';

/** Painter-depth span one band holds, in world px of feet row (a row is 38): narrower bands rebuild
 *  fewer entries per change but each adds a render-group pass and a draw call. Chosen by measuring the
 *  instruction rebuild at the dense and the widest zoom of a match. */
export const BAND_DEPTH = 32;

/** {@link BAND_DEPTH}s a row-sorted band spans at most zooms, and below {@link WIDE_BANDS_BELOW}. */
const NARROW_BAND_WIDTH = 1;
const WIDE_BAND_WIDTH = 4;
/** Camera scale below which a row-sorted band widens: past the farthest zoom a match allows, so only the
 *  editor and the debug zoom draw wide bands. On a 650x650 map at the editor's farthest zoom, 210 narrow
 *  bands drew in 389 calls, 72 wide ones in 251. */
const WIDE_BANDS_BELOW = 0.35;
/** How far past {@link WIDE_BANDS_BELOW} the scale must rise before narrow bands return, so a view
 *  resting on it does not refile every entry each frame. */
const BAND_WIDTH_HYSTERESIS = 0.03;

/** The index of the band that holds what no depth has filed yet, below every other. */
const UNFILED = Number.NEGATIVE_INFINITY;

/** The width a row-sorted band takes at camera `scale`, given the width it had. */
function bandWidthAt(scale: number, previous: number): number {
  const below = previous === WIDE_BAND_WIDTH ? WIDE_BANDS_BELOW + BAND_WIDTH_HYSTERESIS : WIDE_BANDS_BELOW;
  return scale < below ? WIDE_BAND_WIDTH : NARROW_BAND_WIDTH;
}

/** {@link BAND_DEPTH}s a band of a pass under the row-sorted one holds. Nothing walks there, so such a
 *  band rebuilds only as an entry appears or leaves, and a wide one stands for the render groups and
 *  draws of the narrow bands it replaces. */
const STILL_PASS_BAND_WIDTH = 16;

/** The painter-depth span of the band `depth` files into while a row-sorted band spans `width`
 *  {@link BAND_DEPTH}s. */
function bandSpanAt(depth: number, width: number): number {
  return (paintsUnderSortedPass(depth) ? Math.max(STILL_PASS_BAND_WIDTH, width) : width) * BAND_DEPTH;
}

/** A band's place in painter order, its first depth in {@link BAND_DEPTH}s; a NaN depth files last. */
function bandIndexOf(depth: number, width: number): number {
  const span = bandSpanAt(depth, width);
  const index = Math.floor(depth / span) * (span / BAND_DEPTH);
  return Number.isNaN(index) ? Number.POSITIVE_INFINITY : index;
}

const ordinaryDepthChanged = Container.prototype.depthOfChildModified;

/** A child's depth write queues its band for sorting instead of Pixi's whole-group invalidation, and
 *  the child for the band its new depth files into. */
const bandDepthChanged: Container['depthOfChildModified'] = function (this: Container) {
  const band = this.parent;
  if (band instanceof DepthBand) band.layer.depthChanged(this, band);
  else ordinaryDepthChanged.call(this);
};

/** When a child last arrived in its layer, added or {@link DepthSortedLayer.rearrive}d, by the layer's
 *  arrival count. */
const ARRIVAL: unique symbol = Symbol('arrival');
type ArrivalHost = Container & { [ARRIVAL]?: number };

/** The tie keys of children that arrived before the running sort, below every arrival: one risen from a
 *  lower band goes ahead of the settled ones and one fallen from a higher band behind them, as in Pixi's
 *  one sorted list. The merge's stability keeps each kind's own order. */
const RISEN = -3;
const SETTLED = -2;
const FALLEN = -1;

/** Scratch the merge sort reuses across bands and frames. */
class SortScratch {
  entries: (Container | undefined)[] = [];
  depths = new Float64Array(0);
  merged = new Float64Array(0);
  ties = new Float64Array(0);
  mergedTies = new Float64Array(0);

  reserve(n: number): void {
    if (n <= this.depths.length) return;
    const capacity = Math.max(n, this.depths.length * 2);
    this.depths = new Float64Array(capacity);
    this.merged = new Float64Array(capacity);
    this.ties = new Float64Array(capacity);
    this.mergedTies = new Float64Array(capacity);
  }

  clear(n: number): void {
    this.entries.length = n;
    for (let i = 0; i < n; i++) this.entries[i] = undefined;
  }
}

/**
 * One painter-depth range of a {@link DepthSortedLayer}, its own Pixi render group: a structural change
 * inside it (a child added, removed, hidden, or reordered) rebuilds only this band's instructions.
 */
class DepthBand extends Container {
  index = 0;
  /** Children from here on moved in from other bands during the running sort. */
  movedFrom = Number.POSITIVE_INFINITY;
  /** Of the children moved in, those before here rose from a lower band. */
  risenTo = 0;

  constructor(
    readonly layer: DepthSortedLayer,
    index = 0,
  ) {
    super();
    this.index = index;
    // Pixi empties a render group's lists of changed children as it draws the group, so in one that never
    // draws they would hold every child ever added.
    this.isRenderGroup = index !== UNFILED;
    this.on('childAdded', (child) => {
      // Custom notifications keep their side effects and ordinary Pixi invalidation.
      if (child.depthOfChildModified === ordinaryDepthChanged) child.depthOfChildModified = bandDepthChanged;
    });
    this.on('childRemoved', (child) => {
      if (child.depthOfChildModified === bandDepthChanged) child.depthOfChildModified = ordinaryDepthChanged;
      // An emptied band retires at the next sort.
      if (this.children.length === 0) this.layer.queueSort(this);
    });
  }

  /** The layer's still mesh, when set, collects this band: its runs of pooled entries draw from the mesh. */
  override collectRenderablesSimple(
    instructionSet: InstructionSet,
    renderer: Renderer,
    layer: RenderLayer,
  ): void {
    if (this.layer.stills?.collectBand(this, instructionSet, renderer, layer) !== true)
      super.collectRenderablesSimple(instructionSet, renderer, layer);
  }

  /** The order of the child at `index` among children of its exact depth in a sort that began at arrival
   *  `sortFrom`: this sort's arrivals follow the others in arrival order, as Pixi's stable sort orders
   *  children appended since its last sort. */
  private tieAt(index: number, sortFrom: number): number {
    const arrival = (this.children[index] as ArrivalHost | undefined)?.[ARRIVAL] ?? SETTLED;
    if (arrival >= sortFrom) return arrival;
    if (index < this.movedFrom) return SETTLED;
    return index < this.risenTo ? RISEN : FALLEN;
  }

  /** Take out the children of `leavers`, all at once, and append them to `migrants` in their order here. */
  lift(leavers: ReadonlySet<Container>, migrants: Migrant[]): void {
    const children = this.children;
    const count = children.length;
    const first = migrants.length;
    let stay = 0;
    for (let i = 0; i < count; i++) {
      const child = children[i];
      if (child === undefined) continue;
      if (leavers.has(child)) migrants.push({ child, from: this });
      else children[stay++] = child;
    }
    for (let i = first; i < migrants.length; i++) {
      const child = migrants[i]?.child;
      if (child !== undefined) children[stay + i - first] = child as ContainerChild;
    }
    this.removeChildren(stay);
  }

  /** Append a child moved in from another band; those from lower bands come first. */
  receive({ child, from }: Migrant): void {
    this.movedFrom = Math.min(this.movedFrom, this.children.length);
    this.addChild(child);
    if (from.index < this.index) this.risenTo = this.children.length;
    this.layer.queueSort(this);
  }

  /** Stable merge sort by depth, then by {@link tieAt}; invalidates this band's instructions only when its
   *  painter order changed. */
  sortByDepth(scratch: SortScratch, sortFrom: number): void {
    const children = this.children;
    const n = children.length;
    scratch.reserve(n);
    const depths = scratch.depths;
    const ties = scratch.ties;
    for (let i = 0; i < n; i++) depths[i] = children[i]?.zIndex ?? 0;
    // Most sorts find the band in order: only neighbours of one exact depth need their arrivals read.
    let ordered = true;
    for (let i = 1; i < n && ordered; i++) {
      const da = depths[i - 1] ?? 0;
      const db = depths[i] ?? 0;
      ordered = da < db || (da === db && this.tieAt(i - 1, sortFrom) <= this.tieAt(i, sortFrom));
    }
    if (ordered) return;
    for (let i = 0; i < n; i++) ties[i] = this.tieAt(i, sortFrom);
    const before = (a: number, b: number): boolean => {
      const da = depths[a] ?? 0;
      const db = depths[b] ?? 0;
      return da < db || (da === db && (ties[a] ?? 0) <= (ties[b] ?? 0));
    };
    // The children up to the first one out of order are sorted, most of a band whose new arrivals were
    // appended: sort the rest, then merge the two runs.
    let sorted = 1;
    while (sorted < n && before(sorted - 1, sorted)) sorted++;
    for (let width = 1; width < n - sorted; width *= 2) {
      for (let start = sorted; start < n; start += width * 2)
        this.mergeRuns(scratch, before, start, Math.min(n, start + width), Math.min(n, start + width * 2));
    }
    this.mergeRuns(scratch, before, 0, sorted, n);
    scratch.clear(n);
    this.renderGroup.structureDidChange = true;
  }

  /** Stable merge of the sorted runs `[start, mid)` and `[mid, end)`: of equal keys the first run's go
   *  first, as Pixi's stable sort keeps the settled children of one depth in order. */
  private mergeRuns(
    scratch: SortScratch,
    before: (a: number, b: number) => boolean,
    start: number,
    mid: number,
    end: number,
  ): void {
    if (mid >= end) return;
    const children = this.children;
    const { depths, ties, entries, merged, mergedTies } = scratch;
    let left = start;
    let right = mid;
    for (let i = start; i < end; i++) {
      const takeLeft = left < mid && (right >= end || before(left, right));
      const from = takeLeft ? left++ : right++;
      entries[i] = children[from];
      merged[i] = depths[from] ?? 0;
      mergedTies[i] = ties[from] ?? 0;
    }
    for (let i = start; i < end; i++) {
      const child = entries[i];
      if (child !== undefined) children[i] = child;
      depths[i] = merged[i] ?? 0;
      ties[i] = mergedTies[i] ?? 0;
    }
  }
}

/** The render pipe of Pixi's batch draws, the still mesh's among them. */
const BATCH_PIPE = 'batch';

/**
 * Whether `band` may draw into `view` grown by `pad` world px, by the quads its batches last packed.
 * A band due a rebuild, and one drawing anything but batches of quads, answers true.
 *
 * Undocumented Pixi behaviour, verified on pixi.js 8.22, re-verify on a bump: a render group's
 * instructions hold every draw it issues, and a batch names the batcher whose buffers it draws from.
 */
function drawsInto(band: DepthBand, view: Viewport, pad: number): boolean {
  const group = band.renderGroup;
  if (group.structureDidChange) return true;
  const { instructions, instructionSize } = group.instructionSet;
  // A band draws through two batchers at most, Pixi's and the still mesh's, each asked once.
  let asked: unknown;
  let askedBefore: unknown;
  for (let i = 0; i < instructionSize; i++) {
    const instruction = instructions[i];
    if (instruction?.renderPipeId !== BATCH_PIPE) return true;
    const batcher: unknown = (instruction as Batch).batcher;
    if (batcher === asked || batcher === askedBefore) continue;
    if (!tellsQuadReach(batcher) || batcher.quadsReach(view, pad) !== false) return true;
    askedBefore = asked;
    asked = batcher;
  }
  return false;
}

/** The container `child` draws in: the layer of a depth band, else its parent. */
export function drawLayerOf(child: Container): Container | null {
  const parent = child.parent;
  return parent instanceof DepthBand ? parent.layer : parent;
}

/** A child leaving its band for the one its new depth files into. */
interface Migrant {
  readonly child: Container;
  readonly from: DepthBand;
}

/**
 * The world's one depth-sorted layer. Children keep Pixi's stable painter order (ascending `zIndex`,
 * ties in arrival order) but live in contiguous depth bands, each its own render group, so a walker
 * crossing a row or a sprite toggling visibility rebuilds one band's instruction set, not the layer's.
 * `addChild` and `removeChild` take the entries themselves; `children` holds the bands.
 *
 * Undocumented Pixi behaviour, verified on pixi.js 8.21, re-verify on a bump: a zIndex write calls the
 * child's own `depthOfChildModified`, and a render group runs `onRender` hooks before it tests
 * `structureDidChange`.
 */
export class DepthSortedLayer extends Container {
  private readonly bands = new Map<number, DepthBand>();
  private readonly spareBands: DepthBand[] = [];
  private readonly unsorted = new Set<DepthBand>();
  /** Children whose depth left their band's range since the last sort; one may have come back or left the
   *  layer since. */
  private readonly leavers = new Set<Container>();
  /** Arrivals so far; children that arrived since {@link sortFrom} order by it among equal depths. */
  private arrivalCount = 0;
  private sortFrom = 0;
  private readonly scratch = new SortScratch();
  /**
   * Children added at the depth Pixi starts a container with, off the scene until the sort files them. A
   * drawer adds its sprite and then writes its depth, so a band taken at the add would rebuild for a child
   * that leaves it before it ever draws.
   */
  private readonly unfiled = new DepthBand(this, UNFILED);
  /** {@link BAND_DEPTH}s a row-sorted band spans. */
  private bandWidth = NARROW_BAND_WIDTH;
  /** Draws the pooled entries of each band from a retained mesh; absent, Pixi batches every entry. */
  stills: StillBandCollector | null = null;

  constructor() {
    super();
    // Every render sorts first, so a portrait or map-view pass draws the current painter order too.
    this.onRender = () => {
      this.sortChildren();
      this.stills?.beforeRender();
    };
  }

  override addChild<U extends ContainerChild[]>(...children: U): U[0] {
    for (const child of children) {
      if (child.parent instanceof DepthBand && child.parent.layer === this) child.parent.removeChild(child);
      const depthless = child.zIndex === 0;
      const band = depthless ? this.unfiled : this.bandAt(bandIndexOf(child.zIndex, this.bandWidth));
      band.addChild(child);
      (child as ArrivalHost)[ARRIVAL] = this.arrivalCount++;
      if (depthless) this.leavers.add(child);
      this.queueSort(band);
    }
    // Pixi's contract: the first argument. Indexing a generic array cannot prove it exists.
    return children[0] as U[0];
  }

  /**
   * Paint `child`, a child of this layer, as if removed and added again: after every child of its exact
   * depth that arrived before, without the band rebuild a removal and an add cost.
   */
  rearrive(child: Container): void {
    const band = child.parent;
    if (!(band instanceof DepthBand) || band.layer !== this) return;
    (child as ArrivalHost)[ARRIVAL] = this.arrivalCount++;
    this.queueSort(band);
  }

  override removeChild<U extends ContainerChild[]>(...children: U): U[0] {
    for (const child of children) {
      const band = child.parent;
      if (band instanceof DepthBand && band.layer === this) band.removeChild(child);
    }
    return children[0] as U[0];
  }

  /**
   * Leave out of the renders every shown band whose feet rows all lie outside `[minRow, maxRow]`, and
   * with `view` every one whose packed quads all miss it by more than `pad` world px. Each goes to
   * `hidden` for `showBands`. A band left out keeps its place in this layer's instructions and its own
   * (see `drawRenderGroup`). A band no pass files (a key pinned above every row) passes the rows.
   */
  hideBandsOutside(minRow: number, maxRow: number, hidden: Container[], view?: Viewport, pad = 0): void {
    for (const band of this.children) {
      if (!(band instanceof DepthBand) || !band.visible) continue;
      const first = band.index * BAND_DEPTH;
      const top = rowOfDepth(first);
      const inRows = top === null || (top + bandSpanAt(first, this.bandWidth) >= minRow && top <= maxRow);
      if (inRows && (view === undefined || drawsInto(band, view, pad))) continue;
      hidden.push(band);
      drawRenderGroup(band.renderGroup, false);
    }
  }

  /** Draw the bands `hideBandsOutside` left out again and empty the list. */
  showBands(hidden: Container[]): void {
    for (const band of hidden) drawRenderGroup(band.renderGroup, true);
    hidden.length = 0;
  }

  /** Whether the renders draw `band`: shown, and not left out by `hideBandsOutside`. */
  drawsBand(band: Container): boolean {
    return band.visible && drawsRenderGroup(band.renderGroup);
  }

  /** Every entry in painter order; allocates, for tests and tools rather than per-frame work. */
  entries(): Container[] {
    this.sortChildren();
    return this.children.flatMap((band) => band.children);
  }

  /**
   * Let a row-sorted band span `width` {@link BAND_DEPTH}s from now on, refiling every entry in its
   * painter order. A wider band draws in fewer calls and render groups and rebuilds more entries per
   * change in it.
   */
  setBandWidth(width: number): void {
    if (width === this.bandWidth) return;
    this.sortChildren();
    this.bandWidth = width;
    const entries = this.entries();
    for (const band of this.children.slice()) {
      if (!(band instanceof DepthBand)) continue;
      band.removeChildren();
      this.retire(band);
    }
    // In painter order, each band takes its entries sorted, and entries of one depth keep their order.
    for (const child of entries) this.bandAt(bandIndexOf(child.zIndex, width)).addChild(child);
  }

  /** Widen or narrow the bands for camera `scale` (see {@link bandWidthAt}). */
  fitBandsTo(scale: number): void {
    this.setBandWidth(bandWidthAt(scale, this.bandWidth));
  }

  queueSort(band: DepthBand): void {
    this.unsorted.add(band);
    this.sortDirty = true;
  }

  /** `child` of `band` took a new depth: the band sorts, and the child moves if another band files it. */
  depthChanged(child: Container, band: DepthBand): void {
    this.queueSort(band);
    if (bandIndexOf(child.zIndex, this.bandWidth) !== band.index) this.leavers.add(child);
  }

  override sortChildren = (): void => {
    if (!this.sortDirty) return;
    for (const migrant of this.takeMigrants())
      this.bandAt(bandIndexOf(migrant.child.zIndex, this.bandWidth)).receive(migrant);
    for (const band of this.unsorted) {
      if (band.parent !== this) continue;
      if (band.children.length === 0) {
        this.retire(band);
        continue;
      }
      band.sortByDepth(this.scratch, this.sortFrom);
      band.movedFrom = Number.POSITIVE_INFINITY;
      band.risenTo = 0;
    }
    this.unsorted.clear();
    this.sortDirty = false;
    this.sortFrom = this.arrivalCount;
  };

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    for (const band of this.spareBands) band.destroy();
    this.spareBands.length = 0;
    this.unfiled.destroy(options);
    this.stills?.destroy();
    this.stills = null;
    super.destroy(options);
  }

  /**
   * Lift out every child whose depth now files into another band, ascending by source band and by place
   * in it. Only a depth write moves a child out of its band's range, so the writes name the candidates;
   * a child with a depth notification of its own is not among them. A whole view may move at once, so
   * each source band is walked once, not once per child.
   */
  private takeMigrants(): Migrant[] {
    const migrants: Migrant[] = [];
    const sources = new Set<DepthBand>();
    for (const child of this.leavers) {
      const band = child.parent;
      if (
        band instanceof DepthBand &&
        band.layer === this &&
        bandIndexOf(child.zIndex, this.bandWidth) !== band.index
      )
        sources.add(band);
      else this.leavers.delete(child);
    }
    for (const band of [...sources].sort((a, b) => a.index - b.index)) band.lift(this.leavers, migrants);
    this.leavers.clear();
    return migrants;
  }

  private bandAt(index: number): DepthBand {
    const existing = this.bands.get(index);
    if (existing !== undefined) return existing;
    const band = this.spareBands.pop() ?? new DepthBand(this);
    band.index = index;
    this.bands.set(index, band);
    let at = this.children.length;
    for (; at > 0; at--) {
      const before = this.children[at - 1];
      if (!(before instanceof DepthBand) || before.index < index) break;
    }
    super.addChildAt(band, at);
    return band;
  }

  private retire(band: DepthBand): void {
    this.bands.delete(band.index);
    super.removeChild(band);
    this.spareBands.push(band);
  }
}

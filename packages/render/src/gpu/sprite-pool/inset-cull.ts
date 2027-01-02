import { cameraViewport, type Viewport } from '../../data/projection/index.js';
import type { DrawItem } from '../../data/scene/index.js';
import type { SpriteSheet } from '../textures/sprite-sheet.js';
import { cullBox, type KindReach, type KindReaches, kindReaches } from './cull-reach.js';
import { SNAP_DISTANCE } from './presentation/motion.js';
import type { PoolFrame } from './sprite-pool.js';

/** World px a portrait inset's view may move between two frames that frame the same subjects: a
 *  subject that moves farther snaps, as a teleport does. */
const INSET_FOLLOW_SLACK = SNAP_DISTANCE;

/** World px around its feet a subject's inset is taken to show until it has framed once: a person's fixed
 *  window, and a house's or a vehicle's drawing with its margin. Approximation; it stands for one frame. */
const UNFRAMED_PERSON_REACH = 64;
const UNFRAMED_HOUSE_REACH = 600;

/** The world box one portrait inset framed, and the subjects it framed. */
interface FramedInset {
  readonly subjects: readonly number[];
  readonly view: Viewport;
  readonly zoom: number;
}

/** One view a pass re-places the paletted quads for, and the cull box of each kind met so far in it. */
export interface FramedView {
  readonly view: Viewport;
  readonly zoom: number;
  readonly boxes: Partial<Record<DrawItem['kind'], Viewport>>;
}

/** Whether `item`'s drawn feet, its anchor raised by its lift, stand inside one of `boxes`. */
function shows(boxes: readonly Viewport[], item: DrawItem, slack: number): boolean {
  const y = item.y - (item.lift ?? 0);
  for (const box of boxes) {
    if (
      item.x >= box.minX - slack &&
      item.x <= box.maxX + slack &&
      y >= box.minY - slack &&
      y <= box.maxY + slack
    )
      return true;
  }
  return false;
}

/** World px a unit drawn larger than its look reaches past its kind's cull box: its art grows about the
 *  feet by `visualScale - 1` of the kind's farthest reach. */
function scaledSlack(reach: KindReach | undefined, item: DrawItem): number {
  const factor = item.visualScale;
  if (factor === undefined || factor <= 1 || reach === undefined) return 0;
  const { up, down, left, right } = reach.art;
  return Math.max(up, down, left, right) * (factor - 1);
}

type SubjectsFrame = Pick<PoolFrame, 'insetRefs' | 'portraitRef' | 'portraitHouse'>;

/** The refs this frame's portrait insets frame. */
function portraitSubjectsOf(frame: SubjectsFrame): number[] {
  const subjects = [...(frame.insetRefs ?? [])];
  if (frame.portraitRef !== undefined) subjects.push(frame.portraitRef);
  if (frame.portraitHouse !== undefined) subjects.push(frame.portraitHouse);
  return subjects;
}

/** Whether `framed` framed each of `subjects` and nothing else. */
function framesSubjects(framed: readonly FramedInset[], subjects: readonly number[]): boolean {
  const seen = new Set<number>();
  for (const inset of framed) for (const ref of inset.subjects) seen.add(ref);
  return seen.size === new Set(subjects).size && subjects.every((ref) => seen.has(ref));
}

/** What the insets of `subjects` may show before they have framed. */
function unframedInsets(
  subjects: readonly number[],
  items: readonly DrawItem[],
): Pick<FramedInset, 'view' | 'zoom'>[] {
  return items
    .filter((item) => subjects.includes(item.ref))
    .map((item) => {
      const reach = item.kind === 'settler' ? UNFRAMED_PERSON_REACH : UNFRAMED_HOUSE_REACH;
      const y = item.y - (item.lift ?? 0);
      return {
        view: { minX: item.x - reach, minY: y - reach, maxX: item.x + reach, maxY: y + reach },
        zoom: 1,
      };
    });
}

/**
 * The pool's cull: per kind with a reach, where an item's drawn feet must stand to show this frame. An item
 * shows on screen or in a portrait inset, which frames the world around its subjects off the main screen too.
 * The insets frame after the pool's reconcile, so their views are the last frame's; until the insets have
 * framed the frame's subjects once, a box around each subject among the items stands for its view.
 */
export class InsetCull {
  /** What each kind can draw around its anchor; a kind absent here is culled by the scene's box alone. */
  private reaches: KindReaches;
  private boxes: Partial<Record<DrawItem['kind'], readonly Viewport[]>> = {};
  /** Whether the last {@link aim} culls by the same boxes as the one before it: the screen's alone, the
   *  camera, screen and cast shear unchanged. */
  stands = false;
  private screenOnly = false;
  private shear = Number.NaN;
  /** Whether the last {@link aim} guessed boxes because no inset had framed its subjects. */
  private unframed = false;
  /** The insets the last frame framed, and those this frame frames so far. */
  private framed: FramedInset[] = [];
  private framing: FramedInset[] = [];

  constructor(sheet: SpriteSheet | undefined) {
    this.reaches = kindReaches(sheet);
  }

  /** Read the reaches again off a grown `sheet`; what the last pass kept by the old ones is tested again. */
  grow(sheet: SpriteSheet | undefined): void {
    this.reaches = kindReaches(sheet);
    this.screenOnly = false;
  }

  /** Call once per frame, before its insets frame. */
  beginFrame(): void {
    [this.framed, this.framing] = [this.framing, this.framed];
    this.framing.length = 0;
  }

  /** Whether the insets have framed the frame's subjects since the last {@link aim} guessed their views. */
  framedSince(frame: SubjectsFrame): boolean {
    return this.unframed && framesSubjects(this.framed, portraitSubjectsOf(frame));
  }

  /** Set the boxes for a full pass over `items`; `viewMoved` when the camera or screen changed. */
  aim(frame: PoolFrame, items: readonly DrawItem[], viewMoved: boolean): void {
    const subjects = portraitSubjectsOf(frame);
    const castShear = frame.shadowStyle?.castShear ?? 0;
    const screenOnly = subjects.length === 0;
    this.stands = screenOnly && this.screenOnly && !viewMoved && castShear === this.shear;
    this.screenOnly = screenOnly;
    this.shear = castShear;
    this.unframed = !screenOnly && !framesSubjects(this.framed, subjects);
    const insets = this.unframed ? unframedInsets(subjects, items) : screenOnly ? [] : this.framed;
    const screen = cameraViewport(frame.camera, frame.screenW, frame.screenH);
    this.boxes = {};
    for (const kind of Object.keys(this.reaches) as (keyof KindReaches)[]) {
      const reach = this.reaches[kind];
      if (reach === undefined) continue;
      const kindBoxes = [cullBox(screen, reach, castShear, frame.camera.scale ?? 1)];
      for (const inset of insets) {
        const box = cullBox(inset.view, reach, castShear, inset.zoom);
        kindBoxes.push({
          minX: box.minX - INSET_FOLLOW_SLACK,
          minY: box.minY - INSET_FOLLOW_SLACK,
          maxX: box.maxX + INSET_FOLLOW_SLACK,
          maxY: box.maxY + INSET_FOLLOW_SLACK,
        });
      }
      this.boxes[kind] = kindBoxes;
    }
  }

  /** Whether `item` draws nothing on screen or in an inset. */
  culls(item: DrawItem): boolean {
    const boxes = this.boxes[item.kind];
    return (
      boxes !== undefined &&
      item.portraitOnly !== true &&
      !shows(boxes, item, scaledSlack(this.reaches[item.kind], item))
    );
  }

  /** Note the view an inset frames around `subjects` this frame. */
  frameInset(subjects: readonly number[], view: Viewport, zoom: number): FramedView {
    this.framing.push({ subjects: [...subjects], view, zoom });
    return { view, zoom, boxes: {} };
  }

  /** Whether `item`, its feet drawn at `(drawX, drawY)`, stands where none of its kind's art reaches into
   *  the `framed` view; false for a kind without a reach. */
  drawsOutside(item: DrawItem, drawX: number, drawY: number, framed: FramedView): boolean {
    const reach = this.reaches[item.kind];
    if (reach === undefined) return false;
    let box = framed.boxes[item.kind];
    if (box === undefined) {
      box = cullBox(framed.view, reach, this.shear, framed.zoom);
      framed.boxes[item.kind] = box;
    }
    const slack = scaledSlack(reach, item);
    return (
      drawX < box.minX - slack ||
      drawX > box.maxX + slack ||
      drawY < box.minY - slack ||
      drawY > box.maxY + slack
    );
  }
}

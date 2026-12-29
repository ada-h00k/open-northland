import type { ContentSet } from '@open-northland/data';
import {
  buildSpriteScene,
  createPresentationTrack,
  type DrawItem,
  type PresentationTrack,
  presentItem,
  type ResolvedLayer,
  type SpriteSheet,
} from '@open-northland/render';
import { entityById, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';

/** How long a loaded settler stands before his figure sets the load down. A guess: past the short waits of a
 *  walk, so a load does not blink. */
const SET_DOWN_TICKS = TICKS_PER_SECOND;

const NO_ITEMS: ReadonlyMap<number, DrawItem> = new Map();

/** The goods that charge a sandstorm: who stirs one up prays, and his figure holds still. */
export function stormGoodsOf(content: Pick<ContentSet, 'buildings'>): ReadonlySet<number> {
  return new Set(content.buildings.flatMap(({ sandstorm }) => sandstorm?.chargeGood ?? []));
}

const NO_GOODS: ReadonlySet<number> = new Set();

/**
 * The map's own presentation of a few chosen settlers and vehicles, for figures drawn outside the map:
 * their draw items, built once per snapshot and subject list, and a presentation track each, so motion,
 * atomics and gait play as they do in the world. A settler indoors or aboard a vehicle plays his idle clips,
 * but one praying for a sandstorm holds still.
 */
export class FigureScene {
  private readonly tracks = new Map<number, PresentationTrack>();
  /** The items built for the last (snapshot, subjects) pair; frames between ticks reuse them. */
  private sceneFor: {
    snapshot: WorldSnapshot;
    subjects: readonly number[];
    refs: string;
    items: ReadonlyMap<number, DrawItem>;
  } | null = null;

  constructor(
    private readonly sheet: SpriteSheet | undefined,
    private readonly playerColourOf?: (player: number) => number,
    private readonly stormGoods: ReadonlySet<number> = NO_GOODS,
  ) {}

  /** The subjects' settler and vehicle items; a subject the scene does not draw is missing. */
  items(snapshot: WorldSnapshot, subjects: readonly number[]): ReadonlyMap<number, DrawItem> {
    if (subjects.length === 0) return NO_ITEMS;
    const held = this.sceneFor;
    if (held?.snapshot === snapshot && held.subjects === subjects) return held.items;
    const refs = [...subjects].sort((a, b) => a - b).join(',');
    if (held?.snapshot === snapshot && held.refs === refs) {
      held.subjects = subjects;
      return held.items;
    }
    const items = new Map<number, DrawItem>();
    if (this.sheet !== undefined) {
      const scene = buildSpriteScene(snapshot, {
        playerColourOf: this.playerColourOf,
        ...(this.sheet.playedJobOf !== undefined ? { playedJobOf: this.sheet.playedJobOf } : {}),
        keepIndoorSettlers: true,
        keepAboardRiders: true,
        onlyRefs: new Set(subjects),
      });
      for (const it of scene) {
        if (it.kind === 'settler') items.set(it.ref, this.atEase(it, this.praysForStorm(snapshot, it.ref)));
        else if (it.kind === 'vehicle') items.set(it.ref, it);
      }
    }
    this.sceneFor = { snapshot, subjects, refs, items };
    return items;
  }

  private praysForStorm(snapshot: WorldSnapshot, settler: number): boolean {
    const atomic = entityById(snapshot, settler)?.components.CurrentAtomic as
      | { effect?: { kind?: unknown; recipeOutput?: unknown } }
      | undefined;
    const made = atomic?.effect?.kind === 'produce' ? atomic.effect.recipeOutput : undefined;
    return typeof made === 'number' && this.stormGoods.has(made);
  }

  /** `item` as a figure shows it: alive where the scene holds a settler indoors or aboard still, unless he
   *  `prays`, and without the load of one at rest, since the art has no standing pose with a load and stops
   *  him mid-stride. */
  private atEase(item: DrawItem, prays: boolean): DrawItem {
    const stillTicks = this.tracks.get(item.ref)?.motion.stillTicks ?? 0;
    const setsDown = item.carrying === true && item.state !== 'acting' && stillTicks >= SET_DOWN_TICKS;
    if (item.frozen !== true && !setsDown) return item;
    return { ...item, frozen: prays && item.frozen === true, carrying: item.carrying === true && !setsDown };
  }

  /** `item`'s layers this frame; `alpha` is the frame's inter-tick fraction, as the map draws with. */
  layers(item: DrawItem, tick: number, alpha: number): readonly ResolvedLayer[] | null {
    if (this.sheet === undefined) return null;
    let track = this.tracks.get(item.ref);
    if (track === undefined) {
      track = createPresentationTrack(item.kind === 'vehicle' ? 'vehicle' : 'settler');
      this.tracks.set(item.ref, track);
    }
    return presentItem(track, item, tick, alpha, this.sheet);
  }

  /** Drop the tracks of the subjects no longer shown, so one shown again starts afresh. */
  keepOnly(shown: ReadonlySet<number>): void {
    for (const entity of this.tracks.keys()) if (!shown.has(entity)) this.tracks.delete(entity);
  }
}

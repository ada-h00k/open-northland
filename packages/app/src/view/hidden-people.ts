import { hexDistanceBetween } from '@open-northland/data';
import {
  collectPositioned,
  type EntitySnapshot,
  entitiesWith,
  entityById,
  nodeHxOfPosition,
  nodeHyOfPosition,
  ONE,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import { hiddenFromSeat, ownerPlayerOf, positionOf } from '@open-northland/world/game/snapshot/index';
import { pickableSeat, type ViewerSeat } from '@open-northland/world/game/viewer-seat';

const NOBODY: ReadonlySet<number> = new Set();

/** The people who hide from `viewer` (`Hiding`): none on the whole map. Answers the same set until somebody
 *  hides, shows himself or the viewer changes. Costs the people who carry a hiding good. */
export function createHiddenPeople(viewer: ViewerSeat): (snapshot: WorldSnapshot) => ReadonlySet<number> {
  let held = NOBODY;
  let read: WorldSnapshot | undefined;
  let viewed = -1;
  return (snapshot) => {
    if (snapshot === read && viewer.version() === viewed) return held;
    read = snapshot;
    viewed = viewer.version();
    const seat = pickableSeat(viewer);
    const hidden = entitiesWith(snapshot, 'Hiding').filter((e) => hiddenFromSeat(e, seat));
    if (hidden.length !== held.size || hidden.some((e) => !held.has(e.id)))
      held = hidden.length === 0 ? NOBODY : new Set(hidden.map((e) => e.id));
    return held;
  };
}

/** A tile holds two map points either way. */
const NODES_PER_TILE = 2;
const GLIMPSE_TILES = systems.HIDDEN_GLIMPSED_WITHIN_NODES / NODES_PER_TILE + 1;

/**
 * Those of the `hidden` people ({@link createHiddenPeople}) whom one of the viewer's own people stands near
 * enough to for the player to notice (`HIDDEN_GLIMPSED_WITHIN_NODES`). Answers the same set until it changes.
 * Costs each hidden man the map round him.
 */
export function createGlimpsedPeople(
  viewer: ViewerSeat,
): (snapshot: WorldSnapshot, hidden: ReadonlySet<number>) => ReadonlySet<number> {
  let held = NOBODY;
  let read: WorldSnapshot | undefined;
  let of: ReadonlySet<number> | undefined;
  let viewed = -1;
  const near: EntitySnapshot[] = [];
  const noticed = (snapshot: WorldSnapshot, id: number, seat: number): boolean => {
    const at = nodeOf(snapshot, entityById(snapshot, id));
    if (at === undefined) return false;
    const box = {
      minX: at.x - GLIMPSE_TILES,
      minY: at.y - GLIMPSE_TILES,
      maxX: at.x + GLIMPSE_TILES,
      maxY: at.y + GLIMPSE_TILES,
    };
    const count = collectPositioned(snapshot, box, near);
    for (let i = 0; i < count; i++) {
      const other = near[i];
      if (other === undefined || !looksOut(other, seat)) continue;
      const from = nodeOf(snapshot, other);
      if (from === undefined) continue;
      if (hexDistanceBetween(from.hx, from.hy, at.hx, at.hy) <= systems.HIDDEN_GLIMPSED_WITHIN_NODES)
        return true;
    }
    return false;
  };
  return (snapshot, hidden) => {
    if (snapshot === read && hidden === of && viewer.version() === viewed) return held;
    read = snapshot;
    of = hidden;
    viewed = viewer.version();
    const seat = pickableSeat(viewer);
    const glimpsed = seat === null ? [] : [...hidden].filter((id) => noticed(snapshot, id, seat));
    if (glimpsed.length !== held.size || glimpsed.some((id) => !held.has(id)))
      held = glimpsed.length === 0 ? NOBODY : new Set(glimpsed);
    return held;
  };
}

/** Whether `e` is a living person of `seat` out in the open. */
function looksOut(e: EntitySnapshot, seat: number): boolean {
  const { Settler, Resting, Health } = e.components;
  if (Settler === undefined || Resting !== undefined || ownerPlayerOf(e) !== seat) return false;
  return ((Health as { hitpoints?: number } | undefined)?.hitpoints ?? 1) > 0;
}

function nodeOf(
  snapshot: WorldSnapshot,
  e: EntitySnapshot | undefined,
): { readonly x: number; readonly y: number; readonly hx: number; readonly hy: number } | undefined {
  const p = e === undefined ? undefined : positionOf(e, snapshot.tick);
  if (p === undefined) return undefined;
  return { x: p.x / ONE, y: p.y / ONE, hx: nodeHxOfPosition(p.x, p.y), hy: nodeHyOfPosition(p.x, p.y) };
}

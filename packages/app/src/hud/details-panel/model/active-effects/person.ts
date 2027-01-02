import {
  DEFAULT_NODE_ROUGHNESS,
  nodeHxOfPosition,
  nodeHyOfPosition,
  ONE,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import {
  isInvulnerable,
  num,
  ownerPlayerOf,
  positionOf,
  type SnapshotEntity,
  seatInvulnerable,
} from '@open-northland/world/game/snapshot/index';
import type { Comp } from '../context.js';
import { PERCENT } from './effect.js';

/** Whether nothing takes Health off the person: a script's word, or a rule over his whole seat. */
export function isUnharmed(snapshot: WorldSnapshot, ent: SnapshotEntity): boolean {
  if (isInvulnerable(ent)) return true;
  const owner = ownerPlayerOf(ent);
  return owner !== undefined && seatInvulnerable(snapshot, owner);
}

/** The half-cell node `ent` stands on, or undefined for one off the map. */
export function nodeOf(
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): { readonly hx: number; readonly hy: number } | undefined {
  const at = positionOf(ent, snapshot.tick);
  if (at === undefined) return undefined;
  return { hx: nodeHxOfPosition(at.x, at.y), hy: nodeHyOfPosition(at.x, at.y) };
}

/** The percent `over` changes the person's walking speed by on common land, his shoes as he wears them:
 *  negative for a slower step. */
export function walkSpeedChangePct(comps: Comp, over: Partial<typeof systems.UNMODIFIED_STEP>): number {
  const plain = { ...systems.UNMODIFIED_STEP, shoes: wearsLiveBoots(comps) };
  const before = systems.walkStepTicks(DEFAULT_NODE_ROUGHNESS, plain);
  const after = systems.walkStepTicks(DEFAULT_NODE_ROUGHNESS, { ...plain, ...over });
  return Math.round(PERCENT * (before / after - 1));
}

function wearsLiveBoots(comps: Comp): boolean {
  const boots = (comps.Equipment as { boots?: { degreeOfUse?: unknown } | null } | undefined)?.boots;
  const used = boots == null ? undefined : num(boots.degreeOfUse);
  return used !== undefined && used < ONE;
}

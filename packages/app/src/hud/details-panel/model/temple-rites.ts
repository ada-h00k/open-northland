import { components, entitiesWith, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { ownerPlayerOf, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import { goodLabel, houseNationOf, type UnitPanelModelContext } from './context.js';

type TempleRitesRule = NonNullable<UnitPanelModelContext['tribes'][number]['templeRites']>;

/** One rite of a seat. */
export interface RiteModel {
  readonly rite: components.Rite;
  /** The grace it costs the owner's people as they are now. */
  readonly cost: number;
  /** Game seconds the owner's running one still works, null while none does. */
  readonly secondsLeft: number | null;
}

/** The grace of a temple's owner, one pool for all his temples, and the rites it pays for. */
export interface TempleRitesModel {
  /** The name of the good the priests burn. */
  readonly good: string;
  /** What this temple's priests are set to. */
  readonly duty: components.PriestDuty;
  /** The grace gathered; its most is in the rules. */
  readonly grace: number;
  readonly rites: readonly RiteModel[];
  /** What the good and the rites give, for their words. */
  readonly rules: TempleRitesRule;
}

/** The game seconds `player`'s `rite` still works at the snapshot's tick, null while none does. */
function secondsLeftOf(snapshot: WorldSnapshot, player: number, rite: components.Rite): number | null {
  for (const { components: comps } of entitiesWith(snapshot, 'RunningRites')) {
    const { runs } = comps.RunningRites as { runs: readonly components.RunningRite[] };
    const run = runs.find((candidate) => candidate.player === player && candidate.rite === rite);
    if (run !== undefined && run.until > snapshot.tick) return (run.until - snapshot.tick) / TICKS_PER_SECOND;
  }
  return null;
}

function graceOf(snapshot: WorldSnapshot, player: number): Readonly<components.SeatGrace> | undefined {
  for (const { components: comps } of entitiesWith(snapshot, 'SeatGrace')) {
    const { seats } = comps.SeatGrace as { seats: readonly components.SeatGrace[] };
    return seats.find((seat) => seat.player === player);
  }
  return undefined;
}

/** The rites of `ent`'s owner, null for any house the sim keeps none on. */
export function templeRitesModel(
  ctx: Pick<UnitPanelModelContext, 'goods' | 'tribes' | 'houseNation'>,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): TempleRitesModel | null {
  const held = ent.components.TempleRites as { readonly duty: components.PriestDuty } | undefined;
  const owner = ownerPlayerOf(ent);
  if (held === undefined || owner === undefined) return null;
  const nation = houseNationOf(ctx, ent);
  const rules = ctx.tribes.find((tribe) => tribe.typeId === nation)?.templeRites;
  const grace = graceOf(snapshot, owner);
  if (rules === undefined || grace === undefined) return null;
  return {
    good: goodLabel(ctx, rules.goodType),
    duty: held.duty,
    grace: grace.amount,
    rites: components.RITES.map((rite) => ({
      rite,
      cost: grace.costs[rite],
      secondsLeft: secondsLeftOf(snapshot, owner, rite),
    })),
    rules,
  };
}

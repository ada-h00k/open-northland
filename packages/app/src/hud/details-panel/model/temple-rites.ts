import { JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { components, entitiesWith, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import {
  ownerPlayerOf,
  type SnapshotEntity,
  settlerJobType,
  staffOf,
} from '@open-northland/world/game/snapshot/index';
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

/** The grace of a temple's owner, one pool for all his temples. */
export interface TempleGraceModel {
  /** The name of the good the priests burn. */
  readonly good: string;
  /** The grace gathered; its most is in the rules. */
  readonly grace: number;
  /** What the good and the rites give, for their words. */
  readonly rules: TempleRitesRule;
}

/** The rites the grace pays for, and who gathers it in the temple. */
export interface TempleRitesModel extends TempleGraceModel {
  /** This temple's priests, and those of them set to gather grace. */
  readonly priests: number;
  readonly gatherers: number;
  readonly rites: readonly RiteModel[];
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

function gathersGrace(priest: SnapshotEntity): boolean {
  return (priest.components.PriestTasks as components.PriestTaskSet | undefined)?.grace !== false;
}

type RitesContext = Pick<UnitPanelModelContext, 'goods' | 'tribes' | 'houseNation'>;

/** The owner of the temple `ent`, his seat's grace and his nation's rules, null for any house the sim keeps no
 *  rites on. */
function ritesOf(ctx: RitesContext, snapshot: WorldSnapshot, ent: SnapshotEntity) {
  const owner = ownerPlayerOf(ent);
  if (ent.components.TempleRites === undefined || owner === undefined) return null;
  const nation = houseNationOf(ctx, ent);
  const rules = ctx.tribes.find((tribe) => tribe.typeId === nation)?.templeRites;
  const seat = graceOf(snapshot, owner);
  if (rules === undefined || seat === undefined) return null;
  return { owner, seat, model: { good: goodLabel(ctx, rules.goodType), grace: seat.amount, rules } };
}

/** The grace of `ent`'s owner, null for any house the sim keeps no rites on. */
export function templeGraceModel(
  ctx: RitesContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): TempleGraceModel | null {
  return ritesOf(ctx, snapshot, ent)?.model ?? null;
}

/** The rites of `ent`'s owner, null for any house the sim keeps none on. */
export function templeRitesModel(
  ctx: RitesContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): TempleRitesModel | null {
  const held = ritesOf(ctx, snapshot, ent);
  if (held === null) return null;
  const { owner, seat, model } = held;
  const priests = staffOf(snapshot, ent.id).filter((e) => settlerJobType(e) === JOB_PRIEST);
  return {
    ...model,
    priests: priests.length,
    gatherers: priests.filter(gathersGrace).length,
    rites: components.RITES.map((rite) => ({
      rite,
      cost: seat.costs[rite],
      secondsLeft: secondsLeftOf(snapshot, owner, rite),
    })),
  };
}

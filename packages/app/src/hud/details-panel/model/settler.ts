import { WEAPON_XP_KEY_BY_TYPE } from '@open-northland/content/catalog/weapon-experience';
import { DEFENCE_TRACK } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import {
  type AtomicEffect,
  components,
  entityById,
  type NeedKind,
  ONE,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import { jobDisplayName } from '@open-northland/world/game/names';
import {
  customRulesIn,
  heldWeaponGood,
  learningGateOf,
  num,
  practisingNow,
  ridesPinnedShip,
  type SnapshotEntity,
  settlerExperienceOf,
  settlerNeedsOf,
  settlerPracticeOf,
  settlerSkillOf,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import { minutesUntil } from '../../../view/unit-controls/panels/school-practice.js';
import { experienceGainLines } from '../../experience-gain.js';
import { healthBar, levelPct, type PanelBar } from './bars.js';
import {
  type Comp,
  goodLabel,
  type JobExperienceDef,
  playedJobIn,
  type UnitPanelModelContext,
} from './context.js';
import type { SettlerRole } from './settler-household.js';

function needBar(label: string, need: NeedKind, deficit: number | undefined): PanelBar {
  // A deficit below zero is reserve stored above full (`NEED_OVERFILL_FLOOR`).
  const level = levelPct(1 - (deficit ?? 0) / ONE);
  return { label, pct: level, hover: `${level}%`, need };
}

/** `bar` with a running drain relief of `reliefPct` percent (a sip of mead) named in its tooltip. */
function relieved(bar: PanelBar, reliefPct: number): PanelBar {
  if (reliefPct <= 0) return bar;
  const note = formatMessage(messages().hud.needRelieved, { pct: reliefPct });
  return { ...bar, hover: `${bar.hover} · ${note}` };
}

/**
 * The General stat bars. The sim stores needs as rising deficits (`hunger`↑ = hungrier) while the
 * original's window shows the satisfaction level, so each need bar is `100 - need`, over 100 for an
 * overfilled one. The labels are the original's `humanwindow` 11-15 stat names.
 */
export function satisfactionBars(
  ent: SnapshotEntity,
  tick: number,
  needsEnabled: boolean,
  carriesNeeds = true,
  canPray = false,
): PanelBar[] {
  const hud = messages().hud;
  const comps: Comp = ent.components;
  const s = settlerNeedsOf(ent, tick);
  const bars: PanelBar[] = [];
  const health = healthBar(ent);
  if (health !== null) bars.push(health);
  if (!needsEnabled || !carriesNeeds) return bars;
  // A settler still growing carries no needs at all (`lifecycle/needs/system.ts`), so it shows its health
  // and nothing else.
  if (comps.Age !== undefined) return bars;
  const stored = storedNeedsOf(ent);
  const reliefPct = stored === undefined ? 0 : systems.drainReliefPctAt(stored, tick);
  bars.push(relieved(needBar(hud.hunger, 'hunger', s?.hunger), reliefPct));
  bars.push(relieved(needBar(hud.sleep, 'fatigue', s?.fatigue), reliefPct));
  bars.push(needBar(hud.company, 'enjoyment', s?.enjoyment));
  const religion = needBar(hud.religion, 'piety', s?.piety);
  bars.push(canPray ? religion : { label: religion.label, pct: religion.pct, hover: religion.hover });
  return bars;
}

/** One Experience row: a specialization's label and one reading of it, the others null. A trade's track reads
 *  its skill, a trade's school practice its percent, the fight and defence counters their share, and any other
 *  bucket, a catapult's hits, its count in `repeats`. `own` marks what trains the settler's current trade. */
export interface ExperienceRowModel {
  readonly label: string;
  readonly repeats: number;
  readonly trade: TradeRowModel | null;
  readonly fight: FightRowModel | null;
  readonly defence: DefenceRowModel | null;
  readonly practice: PracticeRowModel | null;
  readonly own: boolean;
}

/** A trade's skill: the percent it reads with the school practice added, and what that gives. */
export interface TradeRowModel {
  readonly percent: number;
  readonly gain: readonly string[];
  /** The works the track has counted toward discoveries; null for one that opens nothing in his nation, and
   *  while the match gates nothing by experience. */
  readonly discoveryWorks: number | null;
}

/** A trade's school practice: its percent, which counts toward every track of the trade, and the whole
 *  minutes until the settler may start another session, null while he may. */
export interface PracticeRowModel {
  readonly pct: number;
  readonly breakMinutes: number | null;
}

/** The personal fight counter as a share of its full, and what it buys with the weapon in hand, each
 *  null when it buys that nothing: dealt for a melee weapon or bare hands, accuracy for a bow, and the
 *  cut on blows taken for everyone the sim reads one for. */
export interface FightRowModel {
  readonly sharePct: number;
  readonly dealtPct: number | null;
  readonly takenCutPct: number | null;
  readonly accuracyPct: number | null;
}

/** The defence counter as a share of its full, and how many of his arrows from a building on alarm fly true. */
export interface DefenceRowModel {
  readonly sharePct: number;
  readonly accuracyPct: number;
}

const PERCENT = 100;

/** A specialization row's label: the track's `hud.trackLabels` entry, keyed by its content slug, else
 *  the job's name for a general track and "job - good" for a good-specific one. */
export function experienceLabel(
  ctx: Pick<UnitPanelModelContext, 'jobs' | 'goods'>,
  spec: number,
  track: JobExperienceDef | undefined,
): string {
  if (track !== undefined) {
    const trackLabels: Readonly<Record<string, string | undefined>> = messages().hud.trackLabels;
    const own = trackLabels[track.id];
    if (own !== undefined) return own;
    if (track.goodTypes.length === 0) return jobDisplayName(ctx, track.jobType);
    return `${jobDisplayName(ctx, track.jobType)} - ${track.goodTypes.map((good) => goodLabel(ctx, good)).join(' / ')}`;
  }
  const weaponKey = WEAPON_XP_KEY_BY_TYPE.get(spec);
  if (weaponKey !== undefined) return messages().hud.weaponXp[weaponKey];
  return formatMessage(messages().hud.specialization, { id: spec });
}

/** The row of a trade's `track` holding `skill` raw points, read up to the most the settler's nation does. */
function tradeRow(
  ctx: UnitPanelModelContext,
  track: JobExperienceDef,
  skill: number,
  tribe: number | undefined,
  practicePct: number,
  discoveryWorks: number | null,
): TradeRowModel {
  const row = ctx.tribes.find((t) => t.typeId === tribe);
  const maxPct = systems.experienceMaxPctIn(row?.nation, track.jobType);
  const percent = systems.experiencePercentWithPractice(skill, practicePct, maxPct);
  const discovers = row?.jobRequirements.some(
    ({ requirement, experienceTypes }) => requirement === 'need' && experienceTypes.includes(track.typeId),
  );
  return {
    percent,
    gain: experienceGainLines(track, row, percent, ctx.buildings),
    discoveryWorks: discovers === true ? discoveryWorks : null,
  };
}

/** The fight row's reading of `experience`, through the sim's seam when the context carries it. */
function fightRow(
  ctx: UnitPanelModelContext,
  comps: Comp,
  experience: ReadonlyMap<number, number>,
): FightRowModel {
  const sharePct = Math.trunc(
    (systems.personalFightPoints(experience) * PERCENT) / systems.FIGHT_EXPERIENCE_FULL,
  );
  const settler = ctx.identityOf(comps);
  const effects =
    ctx.fightEffects === undefined || settler === undefined
      ? undefined
      : ctx.fightEffects(
          settler,
          heldWeaponGood(comps),
          experience,
          components.tirednessOfNeeds(storedNeedsOf({ components: comps })),
        );
  return {
    sharePct,
    dealtPct: effects?.dealtPct ?? null,
    takenCutPct: effects?.takenCutPct ?? null,
    accuracyPct: effects?.accuracyPct ?? null,
  };
}

function defenceRow(experience: ReadonlyMap<number, number>): DefenceRowModel {
  return {
    sharePct: Math.trunc((systems.defencePoints(experience) * PERCENT) / systems.DEFENCE_EXPERIENCE_FULL),
    accuracyPct: systems.trueShotPct(systems.shelterAimPoints(experience)),
  };
}

/**
 * The Experience rows: the current trade's first, each group led by its school practice and then
 * most-trained first, off the settler's `SettlerProgress` (`humanjobexperiencetypes` id → raw points) and its
 * practice. A track-less bucket shows its points, the fight and defence counters' whole, and a fight one belongs
 * to the fighter trades.
 */
function experienceRows(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  comps: Comp,
): ExperienceRowModel[] {
  // The trade's own tracks are the job's it is played as: a soldier's weapon class trains none of the
  // soldier's.
  const jobType = playedJobIn(ctx, { components: comps });
  const job = ctx.jobs.find((j) => j.typeId === jobType);
  const fights = job !== undefined && systems.isFighterJobOfRows(ctx.jobs, job.typeId);
  const rows: (ExperienceRowModel & { spec: number })[] = [];
  const experience = settlerExperienceOf(comps);
  const skill = settlerSkillOf(comps);
  const tribe = num(((comps.Settler ?? {}) as Comp).tribe);
  const progress = settlerPracticeOf(comps);
  const slowdown = customRulesIn(snapshot).learningSlowdownFactor;
  const gated = learningGateOf(snapshot) !== null;
  const practicePct = (trade: number): number =>
    systems.practicePercent(systems.practisedPoints(progress, trade), slowdown);
  const readyAt = practisingNow(comps) ? undefined : systems.practiceCoolingUntil(progress, snapshot.tick);
  const breakMinutes = readyAt === undefined ? null : minutesUntil(readyAt, snapshot.tick);
  for (const trade of progress.practice.keys()) {
    const pct = practicePct(trade);
    if (pct <= 0) continue;
    rows.push({
      label: formatMessage(messages().hud.settlerPanel.practiceRow, { trade: jobDisplayName(ctx, trade) }),
      repeats: 0,
      trade: null,
      fight: null,
      defence: null,
      practice: { pct, breakMinutes },
      own: trade === jobType,
      spec: trade,
    });
  }
  for (const [spec, points] of experience) {
    if (points <= 0) continue;
    const track = ctx.jobExperience.find((t) => t.typeId === spec);
    const personal = spec === systems.FIGHT_EXPERIENCE_TYPE.PERSONAL;
    const defence = spec === DEFENCE_TRACK;
    const repeats = personal
      ? systems.personalFightPoints(experience)
      : defence
        ? systems.defencePoints(experience)
        : track !== undefined
          ? systems.experienceRepeats(points, track)
          : points;
    if (repeats <= 0) continue; // partial credit toward the first repeat - nothing to show yet
    const own =
      track !== undefined ? track.jobType === jobType : !defence && WEAPON_XP_KEY_BY_TYPE.has(spec) && fights;
    rows.push({
      label: experienceLabel(ctx, spec, track),
      repeats,
      trade:
        track === undefined
          ? null
          : tradeRow(
              ctx,
              track,
              skill.get(spec) ?? 0,
              tribe,
              practicePct(track.jobType),
              gated ? repeats : null,
            ),
      fight: personal ? fightRow(ctx, comps, experience) : null,
      defence: defence ? defenceRow(experience) : null,
      practice: null,
      own,
      spec,
    });
  }
  rows.sort(
    (a, b) =>
      Number(b.own) - Number(a.own) ||
      Number(b.practice !== null) - Number(a.practice !== null) ||
      (b.trade?.percent ?? 0) - (a.trade?.percent ?? 0) ||
      b.repeats - a.repeats ||
      a.spec - b.spec,
  );
  // The break is the settler's, not a trade's: the first practice row tells it.
  const first = rows.find((row) => row.practice !== null);
  return rows.map(({ label, repeats, trade, fight, defence, practice, own }) => ({
    label,
    repeats,
    trade,
    fight,
    defence,
    practice:
      practice === null || practice === first?.practice
        ? practice
        : { pct: practice.pct, breakMinutes: null },
    own,
  }));
}

/** The {@link experienceRows} a person of `role` shows: a woman and a child hold no trade to train in, but
 *  shoot in an alarm as anyone does. */
export function experienceRowsOf(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  comps: Comp,
  role: SettlerRole,
): ExperienceRowModel[] {
  const rows = experienceRows(ctx, snapshot, comps);
  return holdsTrade(role) ? rows : rows.filter((row) => row.defence !== null);
}

/** Whether a person of `role` holds a trade to train in: not a woman nor a child. */
export const holdsTrade = (role: SettlerRole): boolean => role !== 'woman' && role !== 'child';

export const EXPERIENCE_FOLDED_MAX = 3;

/** The rows a folded Experience section keeps: the current trade's, at most
 *  {@link EXPERIENCE_FOLDED_MAX}, or the single best-trained one for a person without a trained trade. */
export function experienceShown(rows: readonly ExperienceRowModel[]): number {
  const own = rows.filter((row) => row.own).length;
  return Math.min(rows.length, EXPERIENCE_FOLDED_MAX, Math.max(1, own));
}

/** The live state the status line opens with, read off the settler's components. */
export type SettlerState =
  | 'ordered'
  | 'working'
  | 'building'
  | 'repairing'
  | 'fighting'
  | 'training'
  | 'eating'
  | 'drinking'
  | 'mealBreak'
  | 'sleeping'
  | 'praying'
  | 'blessing'
  | 'talking'
  | 'walking'
  | 'awaitingWorkplace'
  | 'awaitingTraining'
  | 'awaitingSeat'
  | 'sailingRoute'
  | 'standingTo'
  | 'lost'
  | 'idle';

/**
 * What the running atomic says the person is doing, by its effect. Every economic effect (a stroke, a
 * catch, a pickup, a cart load, a craft cycle) reads as work; a need's effect as that need, so a
 * civilian eating or a builder asleep never reads as working; an `idle` effect is the wait animation.
 */
const ATOMIC_STATE: Readonly<Record<AtomicEffect['kind'], SettlerState>> = {
  move: 'walking',
  idle: 'idle',
  // A stun only lands mid-fight.
  stunned: 'fighting',
  // Ice holds the body where it stood, which the panel words as standing.
  frozen: 'idle',
  eat: 'eating',
  drink: 'drinking',
  sleep: 'sleeping',
  pray: 'praying',
  bless: 'blessing',
  burnForGrace: 'praying',
  attack: 'fighting',
  slay: 'fighting',
  exercise: 'training',
  coinDrill: 'training',
  construct: 'building',
  repair: 'repairing',
  harvest: 'working',
  harvestFollowThrough: 'working',
  fish: 'working',
  forage: 'working',
  pickup: 'working',
  pileup: 'working',
  drop: 'working',
  tradeLoad: 'working',
  tradeUnload: 'working',
  tradeShipStow: 'working',
  tradeShipFetch: 'working',
  haulLoad: 'working',
  haulUnload: 'working',
  cartHalt: 'working',
  cartStow: 'working',
  cartFetch: 'working',
  vehicleLoad: 'working',
  vehicleUnload: 'working',
  produce: 'working',
  marketDeal: 'working',
  sow: 'working',
  water: 'working',
  equip: 'working',
  unequip: 'working',
  erectSignpost: 'working',
  openChest: 'working',
  track: 'working',
};

function atomicState(components: Comp): SettlerState | null {
  const atomic = components.CurrentAtomic as { effect?: { kind?: unknown } } | undefined;
  if (atomic === undefined) return null;
  const kind = atomic.effect?.kind;
  return typeof kind === 'string' && Object.hasOwn(ATOMIC_STATE, kind)
    ? ATOMIC_STATE[kind as AtomicEffect['kind']]
    : 'working';
}

export function settlerStatus(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  entityId: number,
  components: Comp,
): SettlerState {
  const state = liveSettlerState(ctx, snapshot, entityId, components);
  return ctx.holdSettlerState?.(entityId, snapshot.tick, state) ?? state;
}

function liveSettlerState(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  entityId: number,
  components: Comp,
): SettlerState {
  // The sim retires PlayerOrder the tick the unit reaches its commanded destination, so a settler
  // carrying it is still walking there.
  if ('PlayerOrder' in components) return 'ordered';
  // A chat holds both people through its atomics; the seeker walking up to its partner is still walking.
  if ((components.Chat as { talking?: unknown } | undefined)?.talking === true) return 'talking';
  const atomic = atomicState(components);
  if (atomic !== null && atomic !== 'idle') return atomic;
  // Hunger took it off its orders: the walk to food is not the order's, and the orders wait for it.
  if ('MealBreak' in components) return 'mealBreak';
  if ('PathFollow' in components || 'MoveGoal' in components) return 'walking';
  // Below the live rungs: a cut-off settler keeps `LostWay` through a meal or an errand in reach, which
  // reads as what it is; standing, it reads lost.
  if ('LostWay' in components) return 'lost';
  // Waiting out a workplace still going up is by design; without its own caption it reads as idleness.
  if (awaitsItsWorkplace(snapshot, components)) return 'awaitingWorkplace';
  // Sent ahead to a barracks or school foundation, it waits beside the door until the house stands.
  if (awaitsItsTrainingHouse(snapshot, components)) return 'awaitingTraining';
  // Sent to a full school or barracks, or to coin-drill at a full barracks, it waits in the yard for a seat.
  if (awaitsSeat(components)) return 'awaitingSeat';
  // A trader aboard its pinned ship is on its route, however long the crossing.
  if (ridesPinnedShip(components)) return 'sailingRoute';
  // A unit holding its ground under the battle alert takes no work and no rest, which without its own
  // caption reads as a soldier that has simply stopped caring about its empty bars.
  if (ctx.standsTo?.(entityId) === true) return 'standingTo';
  return 'idle';
}

/**
 * Keeps one settler's last active state over a single idle read. The sim starts a settler's next atomic on
 * the tick after the last one ends, so a builder between two strokes stands with nothing running for that
 * one tick; idleness shows once a later tick still reads it.
 */
export function settlerStateHold(): SettlerStateHold {
  let entity: number | null = null;
  let active: SettlerState | null = null;
  let idleTick: number | null = null;
  return (id, tick, state) => {
    if (id !== entity) {
      entity = id;
      active = null;
      idleTick = null;
    }
    if (state !== 'idle') {
      active = state;
      idleTick = null;
      return state;
    }
    if (active === null) return state;
    idleTick ??= tick;
    if (tick === idleTick) return active;
    active = null;
    return state;
  };
}

export type SettlerStateHold = (entity: number, tick: number, state: SettlerState) => SettlerState;

function awaitsItsTrainingHouse(snapshot: WorldSnapshot, components: Comp): boolean {
  const house = num((components.TrainingOrder as { house?: unknown } | undefined)?.house);
  if (house === undefined) return false;
  return entityById(snapshot, house)?.components.UnderConstruction !== undefined;
}

/** A training order, or a coin drill on its way to its barracks, still waiting for a seat there. */
function awaitsSeat(components: Comp): boolean {
  const training = components.TrainingOrder as { seated?: unknown } | undefined;
  if (training !== undefined) return training.seated === false;
  const drill = components.CoinDrillOrder as { stage?: unknown; seated?: unknown } | undefined;
  return drill?.stage === 'drill' && drill.seated === false;
}

function awaitsItsWorkplace(snapshot: WorldSnapshot, components: Comp): boolean {
  const assignment = components.JobAssignment as { workplace?: unknown } | undefined;
  const workplaceId = num(assignment?.workplace);
  if (workplaceId === undefined) return false;
  return entityById(snapshot, workplaceId)?.components.UnderConstruction !== undefined;
}

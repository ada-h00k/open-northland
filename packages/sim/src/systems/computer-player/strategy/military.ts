import {
  AiControl,
  aiControlEntity,
  type ComputerDifficulty,
  ComputerStrategy,
  diplomacyStance,
  type EconomicArchetype,
  MILITARY_PLANS,
  MILITARY_RULES,
  type MilitaryChoice,
  type MilitaryPlan,
  type MilitaryPosture,
  type MilitaryRule,
  type MilitaryStrategyState,
  mapBriefOf,
  NEVER_SEEN,
  seatPeaceEndTick,
} from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { DeepReadonly, World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { holdAreaOf } from '../../ai-shared/hold-ground.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { TOWER_POST_STRENGTH } from '../../ai-shared/military/census.js';
import { answerableRaid } from '../../ai-shared/military/defence/index.js';
import type { SystemContext } from '../../context.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { seatBarracksOf } from '../base.js';
import { AI_PROFILES, computerProfileOf, type Share, shareTimes } from '../difficulty.js';
import { holdsAboveAll } from '../ground-play.js';
import { believedEnemyBuildings } from '../knowledge/intel/index.js';
import { type SeatThreat, seatThreatsOf } from '../knowledge/map-intent/index.js';
import { campaignObjective } from '../military/campaign.js';
import { knownDefendingPoints, ownArmyPoints, strongestBelievedEnemy } from '../military/enemy-strength.js';
import { WAVE_MIN_SOLDIERS } from '../military/muster.js';
import { friendHoldsArea, postOf, stayingGuardians } from '../military/operations/hold-area.js';
import { launchRatioReached, WAVE_GATHER_TICKS } from '../military/plan.js';
import { COUNTED_ONCE } from '../military/points.js';
import { seaRouteOf } from '../sea-route.js';
import { type NationLean, seatNationLean } from './nation-lean.js';

const SECONDS_PER_MINUTE = 60;

/** How often a seat raids: the chance, in percent, that it raids at all in a match, drawn once at its peace
 *  end, and the shortest and longest wait for its next raid, from its peace end for the first and from the
 *  end of the last for every other, drawn anew each time. */
export interface RaidCadence {
  readonly seatChancePct: number;
  readonly delayMinTicks: number;
  readonly delayMaxTicks: number;
}

const CERTAIN_PCT = 100;
const minutes = (count: number): number => count * SECONDS_PER_MINUTE * TICKS_PER_SECOND;

/** Owner ruling for the levels below hard: raids are a rare distraction, one or two a game, and some seats
 *  never raid. The even chance is authored. */
const RARE_RAIDS: RaidCadence = {
  seatChancePct: 50,
  delayMinTicks: minutes(20),
  delayMaxTicks: minutes(60),
};

/**
 * The soldiers a seat keeps per hundred of its civilians as its peace ends, and how many more every ten minutes
 * past it (`workforce/garrison.ts`). Authored on what was measured: at the end of an hour's peace a seat of 75
 * grown men had 13 under arms, half an hour on 57 of 100, and through that half hour half as many weapons again
 * lay in store.
 */
export interface CallUp {
  readonly atPeaceEndPct: number;
  readonly perTenMinutesPct: number;
}

/** What a plan changes about the army, owner ruling for the direction, authored for the figures. */
export interface PlanTuning {
  /** The seat turns to the attack once own points reach this share of the target owner's believed points; the
   *  assault's cost scales his field army by it (`military/assault-cost.ts`). */
  readonly launchRatio: Share;
  /** Multiplies the dearest assault a hard seat's wave sets out on (`AssaultRule.costLimit`); the lower
   *  levels' stands. */
  readonly assaultPrice: Share;
  /** The fewest men a hard seat's wave sets out with; the lower levels' go from {@link WAVE_MIN_SOLDIERS}. */
  readonly waveMen: number;
  /** Multiplies the difficulty's army floor share. */
  readonly floorShare: Share;
  /** The army a hard seat calls up as its peace runs out, while it has arms for it. */
  readonly callUp: CallUp;
  /** Of the difficulty's army cap, the part a seat that drafts to its cap drafts to. */
  readonly draftCapShare: Share;
  /** What the tower ring's defence wants divide by, in percent: below 100 rings more towers
   *  (`build-order/towers/tower-defence.ts`). */
  readonly towerWantDivisorPct: number;
  /** How often a hard seat raids, before its nation's lean ({@link NationLean.raidWaitPct}); the lower levels
   *  keep to {@link RARE_RAIDS}. */
  readonly raidCadence: RaidCadence;
}

const WHOLE: Share = { num: 1, den: 1 };

/** Owner ruling: an aggressive seat attacks more often, from a smaller edge, with more army and fewer
 *  towers; a defensive one attacks only from a clear edge, late and heavy with no early drips, and rings more
 *  towers. Balanced keeps the
 *  parity launch the computer player had before plans. More army means the whole draft cap: a floor half as
 *  high again drafted men who stood idle and unarmoured, and lost against the same plan without it. */
const PLAN_TUNING: Readonly<Record<MilitaryPlan, PlanTuning>> = {
  aggressive: {
    launchRatio: { num: 4, den: 5 },
    // Measured: more waves a match, the first of them earlier, at an even score.
    assaultPrice: { num: 2, den: 1 },
    waveMen: 18,
    floorShare: WHOLE,
    callUp: { atPeaceEndPct: 25, perTenMinutesPct: 8 },
    draftCapShare: WHOLE,
    towerWantDivisorPct: 120,
    raidCadence: { seatChancePct: CERTAIN_PCT, delayMinTicks: minutes(6), delayMaxTicks: minutes(12) },
  },
  defensive: {
    launchRatio: { num: 3, den: 2 },
    assaultPrice: WHOLE,
    waveMen: 40,
    floorShare: WHOLE,
    callUp: { atPeaceEndPct: 17, perTenMinutesPct: 8 },
    draftCapShare: { num: 4, den: 5 },
    towerWantDivisorPct: 80,
    raidCadence: { seatChancePct: 75, delayMinTicks: minutes(10), delayMaxTicks: minutes(20) },
  },
  harasser: {
    launchRatio: WHOLE,
    assaultPrice: WHOLE,
    waveMen: 18,
    floorShare: WHOLE,
    callUp: { atPeaceEndPct: 20, perTenMinutesPct: 8 },
    draftCapShare: { num: 9, den: 10 },
    towerWantDivisorPct: 100,
    raidCadence: { seatChancePct: CERTAIN_PCT, delayMinTicks: minutes(2), delayMaxTicks: minutes(5) },
  },
  balanced: {
    launchRatio: WHOLE,
    assaultPrice: WHOLE,
    waveMen: 24,
    floorShare: WHOLE,
    callUp: { atPeaceEndPct: 20, perTenMinutesPct: 8 },
    draftCapShare: { num: 9, den: 10 },
    towerWantDivisorPct: 100,
    raidCadence: { seatChancePct: CERTAIN_PCT, delayMinTicks: minutes(8), delayMaxTicks: minutes(16) },
  },
};

/** What an aggressive seat below hard multiplies its army floor by (authored). */
const LOWER_LEVEL_AGGRESSIVE_FLOOR: Share = { num: 3, den: 2 };

/** How a plan holds an area the map rewards holding (`military/operations/hold.ts`). */
export interface HoldTuning {
  /** Of the free men past the home floor, the share a hold sets out with; it takes more when the defence
   *  it believes at the area needs them. */
  readonly spareShare: Share;
}

/** Owner ruling: the hold is a seat's main offensive use of its army when the map rewards one; an
 *  aggressive seat sets out with more of its spare men, a defensive one with fewer. The shares are
 *  authored. */
const HOLD_TUNING: Readonly<Record<MilitaryPlan, HoldTuning>> = {
  aggressive: { spareShare: WHOLE },
  defensive: { spareShare: { num: 1, den: 2 } },
  harasser: { spareShare: { num: 2, den: 3 } },
  balanced: { spareShare: { num: 3, den: 4 } },
};

/** Every how many of a seat's decisions its posture is reviewed (authored): 15 s at the 5 s beat, quick
 *  enough to call an army home before a forecast attack lands. */
export const POSTURE_REVIEW_EVERY_DECISIONS = 3;
/** How many reviews in a row a calm change of posture must win (authored); a forecast attack or a raid on
 *  the settlement switches at once. */
const POSTURE_SWITCH_REVIEWS = 2;
/** How long before a forecast scripted attack the seat prepares (authored): two wave gather windows,
 *  enough to call a marching wave home and draft. Mroczny_las' first wave lands at minute 25. */
export const PREPARE_LEAD_TICKS = 2 * WAVE_GATHER_TICKS;
/** How long past an exact forecast tick the seat still prepares (authored): the attackers walk in. */
const THREAT_ARRIVAL_GRACE_TICKS = 2 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
/** An enemy outmatches the seat from this share of its points (authored: "clearly exceeds"), and keeps
 *  it defending while above {@link DEFEND_HOLD_RATIO}. */
const DEFEND_RATIO: Share = { num: 3, den: 2 };
const DEFEND_HOLD_RATIO: Share = { num: 6, den: 5 };
/** An attacking seat keeps attacking down to this share of its plan's launch edge (authored). */
const ATTACK_HOLD_SHARE: Share = { num: 9, den: 10 };
/** Owner ruling: a defensive seat whose target lies over the sea cannot scout him from home, so it must not
 *  wait forever for an edge it cannot measure: from this many fit soldiers its army is too big to keep at
 *  home, and it attacks by landing from parity with what it believes defends him. Authored figure: a big
 *  landing of four small ships loaded to nine tenths carries 72 men; on arabskie_wyspy with every seat at
 *  war the defensive seats held 64 and 68 soldiers at minute 90 and 112 and 80 at minute 100, one stopping
 *  there, the other going on to 210 by minute 120. */
const DEFENSIVE_SEA_ARMY_MEN = 80;
/** A seat that prepares or defends keeps this much more of its floor (authored). */
const HOLD_FLOOR_SHARE: Share = { num: 5, den: 4 };

/** The seat's plan, drawn once by its nation's leaning ({@link NationLean}). The hook for a later lobby or
 *  map setting. */
export function drawMilitaryPlan(world: World, ctx: SystemContext, seat: number): MilitaryPlan {
  const { plans } = seatNationLean(world, ctx, seat);
  let left = ctx.rng.int(MILITARY_PLANS.reduce((sum, plan) => sum + plans[plan], 0));
  for (const plan of MILITARY_PLANS) {
    left -= plans[plan];
    if (left < 0) return plan;
  }
  return 'balanced';
}

/** What a posture review reads, gathered by {@link postureInputsOf}. */
export interface PostureInputs {
  readonly ownPoints: number;
  /** The seat's fit soldiers, tower garrisons counted once. */
  readonly ownMen: number;
  /** The army too big to keep at home: the cap of a `disciplined` seat (`../difficulty.ts`), null for another. */
  readonly fullArmy: number | null;
  readonly targetOwner: number | null;
  readonly targetPoints: number | null;
  /** Only a ship reaches the target's owner: his headquarters is the one the sea route sails for. */
  readonly targetOverSea: boolean;
  readonly strongestPoints: number | null;
  readonly threatInTicks: number | null;
  readonly underAttack: boolean;
  readonly raidTargetKnown: boolean;
  /** How the seat plays for an area the map rewards it for holding ({@link holdAimOf}); null for none. */
  readonly holdAim: HoldAim | null;
  /** The seat's nation still builds its army up at home ({@link NationLean.bidesTicks}). */
  readonly bides: boolean;
}

/** Whether the area to hold comes before every rival, however strong, or only while none outmatches the
 *  seat. The hard computer plays it `aboveAll` (owner ruling: such a map is about taking the middle). */
export type HoldAim = 'aboveAll' | 'whenSafe';

/**
 * The posture the inputs argue for: defend under a raid, else prepare inside a forecast attack's lead
 * time, else with an area to hold `aboveAll` prepare: the army builds up for the hold and goes nowhere else,
 * whoever is the stronger, since what the hold meets is weighed at the area. Else defend against a clearly
 * stronger enemy, else with an area to hold `whenSafe` prepare, as while a nation of the late game bides its
 * time. Else attack once own points reach the plan's edge over the target's owner, or parity with an army of
 * `fullArmy` men ({@link DEFENSIVE_SEA_ARMY_MEN} for a defensive seat whose target lies over the sea) (harass
 * for the harasser), else harass a known raid target, else prepare while building up. `held` is the current
 * posture, which widens its own thresholds. Pure; `evidence` lists every rule that fired.
 */
export function selectPosture(
  plan: MilitaryPlan,
  inputs: PostureInputs,
  held: MilitaryPosture | null,
): MilitaryChoice {
  const fired = new Set<MilitaryRule>();
  const fire = (rule: MilitaryRule, when: boolean): boolean => {
    if (when) fired.add(rule);
    return when;
  };
  const { ownPoints, targetPoints, strongestPoints, threatInTicks } = inputs;
  const underAttack = fire('underAttack', inputs.underAttack);
  const defendRatio = held === 'defend' ? DEFEND_HOLD_RATIO : DEFEND_RATIO;
  const outmatched = fire(
    'outmatched',
    strongestPoints !== null &&
      strongestPoints > 0 &&
      launchRatioReached(strongestPoints, ownPoints, defendRatio),
  );
  const threatened = fire('forecastThreat', threatInTicks !== null && threatInTicks <= PREPARE_LEAD_TICKS);
  const holdAimed = fire('holdAimed', inputs.holdAim === 'aboveAll');
  fire('noTarget', targetPoints === null);
  const edge = held === 'attack' ? heldAttackEdge(plan) : PLAN_TUNING[plan].launchRatio;
  // A seat with no army attacks nobody, whatever parity an unknown target is taken at.
  const ratio = fire(
    'ratioReached',
    ownPoints > 0 && targetPoints !== null && launchRatioReached(ownPoints, targetPoints, edge),
  );
  // An attack it holds keeps the same band below the sea army and parity as the launch edge.
  const hold = held === 'attack' ? ATTACK_HOLD_SHARE : WHOLE;
  const bigArmy = plan === 'defensive' && inputs.targetOverSea ? DEFENSIVE_SEA_ARMY_MEN : inputs.fullArmy;
  const outgrown = fire(
    'armyOutgrown',
    !ratio &&
      bigArmy !== null &&
      inputs.ownMen * hold.den >= bigArmy * hold.num &&
      targetPoints !== null &&
      launchRatioReached(ownPoints, targetPoints, hold),
  );
  const harasser = fire('harasserPlan', plan === 'harasser');
  const raidTarget = fire('raidTargetKnown', inputs.raidTargetKnown);
  let posture: MilitaryPosture;
  if (underAttack) posture = 'defend';
  else if (threatened) posture = 'prepare';
  else if (holdAimed) {
    fired.add('buildingUp');
    posture = 'prepare';
  } else if (outmatched) posture = 'defend';
  else if (inputs.holdAim === 'whenSafe' || inputs.bides) {
    fired.add('buildingUp');
    posture = 'prepare';
  } else if (harasser) posture = 'harass';
  else if (ratio || outgrown) posture = 'attack';
  else if (raidTarget) posture = 'harass';
  else {
    fired.add('buildingUp');
    posture = 'prepare';
  }
  return {
    posture,
    evidence: MILITARY_RULES.filter((rule) => fired.has(rule)),
    ownPoints,
    targetOwner: inputs.targetOwner,
    targetPoints,
    strongestPoints,
    threatInTicks,
  };
}

/** Whether the seat's nation still builds its army up at home past the peace ({@link NationLean.bidesTicks}),
 *  which only a `disciplined` seat (`../difficulty.ts`) does. */
export function seatBides(world: World, ctx: SystemContext, seat: number): boolean {
  if (!computerProfileOf(world, seat).army.disciplined) return false;
  return ctx.tick < seatPeaceEndTick(world, seat) + seatNationLean(world, ctx, seat).bidesTicks;
}

/** The edge over its target a seat of `plan` keeps an attack under way at. */
function heldAttackEdge(plan: MilitaryPlan): Share {
  return shareTimes(PLAN_TUNING[plan].launchRatio, ATTACK_HOLD_SHARE);
}

/** Whether the seat's last review still found it the edge that holds an attack ({@link heldAttackEdge}),
 *  whatever posture a raid has put it in since. */
export function holdsAttackEdge({
  plan,
  ownPoints,
  targetPoints,
}: DeepReadonly<MilitaryStrategyState>): boolean {
  return (
    ownPoints > 0 &&
    targetPoints !== null &&
    launchRatioReached(ownPoints, targetPoints, heldAttackEdge(plan))
  );
}

/** Whether a change to `choice` takes effect without waiting out {@link POSTURE_SWITCH_REVIEWS}. */
function urgent(choice: MilitaryChoice): boolean {
  return (
    (choice.posture === 'defend' && choice.evidence.includes('underAttack')) ||
    (choice.posture === 'prepare' && choice.evidence.includes('forecastThreat'))
  );
}

/**
 * The military section after one review. The same posture refreshes its evidence; a different one replaces
 * it at once when urgent, else only once it has won {@link POSTURE_SWITCH_REVIEWS} reviews in a row.
 */
export function reviewMilitary(
  held: DeepReadonly<MilitaryStrategyState>,
  choice: MilitaryChoice,
  tick: number,
): MilitaryStrategyState {
  if (choice.posture === held.posture) {
    return { ...choice, plan: held.plan, decidedAt: held.decidedAt, challenger: null };
  }
  const reviews = (held.challenger?.posture === choice.posture ? held.challenger.reviews : 0) + 1;
  if (urgent(choice) || reviews >= POSTURE_SWITCH_REVIEWS) {
    return { ...choice, plan: held.plan, decidedAt: tick, challenger: null };
  }
  return {
    posture: held.posture,
    evidence: [...held.evidence],
    ownPoints: choice.ownPoints,
    targetOwner: choice.targetOwner,
    targetPoints: choice.targetPoints,
    strongestPoints: choice.strongestPoints,
    threatInTicks: choice.threatInTicks,
    plan: held.plan,
    decidedAt: held.decidedAt,
    challenger: { posture: choice.posture, reviews },
  };
}

/** The first military section of a seat: its plan drawn and its posture chosen with nothing held. */
export function firstMilitary(world: World, ctx: SystemContext, seat: number): MilitaryStrategyState {
  const plan = drawMilitaryPlan(world, ctx, seat);
  const choice = selectPosture(plan, postureInputsOf(world, ctx, seat), null);
  return { ...choice, plan, decidedAt: ctx.tick, challenger: null };
}

/** The owner of the headquarters the seat's sea route sails for ({@link seaRouteOf}) while it is an enemy:
 *  a seat whose rivals all lie over the sea weighs its landing against him. */
function seaTargetOwner(world: World, ctx: SystemContext, seat: number): number | null {
  const owner = seaRouteOf(world, ctx, seat)?.headquarters.owner;
  return owner !== undefined && diplomacyStance(world, seat, owner) === 'enemy' ? owner : null;
}

/**
 * The seat's posture inputs: own points, the believed points of its campaign target's owner (the one over
 * the sea when the land holds none) and of its
 * strongest enemy (a guardian that never leaves the area the seat holds for is no threat to its home),
 * the nearest forecast scripted attack on it, a raid on its settlement now, and whether it has seen an
 * enemy building. Costs the campaign target pick and the enemies' fighters.
 */
export function postureInputsOf(world: World, ctx: SystemContext, seat: number): PostureInputs {
  const army = ownArmyPoints(world, ctx, seat);
  const own = army.points;
  const armyProfile = computerProfileOf(world, seat).army;
  const terrain = ctx.terrain;
  let targetOwner: number | null = null;
  let targetOverSea = false;
  let underAttack = false;
  if (terrain !== undefined) {
    const barracks = seatBarracksOf(world, ctx, seat);
    const landOwner =
      barracks === null
        ? null
        : (campaignObjective(world, ctx, terrain, seat, interactionCell(world, ctx, terrain, barracks))
            ?.owner ?? null);
    targetOwner = barracks === null ? null : (landOwner ?? seaTargetOwner(world, ctx, seat));
    targetOverSea = landOwner === null && targetOwner !== null;
    const owned = homeBuildings(world, ctx, seat);
    underAttack = answerableRaid(world, ctx, terrain, seat, owned) !== null;
  }
  return {
    ownPoints: own,
    ownMen: army.men,
    fullArmy: armyProfile.disciplined ? armyProfile.cap : null,
    targetOwner,
    targetOverSea,
    // A seat whose assaults count the houses weighs the enemy's tower posts there, not twice.
    targetPoints:
      targetOwner === null
        ? null
        : (knownDefendingPoints(
            world,
            ctx,
            seat,
            targetOwner,
            armyProfile.assault.countsHouses ? COUNTED_ONCE : TOWER_POST_STRENGTH,
          ) ?? own),
    strongestPoints: strongestBelievedEnemy(world, ctx, seat, stayingGuardians(world, ctx, seat)).points,
    threatInTicks: nearestThreatIn(world, ctx, seat),
    underAttack,
    raidTargetKnown: believedEnemyBuildings(world, seat).some((b) => b.seenAt !== NEVER_SEEN),
    holdAim: terrain === undefined ? null : holdAimOf(world, ctx, terrain, seat),
    bides: seatBides(world, ctx, seat),
  };
}

/** How `seat` builds up for a hold: the map rewards it for holding an area with a spot on its home's land.
 *  Null where it does not, and for a seat that plays it only `whenSafe` while a friend holds the area
 *  already. */
function holdAimOf(world: World, ctx: SystemContext, terrain: TerrainGraph, seat: number): HoldAim | null {
  const area = holdAreaOf(world, ctx, seat);
  if (area === null) return null;
  const start = mapBriefOf(world)?.seats.find((s) => s.player === seat);
  if (start === undefined) return null;
  const land = terrain.componentOf(terrain.nodeAtClamped(start.hx, start.hy));
  if (postOf(terrain, area, land) === null) return null;
  if (holdsAboveAll(world, seat)) return 'aboveAll';
  return friendHoldsArea(world, ctx, seat, area) ? null : 'whenSafe';
}

/** Ticks until the nearest forecast scripted attack on `seat` by an enemy or an unknown owner: 0 inside a
 *  window or within {@link THREAT_ARRIVAL_GRACE_TICKS} past an exact tick; null for none ahead. A
 *  conditional trigger has no forecast tick and is left out (gap: it waits on world state). */
function nearestThreatIn(world: World, ctx: SystemContext, seat: number): number | null {
  let nearest: number | null = null;
  for (const threat of seatThreatsOf(ctx, mapBriefOf(world), seat)) {
    if (threat.player !== null && diplomacyStance(world, seat, threat.player) !== 'enemy') continue;
    const inTicks = threatInTicks(threat, ctx.tick);
    if (inTicks !== null && (nearest === null || inTicks < nearest)) nearest = inTicks;
  }
  return nearest;
}

function threatInTicks(threat: SeatThreat, tick: number): number | null {
  const trigger = threat.trigger;
  if (trigger.kind === 'atTick') {
    if (tick <= trigger.tick) return trigger.tick - tick;
    return tick - trigger.tick <= THREAT_ARRIVAL_GRACE_TICKS ? 0 : null;
  }
  if (trigger.kind === 'window') {
    if (tick < trigger.fromTick) return trigger.fromTick - tick;
    return tick <= trigger.toTick ? 0 : null;
  }
  return null;
}

/** What the posture and plan tell the execution modules. */
export interface MilitaryOrders {
  readonly plan: MilitaryPlan | null;
  readonly posture: MilitaryPosture | null;
  /** Null: no wave marches. Else what an assault's cost scales the target owner's field army by
   *  (`PlanTuning`). */
  readonly launchRatio: Share | null;
  /** Multiplies the difficulty's dearest assault. */
  readonly assaultPrice: Share;
  /** The fewest men a wave sets out with. */
  readonly waveMen: number;
  /** The army stays at home: no wave out, a marching one called back. */
  readonly holdHome: boolean;
  /** Raids on enemy workers may run (`military/operations/raid.ts`). */
  readonly raidsAllowed: boolean;
  /** A raid out comes home. A flank raid already out strikes on through a forecast attack and through a raid
   *  on its own settlement, and comes home only once a stronger enemy threatens it. */
  readonly raidsRecalled: boolean;
  readonly raidCadence: RaidCadence;
  /** Null: no hold may run. Else a hold on an area the map rewards holding may, with these figures. */
  readonly hold: HoldTuning | null;
  /** Multiplies the difficulty's army floor share. */
  readonly floorShare: Share;
  /** The army the seat calls up as its peace runs out; null calls nobody. */
  readonly callUp: CallUp | null;
  /** Of the difficulty's army cap, the part a seat that drafts to its cap drafts to. */
  readonly draftCapShare: Share;
  /** For the build order's tower lanes: what their defence wants divide by, in percent (`PlanTuning`). */
  readonly towerWantDivisorPct: number;
  /** The army floor may call gatherers of goods in comfortable stock to arms: the seat prepares against a
   *  forecast attack within its lead (`workforce/garrison.ts`). */
  readonly callsGatherers: boolean;
}

/** A seat with no military section yet: the parity launch and authored figures it had before plans. */
const UNDECIDED: MilitaryOrders = {
  plan: null,
  posture: null,
  launchRatio: WHOLE,
  assaultPrice: WHOLE,
  waveMen: WAVE_MIN_SOLDIERS,
  holdHome: false,
  raidsAllowed: false,
  raidsRecalled: true,
  raidCadence: RARE_RAIDS,
  hold: null,
  floorShare: WHOLE,
  callUp: null,
  draftCapShare: WHOLE,
  towerWantDivisorPct: PLAN_TUNING.balanced.towerWantDivisorPct,
  callsGatherers: false,
};

/** The execution's reading of `seat`'s military section. */
export function militaryOrdersOf(world: World, seat: number): MilitaryOrders {
  const carrier = aiControlEntity(world, seat);
  const strategy = carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy);
  if (strategy === undefined) return UNDECIDED;
  const { military } = strategy;
  const difficulty = carrier === null ? 'hard' : world.get(carrier, AiControl).difficulty;
  const flankSeat = sendsFlankRaids(difficulty, strategy.economy.archetype);
  const orders = ordersFor(military.plan, military.posture, military.evidence, flankSeat);
  return difficulty === 'hard' ? orders : lowerLevelOrders(military.plan, orders);
}

/** `orders` as the levels below hard follow them: raids stay rare, though a harasser always sends some, and
 *  an aggressive seat keeps the larger army floor that costs it more than it brings. */
function lowerLevelOrders(plan: MilitaryPlan, orders: MilitaryOrders): MilitaryOrders {
  const seatChancePct = plan === 'harasser' ? CERTAIN_PCT : RARE_RAIDS.seatChancePct;
  const floorShare =
    plan === 'aggressive' ? shareTimes(orders.floorShare, LOWER_LEVEL_AGGRESSIVE_FLOOR) : orders.floorShare;
  const raidCadence = { ...RARE_RAIDS, seatChancePct };
  return {
    ...orders,
    assaultPrice: WHOLE,
    waveMen: WAVE_MIN_SOLDIERS,
    raidCadence,
    floorShare,
    callUp: null,
  };
}

/** Whether a seat of `difficulty` playing `archetype` may send flank raids (owner ruling: the hard
 *  computer only, never from an island start). */
export function sendsFlankRaids(difficulty: ComputerDifficulty, archetype: EconomicArchetype): boolean {
  return AI_PROFILES[difficulty].flankRaids && archetype !== 'islands';
}

/** Whether a seat that flank-raids may send one in `posture` (owner ruling): not while it defends (under
 *  attack or outmatched) nor while it prepares against a forecast attack. */
function flankRaidsIn(posture: MilitaryPosture, evidence: readonly MilitaryRule[]): boolean {
  if (posture === 'defend') return false;
  return !(posture === 'prepare' && evidence.includes('forecastThreat'));
}

/** The orders of `plan` in `posture`, with the `evidence` that put the seat in it. `flankSeat`: the seat
 *  may send flank raids ({@link sendsFlankRaids}). */
export function ordersFor(
  plan: MilitaryPlan,
  posture: MilitaryPosture,
  evidence: readonly MilitaryRule[] = [],
  flankSeat = false,
): MilitaryOrders {
  const tuning = PLAN_TUNING[plan];
  const holdHome = posture === 'defend' || posture === 'prepare';
  const flank = flankSeat && posture !== 'harass' && flankRaidsIn(posture, evidence);
  const raidsAllowed = posture === 'harass' || flank;
  return {
    plan,
    posture,
    // A defensive army too big to keep home lands from parity (DEFENSIVE_SEA_ARMY_MEN).
    launchRatio: holdHome ? null : evidence.includes('armyOutgrown') ? WHOLE : tuning.launchRatio,
    assaultPrice: tuning.assaultPrice,
    waveMen: tuning.waveMen,
    holdHome,
    raidsAllowed,
    raidCadence: tuning.raidCadence,
    raidsRecalled: !raidsAllowed && !(flankSeat && !evidence.includes('outmatched')),
    hold: holdsIn(plan, posture, evidence) ? HOLD_TUNING[plan] : null,
    floorShare: holdHome ? shareTimes(tuning.floorShare, HOLD_FLOOR_SHARE) : tuning.floorShare,
    callUp: tuning.callUp,
    draftCapShare: tuning.draftCapShare,
    towerWantDivisorPct: tuning.towerWantDivisorPct,
    callsGatherers: posture === 'prepare' && evidence.includes('forecastThreat'),
  };
}

/** Whether `plan` holds an area in `posture`: never while a forecast attack keeps the army home, nor while a
 *  clearly stronger enemy does unless the area comes above all ({@link HoldAim}). A raid on the settlement
 *  alone leaves a hold out there: the home defence takes the men at home. Every plan holds while it builds
 *  up, which on a map won by holding is building up for the hold; a defensive plan never while it
 *  harasses. */
function holdsIn(plan: MilitaryPlan, posture: MilitaryPosture, evidence: readonly MilitaryRule[]): boolean {
  switch (posture) {
    case 'defend':
      return !evidence.includes('outmatched') || evidence.includes('holdAimed');
    case 'prepare':
      return !evidence.includes('forecastThreat');
    case 'harass':
      return plan !== 'defensive';
    case 'attack':
      return true;
  }
}

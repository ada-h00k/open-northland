import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Age,
  ASSISTANT_EXPERIENCE_LIMIT_MAX,
  AssistantExperienceLimit,
  type AssistantGrantGroup,
  AssistantRecruit,
  addPerson,
  Building,
  Carrying,
  DEFAULT_ASSISTANT_EXPERIENCE_LIMIT,
  Equipment,
  type EquipmentSlot,
  EquipOrder,
  Female,
  MISC_EQUIP_SLOTS,
  MoveGoal,
  OpenedStock,
  Owner,
  openedDegreeAt,
  PickupClaim,
  Position,
  SettlerProgress,
  Stance,
  Stockpile,
  setNeedsEnabled,
  setSettlerJob,
  UnreachableGoals,
  unitsAt,
} from '../../../src/components/index.js';
import { CIVILIST_JOB } from '../../../src/core/content-index/jobs.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  type Fixed,
  fx,
  nodeHxOfPosition,
  nodeHyOfPosition,
  playerCommand,
  Simulation,
} from '../../../src/index.js';
import type { NodeId } from '../../../src/nav/terrain/index.js';
import { packBag, spendSip } from '../../../src/systems/equipment/index.js';
import {
  EXPERIENCE_MASTERY_XP,
  FIGHT_EXPERIENCE_FULL_UNITS,
  FIGHT_EXPERIENCE_TYPE,
} from '../../../src/systems/progression/experience-counters.js';
import { defaultStance } from '../../../src/systems/readviews/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { makeHeroOf } from '../../fixtures/settler.js';
import { grassCellMap as grassMap } from '../../fixtures/terrain.js';

/**
 * The assistant's auto-equip: a granted good is fetched by settlers with a matching free slot, one
 * errand per settler, never more fetchers than store stock. Fixture goods: 8 = shoes / 10 = fur_boots
 * (boots), 11 = tool_wooden (+20%) / 12 = tool_iron (+70%) (tools), 13 = mead (misc); 1 = wood (not
 * wearable).
 */

const SHOES = 8;
const FUR_BOOTS = 10;
const TOOL_WOODEN = 11;
const TOOL_IRON = 12;
const MEAD = 13;
/** The fixture's plain food, which a soldier carries, and the provisions it forms with mead. */
const FOOD = 3;
const PROVISIONS = 30;
/** The dishes that become plain food once lifted, and the fixture's bakery, which shelves only its bread. */
const BREAD = 7;
const MEAT = 21;
const KITCHEN = 21;
/** The fixture's small healing potion, and a big one of the same effect this suite appends. */
const HEAL_SMALL = 16;
/** A company draught this suite appends. */
const BEER = 172;
/** A rage draught and a ranged soldier weapon this suite appends. */
const BREW = 61;
const TEST_BOW = 91;
const ARROW = 1;
/** A burning-shots good this suite appends, and its shots. */
const GREEK_FIRE = 62;
const GREEK_FIRE_SHOTS = 3;
/** An experience-raising good this suite appends. */
const PARCHMENT = 64;
/** The fixture woodcutter's wood track, and raw skill on it that reads 95 percent. */
const WOODCUTTER_WOOD_TRACK = 1;
const SKILL_XP_AT_95_PCT = 9_090;
/** The fixture's carrier, whose carrying trains a general track. */
const CARRIER_JOB = 36;
/** The priest's trade, appended by this suite. */
const PRIEST_JOB = 59;
const SCOUT_JOB = 27;
const SCOUT_TRACK = 90;
const FOOD_POTION = 14;
const STAMINA_POTION = 15;
const FOOD_AMULET = 23;
const STAMINA_AMULET = 24;
const STRENGTH_AMULET = 25;
/** Holds its bearer's hunger and fatigue still. */
const WANDERER_AMULET = 29;
const DEFENSE_AMULET = 26;
const CRIT_AMULET = 27;
const WOOD = 1;
const WOODCUTTER = 1;
/** The fixture's soldier trade (`soldier_unarmed`) - what `isFighterJob` reads off the job slug. */
const FIGHTER_JOB = 31;
/** The fixture's hero trade. */
const HERO_JOB = 45;
const VIKING = 1;
const HEADQUARTERS = 1;
/** Appended by this suite alone, out of the 10..19 band the shared fixture reserves for that. */
const MINT = 10;
const HUMAN_PLAYER = 0;
const RIVAL_PLAYER = 1;

/** Enough ticks for a stride beat (24) plus a fetch across the small map and the return leg. */
const ERRAND_TICKS = 600;
/** Stuck fetchers a reservation test parks, more than the one unit of stock it lays out. */
const STUCK_FETCHERS = 4;
/** A walk's end node, visual cell (46,3): past the goods search's reach of a pile at cell (2,3). */
const WALK_END_HX = 93;
const WALK_END_HY = 6;
/** Wooden tools left in store beside the iron ones: nobody holding iron swaps down to them. */
const SPARE_WOODEN = 2;

function freshSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(16, 6) });
  setNeedsEnabled(sim.world, false); // isolate the errands from the needs drives
  return sim;
}

function ownedSettler(sim: Simulation, x: number, y: number, player = HUMAN_PLAYER): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: WOODCUTTER,
    hunger: fx.fromInt(0),
    fatigue: fx.fromInt(0),
    piety: fx.fromInt(0),
    enjoyment: fx.fromInt(0),
  });
  sim.world.add(e, Owner, { player });
  return e;
}

/** A ground pile holding `amount` of `goodType` at visual cell (x,y), loose unless `player` claims it. */
function pileAt(
  sim: Simulation,
  x: number,
  y: number,
  goodType: number,
  amount: number,
  player?: number,
): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  sim.world.add(e, Stockpile, { amounts: new Map([[goodType, amount]]) });
  if (player !== undefined) sim.world.add(e, Owner, { player });
  return e;
}

/** The human seat's standing bakery at visual cell (x,y) with `loaves` on its shelf. */
function kitchenAt(sim: Simulation, x: number, y: number, loaves: number): Entity {
  const e = pileAt(sim, x, y, BREAD, loaves, HUMAN_PLAYER);
  sim.world.add(e, Building, standingHouse(sim.content, KITCHEN, VIKING));
  return e;
}

/** Make `e` a soldier the way the game does: the fighter trade and its default stance, DEFEND. */
function enlist(sim: Simulation, e: Entity): void {
  setSettlerJob(sim.world, e, FIGHTER_JOB);
  sim.world.add(e, Stance, { mode: defaultStance(sim.world, sim.content, e), anchorCell: null });
}

/** The node `e` stands on. */
function nodeOf(sim: Simulation, e: Entity): NodeId {
  const terrain = sim.terrain;
  if (terrain === undefined) throw new Error('mapped sim expected');
  const p = sim.world.get(e, Position);
  return terrain.nodeAtClamped(nodeHxOfPosition(p.x, p.y), nodeHyOfPosition(p.x, p.y));
}

/** A pile of one `goodType` unit already promised to another walker: the stock ledger counts it, no
 *  store search finds it. */
function promisedPileAt(sim: Simulation, x: number, y: number, goodType: number): void {
  const pile = pileAt(sim, x, y, goodType, 1);
  sim.world.add(sim.world.create(), PickupClaim, { source: pile, goodType, amount: 1 });
}

function wearBoots(sim: Simulation, e: Entity, goodType: number): void {
  sim.world.add(e, Equipment, {
    boots: { goodType, degreeOfUse: fx.fromInt(0) },
    tool: null,
    weapon: null,
    armor: null,
    misc: new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null),
  });
}

function wearTool(sim: Simulation, e: Entity, goodType: number, degreeOfUse: Fixed): void {
  sim.world.add(e, Equipment, {
    boots: null,
    tool: { goodType, degreeOfUse },
    weapon: null,
    armor: null,
    misc: new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null),
  });
}

/** Wooden tools held in stock or carried, rather than worn. */
function woodenToolsOutsideSlots(sim: Simulation): number {
  let held = 0;
  for (const e of sim.world.query(Stockpile))
    held += sim.world.get(e, Stockpile).amounts.get(TOOL_WOODEN) ?? 0;
  for (const e of sim.world.query(Carrying)) {
    const load = sim.world.get(e, Carrying);
    if (load.goodType === TOOL_WOODEN) held += load.amount;
  }
  return held;
}

/** A built headquarters at visual cell (x,y) that banks wood, so a hauler's load has somewhere to go. */
function headquartersAt(sim: Simulation, x: number, y: number): Entity {
  const hq = sim.world.create();
  sim.world.add(hq, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  sim.world.add(hq, Building, {
    ...standingHouse(sim.content, HEADQUARTERS, VIKING),
    built: fx.fromInt(1),
    level: 0,
  });
  sim.world.add(hq, Stockpile, { amounts: new Map([[WOOD, 0]]) });
  sim.world.add(hq, Owner, { player: HUMAN_PLAYER });
  return hq;
}

/** The goods of every unit in `e`'s bag, those a bundle holds in its stead. */
function bagUnits(sim: Simulation, e: Entity): number[] {
  const misc = sim.world.tryGet(e, Equipment)?.misc ?? [];
  return misc.flatMap((slot) => (slot === null ? [] : unitsAt(slot))).map((unit) => unit.goodType);
}

function grant(sim: Simulation, goodType: number, enabled = true, player = HUMAN_PLAYER, units = 1): void {
  sim.enqueueSetup({ kind: 'setAssistantGrant', player, goodType, enabled, units });
}

function setAudience(
  sim: Simulation,
  goodType: number,
  groups: readonly AssistantGrantGroup[],
  player = HUMAN_PLAYER,
): void {
  sim.enqueueSetup({ kind: 'setAssistantGrantAudience', player, goodType, groups });
}

function swordCounter(sim: Simulation, infinite: boolean): void {
  sim.enqueueSetup({
    kind: 'setAssistantCounter',
    player: HUMAN_PLAYER,
    counter: 'trainSword',
    value: 0,
    infinite,
  });
}

/** The shared fixture plus a company draught. */
function beerContent(): ContentSet {
  const base = testContent();
  return parseContentSet({
    ...base,
    goods: [
      ...base.goods,
      {
        typeId: BEER,
        id: 'beer',
        weight: 0,
        equip: { category: 'misc', wears: true, uses: 3, stopsToDrink: true, companyHoldSeconds: 600 },
      },
    ],
  });
}

function parchmentContent(): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected a good');
  const parchment = {
    ...sample,
    typeId: PARCHMENT,
    id: 'parchment',
    atomics: {},
    equip: { category: 'misc' as const, wears: true, uses: 100, experienceGainPct: 200 },
  };
  return { ...base, goods: [...base.goods, parchment] };
}

/** The shared fixture plus a rage draught; with `soldiersShoot`, the soldier trade fights with a bow. */
function brewContent(soldiersShoot = false): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  const axe = base.weapons[0];
  if (sample === undefined || axe === undefined) throw new Error('expected a good and a weapon');
  return {
    ...base,
    goods: [
      ...base.goods,
      {
        ...sample,
        typeId: BREW,
        id: 'test_rage_draught',
        atomics: {},
        equip: {
          category: 'misc',
          wears: true,
          uses: 2,
          rage: {
            seconds: 10,
            attackPacePct: 150,
            walkPacePct: 120,
            damageTakenPct: 50,
            spentSeconds: 4,
            spentAttackPacePct: 80,
            spentWalkPacePct: 60,
          },
        },
      },
    ],
    weapons: soldiersShoot
      ? [
          ...base.weapons,
          { ...axe, typeId: TEST_BOW, id: 'test_bow', jobType: FIGHTER_JOB, munitionType: ARROW },
        ]
      : base.weapons,
  };
}

/** {@link brewContent} plus a burning-shots good. */
function greekFireContent(soldiersShoot: boolean): ContentSet {
  const base = brewContent(soldiersShoot);
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected a good');
  return {
    ...base,
    goods: [
      ...base.goods,
      {
        ...sample,
        typeId: GREEK_FIRE,
        id: 'test_greek_fire',
        atomics: {},
        equip: { category: 'misc', wears: true, uses: GREEK_FIRE_SHOTS, burningShots: true },
      },
    ],
  };
}

/** The shared fixture plus a workplace that CONSUMES a wearable - the `work_coin_mint` shape, which
 *  strikes an amulet out of a pair of shoes, so its shoe slot is a reserve and not grantable stock. */
function mintContent(): ContentSet {
  const base = testContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        {
          typeId: MINT,
          id: 'coin_mint',
          kind: 'workplace',
          stock: [
            { goodType: SHOES, capacity: 10, input: false },
            { goodType: MEAD, capacity: 10, input: false },
          ],
          recipes: [
            { inputs: [{ goodType: SHOES, amount: 1 }], outputs: [{ goodType: MEAD, amount: 1 }], ticks: 20 },
          ],
        },
      ],
    }),
  );
}

/** A built mint holding `shoes` pairs on its INPUT slot. */
function mintAt(sim: Simulation, x: number, y: number, shoes: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  sim.world.add(e, Building, { ...standingHouse(sim.content, MINT, VIKING), built: fx.fromInt(1), level: 0 });
  sim.world.add(e, Stockpile, { amounts: new Map([[SHOES, shoes]]) });
  return e;
}

/** Step one tick at a time, recording the highest concurrent acquire-stage fetch count seen; `player`
 *  narrows the count to one side's errands. */
function runTrackingFetches(sim: Simulation, ticks: number, player?: number): number {
  let peak = 0;
  for (let i = 0; i < ticks; i++) {
    sim.run(1);
    let fetching = 0;
    for (const e of sim.world.query(EquipOrder)) {
      const order = sim.world.get(e, EquipOrder);
      if (order.stage !== 'acquire' || order.goodType === null) continue;
      if (player !== undefined && sim.world.tryGet(e, Owner)?.player !== player) continue;
      fetching++;
    }
    peak = Math.max(peak, fetching);
  }
  return peak;
}

describe('setAssistantGrant - the per-player grant list', () => {
  it('keeps the two units chosen for a good while its grant is off, until one is chosen', () => {
    const sim = freshSim();
    grant(sim, FOOD, true, HUMAN_PLAYER, 2);
    for (const enabled of [false, true]) {
      sim.enqueueSetup({ kind: 'setAssistantGrant', player: HUMAN_PLAYER, goodType: FOOD, enabled });
      sim.step();
      expect(sim.assistantGrants(HUMAN_PLAYER)).toEqual(enabled ? [FOOD] : []);
      expect(sim.assistantPairGrants(HUMAN_PLAYER)).toEqual([FOOD]);
    }
    grant(sim, FOOD);
    sim.step();
    expect(sim.assistantPairGrants(HUMAN_PLAYER)).toEqual([]);
  });

  it('refuses a non-wearable good and an out-of-range player', () => {
    const sim = freshSim();
    grant(sim, WOOD);
    sim.enqueueSetup({ kind: 'setAssistantGrant', player: 99, goodType: SHOES, enabled: true });
    sim.run(1);
    expect(sim.assistantGrants(HUMAN_PLAYER)).toEqual([]);
    expect(sim.assistantGrants(99)).toEqual([]);
  });

  it('hands out a good in reach while a better one lies in the forbidden zone', () => {
    const sim = freshSim();
    const e = ownedSettler(sim, 2, 3);
    pileAt(sim, 12, 3, TOOL_IRON, 1);
    pileAt(sim, 5, 3, SHOES, 1);
    grant(sim, TOOL_IRON);
    grant(sim, SHOES);
    sim.enqueue(
      playerCommand(HUMAN_PLAYER, {
        kind: 'paintForbiddenZone',
        player: HUMAN_PLAYER,
        stamps: [{ x: 24, y: 6 }],
        radius: 4,
        shape: 'circle',
        closed: true,
      }),
    );
    sim.run(ERRAND_TICKS);
    const worn = sim.world.tryGet(e, Equipment);
    expect(worn?.boots?.goodType).toBe(SHOES);
    expect(worn?.tool ?? null).toBeNull();
  });
});

describe('assistant auto-equip - dispatch and reservation', () => {
  it('dresses a settler with a free slot from a reachable pile, unprompted', () => {
    const sim = freshSim();
    const settler = ownedSettler(sim, 2, 2);
    pileAt(sim, 12, 2, SHOES, 1);
    grant(sim, SHOES);

    sim.run(ERRAND_TICKS);

    expect(sim.world.get(settler, Equipment).boots?.goodType).toBe(SHOES);
    expect(sim.world.has(settler, EquipOrder)).toBe(false); // the errand completed and released
  });

  it('never sends two settlers after the last unit', () => {
    const sim = freshSim();
    const first = ownedSettler(sim, 2, 2);
    const second = ownedSettler(sim, 2, 4);
    pileAt(sim, 12, 2, SHOES, 1);
    grant(sim, SHOES);

    const peak = runTrackingFetches(sim, ERRAND_TICKS);

    expect(peak).toBe(1); // one pair, so at most one fetcher underway at any tick
    const shod = [first, second].filter((e) => sim.world.tryGet(e, Equipment)?.boots?.goodType === SHOES);
    expect(shod).toHaveLength(1);
  });

  it("budgets each granting player against its own stores, never a rival's", () => {
    // Both sides grant shoes and own one pair each. The budget is per player, so this side may have one
    // fetcher underway, not two off the pooled total - which its own `nearestStoreHolding` scan cannot
    // catch, the second fetcher reaching an already emptied pile.
    const sim = freshSim();
    const first = ownedSettler(sim, 2, 2);
    const second = ownedSettler(sim, 2, 4);
    const rival = ownedSettler(sim, 4, 2, RIVAL_PLAYER);
    pileAt(sim, 12, 2, SHOES, 1, HUMAN_PLAYER);
    pileAt(sim, 12, 4, SHOES, 1, RIVAL_PLAYER);
    grant(sim, SHOES);
    grant(sim, SHOES, true, RIVAL_PLAYER);

    const peak = runTrackingFetches(sim, ERRAND_TICKS, HUMAN_PLAYER);

    expect(peak).toBe(1);
    const shod = [first, second].filter((e) => sim.world.tryGet(e, Equipment)?.boots?.goodType === SHOES);
    expect(shod).toHaveLength(1);
    expect(sim.world.tryGet(rival, Equipment)?.boots?.goodType).toBe(SHOES);
  });

  it("never counts a workshop's input reserve toward the grant budget", () => {
    // The budget is a reservation bound, so it has to count only what a settler could actually lift.
    // One loose pair plus three locked in the mint's shoe slot must dispatch ONE fetcher, not four.
    // The per-settler `nearestStoreHolding` scan cannot catch this on its own: each of the four would
    // find the loose pile and set out, and three would come home to an empty tile.
    const sim = new Simulation({ seed: 1, content: mintContent(), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const settlers = [2, 3, 4, 5].map((y) => ownedSettler(sim, 2, y));
    pileAt(sim, 12, 2, SHOES, 1);
    mintAt(sim, 12, 4, 3); // the pairs it strikes amulets out of - not the assistant's to hand out
    grant(sim, SHOES);

    const peak = runTrackingFetches(sim, ERRAND_TICKS);

    expect(peak).toBe(1);
    const shod = settlers.filter((e) => sim.world.tryGet(e, Equipment)?.boots?.goodType === SHOES);
    expect(shod).toHaveLength(1);
  });

  it('fills empty slots only and hands out one draught per settler', () => {
    const sim = freshSim();
    const booted = ownedSettler(sim, 2, 2);
    wearBoots(sim, booted, FUR_BOOTS);
    pileAt(sim, 12, 2, SHOES, 2);
    pileAt(sim, 12, 4, MEAD, 3);
    grant(sim, SHOES);
    grant(sim, MEAD);

    sim.run(2 * ERRAND_TICKS);

    const eq = sim.world.get(booted, Equipment);
    expect(eq.boots?.goodType).toBe(FUR_BOOTS); // never swapped by the assistant
    expect(eq.misc.filter((s) => s?.goodType === MEAD)).toHaveLength(1); // one bottle, not four
  });

  it("sends no bearer of the wanderer's amulet for mead, whose bars it holds still", () => {
    const sim = freshSim();
    const bearer = ownedSettler(sim, 2, 2);
    const other = ownedSettler(sim, 2, 4);
    wearBoots(sim, bearer, FUR_BOOTS);
    sim.world.mut(bearer, Equipment).misc = [
      { goodType: WANDERER_AMULET, degreeOfUse: fx.fromInt(0) },
      null,
      null,
      null,
    ];
    pileAt(sim, 12, 2, MEAD, 3);
    grant(sim, MEAD);

    sim.run(2 * ERRAND_TICKS);

    const meads = (e: Entity): number =>
      sim.world.get(e, Equipment).misc.filter((s) => s?.goodType === MEAD).length;
    expect(meads(bearer)).toBe(0);
    expect(meads(other)).toBe(1);
  });

  it('with the upgrade switch on, swaps a weaker tool for a granted better one, never a stronger tool', () => {
    const sim = freshSim();
    const worn = ownedSettler(sim, 2, 2);
    const fresh = ownedSettler(sim, 2, 3);
    const strong = ownedSettler(sim, 2, 4);
    wearTool(sim, worn, TOOL_WOODEN, fx.div(fx.fromInt(1), fx.fromInt(4)));
    wearTool(sim, fresh, TOOL_WOODEN, fx.fromInt(0));
    wearTool(sim, strong, TOOL_IRON, fx.fromInt(0));
    pileAt(sim, 12, 2, TOOL_IRON, 2, HUMAN_PLAYER);
    pileAt(sim, 12, 4, TOOL_WOODEN, SPARE_WOODEN, HUMAN_PLAYER); // in reach of the iron holder too
    grant(sim, TOOL_WOODEN);
    grant(sim, TOOL_IRON);

    sim.run(ERRAND_TICKS);
    expect(sim.world.get(worn, Equipment).tool?.goodType).toBe(TOOL_WOODEN); // switch off: kept

    sim.enqueueSetup({ kind: 'setAssistantUpgradeTools', player: HUMAN_PLAYER, enabled: true });
    sim.run(2 * ERRAND_TICKS);

    for (const e of [worn, fresh, strong]) expect(sim.world.get(e, Equipment).tool?.goodType).toBe(TOOL_IRON);
    // Both tools taken off survive off the back, the part-used one with its wear.
    expect(woodenToolsOutsideSlots(sim)).toBe(SPARE_WOODEN + 2);
    const wear = [
      ...[...sim.world.query(OpenedStock)].map((e) => openedDegreeAt(sim.world, e, TOOL_WOODEN)),
      ...[...sim.world.query(Carrying)].map((e) => sim.world.get(e, Carrying).degreeOfUse),
    ].filter((degree) => degree !== undefined);
    expect(wear).toEqual([fx.div(fx.fromInt(1), fx.fromInt(4))]);
  });

  it('stops dispatching the moment the grant is revoked; an underway errand still finishes', () => {
    const sim = freshSim();
    const dressed = ownedSettler(sim, 2, 2);
    const late = ownedSettler(sim, 2, 4);
    pileAt(sim, 12, 2, SHOES, 2);
    grant(sim, SHOES);

    // Run until exactly one fetch errand is underway, then revoke the grant mid-walk.
    let dispatched = 0;
    for (let i = 0; i < ERRAND_TICKS && dispatched === 0; i++) {
      sim.run(1);
      dispatched = [...sim.world.query(EquipOrder)].length;
    }
    expect(dispatched).toBe(1);
    grant(sim, SHOES, false);
    sim.run(2 * ERRAND_TICKS);

    const shod = [dressed, late].filter((e) => sim.world.tryGet(e, Equipment)?.boots?.goodType === SHOES);
    expect(shod).toHaveLength(1); // the underway fetch completed, nobody new was sent
  });

  it('books a loaded hauler, who delivers his load before fetching the gear', () => {
    const sim = freshSim();
    const hq = headquartersAt(sim, 6, 3);
    const settler = ownedSettler(sim, 2, 2);
    sim.world.add(settler, Carrying, { goodType: WOOD, amount: 1 });
    pileAt(sim, 12, 2, SHOES, 1);
    grant(sim, SHOES);

    // A porter is never idle between loads, so waiting for free hands at the dispatch beat would leave
    // him barefoot for good: the booking lands while he carries, and the load still reaches the store.
    let orderWithLoad = false;
    for (let i = 0; i < 2 * ERRAND_TICKS; i++) {
      sim.run(1);
      if (sim.world.has(settler, EquipOrder) && sim.world.has(settler, Carrying)) orderWithLoad = true;
    }
    expect(orderWithLoad).toBe(true);
    expect(sim.world.get(hq, Stockpile).amounts.get(WOOD) ?? 0).toBe(1);
    expect(sim.world.get(settler, Equipment).boots?.goodType).toBe(SHOES);
  });

  it('dresses a soldier in his default DEFEND stance and walks him back to his post', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    const post = nodeOf(sim, soldier);
    pileAt(sim, 12, 2, STRENGTH_AMULET, 1);
    grant(sim, STRENGTH_AMULET);
    setAudience(sim, STRENGTH_AMULET, ['soldiers']);

    sim.run(ERRAND_TICKS);

    expect(sim.world.get(soldier, Equipment).misc[0]?.goodType).toBe(STRENGTH_AMULET);
    expect(sim.world.has(soldier, EquipOrder)).toBe(false);
    expect(nodeOf(sim, soldier)).toBe(post);
  });

  it('leaves a booked recruit owed his weapon to the arming pass, and dresses him once he is armed', () => {
    const sim = freshSim();
    const recruit = ownedSettler(sim, 2, 2);
    enlist(sim, recruit);
    sim.world.add(recruit, AssistantRecruit, { intent: 'trainSword', armed: false, barracks: recruit });
    swordCounter(sim, true); // keeps the booking past the release sweep
    pileAt(sim, 12, 2, SHOES, 1);
    grant(sim, SHOES);

    sim.run(ERRAND_TICKS);
    expect(sim.world.tryGet(recruit, Equipment)?.boots ?? null).toBeNull();
    expect(sim.world.has(recruit, EquipOrder)).toBe(false);

    // Paid: with no armour in reach the arming pass settles the booking, and the grant lands.
    swordCounter(sim, false); // and no counter books the bare man again
    sim.world.mut(recruit, AssistantRecruit).armed = true;
    sim.run(ERRAND_TICKS);
    expect(sim.world.get(recruit, Equipment).boots?.goodType).toBe(SHOES);
  });

  it('fetches every owed grant in one outing before the single walk back', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    const post = nodeOf(sim, soldier);
    pileAt(sim, 12, 2, SHOES, 1);
    pileAt(sim, 12, 3, MEAD, 1);
    pileAt(sim, 12, 4, STRENGTH_AMULET, 1);
    grant(sim, SHOES);
    grant(sim, MEAD);
    grant(sim, STRENGTH_AMULET);

    // One errand, alive from the first fetch to the arrival back at the post, fetches all three.
    const fetched = new Set<number>();
    let errands = 0;
    let holding = false;
    for (let tick = 0; tick < 2 * ERRAND_TICKS; tick++) {
      sim.run(1);
      const order = sim.world.tryGet(soldier, EquipOrder);
      if (order !== undefined && !holding) errands++;
      holding = order !== undefined;
      if (order?.goodType != null) fetched.add(order.goodType);
    }

    expect(errands).toBe(1);
    expect([...fetched].sort((a, b) => a - b)).toEqual([SHOES, MEAD, STRENGTH_AMULET]);
    const eq = sim.world.get(soldier, Equipment);
    expect(eq.boots?.goodType).toBe(SHOES);
    expect(bagUnits(sim, soldier).sort((a, b) => a - b)).toEqual([MEAD, STRENGTH_AMULET]);
    expect(nodeOf(sim, soldier)).toBe(post);
  });

  it('walks back with what he has when the rest of his owed stock is out of reach', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    const post = nodeOf(sim, soldier);
    // More owed goods than a pass has store searches, all of them counted and none of them findable.
    const promised = [
      MEAD,
      FOOD_POTION,
      STAMINA_POTION,
      HEAL_SMALL,
      FOOD_AMULET,
      STAMINA_AMULET,
      STRENGTH_AMULET,
      DEFENSE_AMULET,
      CRIT_AMULET,
    ];
    promised.forEach((good, i) => {
      promisedPileAt(sim, 14, i % 6, good);
    });
    pileAt(sim, 12, 2, SHOES, 1);
    for (const good of [SHOES, ...promised]) grant(sim, good);
    // Another man's own equip order, which a soldier stuck at the store would starve of store searches.
    const worker = ownedSettler(sim, 3, 5);
    wearBoots(sim, worker, SHOES);
    pileAt(sim, 2, 5, FUR_BOOTS, 1);

    sim.run(ERRAND_TICKS);
    sim.enqueueSetup({ kind: 'equipGood', entity: worker, group: 'boots', slot: 0, goodType: FUR_BOOTS });
    sim.run(ERRAND_TICKS);

    expect(sim.world.get(soldier, Equipment).boots?.goodType).toBe(SHOES);
    expect(sim.world.has(soldier, EquipOrder)).toBe(false);
    expect(nodeOf(sim, soldier)).toBe(post);
    expect(sim.world.get(worker, Equipment).boots?.goodType).toBe(FUR_BOOTS);
  });

  it('walks back when the owed stock in his reach lies where he cannot get to, more of it than a pass searches', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    const post = nodeOf(sim, soldier);
    // Every owed good in one pile his reach takes in but his route never got to: each search finds it
    // and turns it down, and there are more goods than a pass has searches.
    const walledOff = [
      MEAD,
      FOOD_POTION,
      STAMINA_POTION,
      HEAL_SMALL,
      FOOD_AMULET,
      STAMINA_AMULET,
      STRENGTH_AMULET,
      DEFENSE_AMULET,
      CRIT_AMULET,
    ];
    const pile = sim.world.create();
    sim.world.add(pile, Position, { x: fx.fromInt(14), y: fx.fromInt(4) });
    sim.world.add(pile, Stockpile, { amounts: new Map(walledOff.map((good) => [good, 1])) });
    sim.world.add(soldier, UnreachableGoals, {
      entries: [{ cell: nodeOf(sim, pile), until: Number.MAX_SAFE_INTEGER }],
    });
    pileAt(sim, 12, 2, SHOES, 1);
    for (const good of [SHOES, ...walledOff]) grant(sim, good);
    // The soldier's alone, so the worker below takes none of them.
    for (const good of walledOff) setAudience(sim, good, ['soldiers']);
    const worker = ownedSettler(sim, 3, 5);
    wearBoots(sim, worker, SHOES);
    pileAt(sim, 2, 5, FUR_BOOTS, 1);

    sim.run(ERRAND_TICKS);
    sim.enqueueSetup({ kind: 'equipGood', entity: worker, group: 'boots', slot: 0, goodType: FUR_BOOTS });
    sim.run(ERRAND_TICKS);

    expect(sim.world.get(soldier, Equipment).boots?.goodType).toBe(SHOES);
    expect(sim.world.has(soldier, EquipOrder)).toBe(false);
    expect(nodeOf(sim, soldier)).toBe(post);
    expect(sim.world.get(worker, Equipment).boots?.goodType).toBe(FUR_BOOTS);
  });

  it('frozen errands of jobless settlers hold no reservation', () => {
    const sim = freshSim();
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    // Stuck fetchers past the one unit of stock: jobless (the ladder never plans one), each frozen on
    // an acquire-stage errand for the same good the live settler needs.
    for (let i = 0; i < STUCK_FETCHERS; i++) {
      const stuck = ownedSettler(sim, 4 + i, 4);
      setSettlerJob(sim.world, stuck, null);
      sim.world.add(stuck, EquipOrder, {
        group: 'boots',
        slot: 0,
        goodType: SHOES,
        returnTo: terrain.nodeAtClamped(0, 0),
        stage: 'acquire',
        issuer: 'assistant-grant',
        queued: [],
      });
    }
    const live = ownedSettler(sim, 2, 2);
    pileAt(sim, 12, 2, SHOES, 1);
    grant(sim, SHOES);

    sim.run(ERRAND_TICKS);

    expect(sim.world.get(live, Equipment).boots?.goodType).toBe(SHOES);
  });

  it('hands a parchment to fighters, civilians and the trades that learn, not to a scout', () => {
    const base = parchmentContent();
    const sample = base.jobExperience[0];
    if (sample === undefined) throw new Error('expected a track');
    const scoutTrack = {
      ...sample,
      typeId: SCOUT_TRACK,
      id: 'scout_general',
      jobType: SCOUT_JOB,
      goodTypes: [],
    };
    const content = { ...base, jobExperience: [...base.jobExperience, scoutTrack] };
    const sim = new Simulation({ seed: 1, content, map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const fighter = ownedSettler(sim, 2, 2);
    enlist(sim, fighter);
    const carrier = ownedSettler(sim, 2, 3);
    setSettlerJob(sim.world, carrier, CARRIER_JOB);
    const civilian = ownedSettler(sim, 2, 4);
    setSettlerJob(sim.world, civilian, CIVILIST_JOB);
    const woodcutter = ownedSettler(sim, 2, 5);
    const scout = ownedSettler(sim, 2, 1);
    setSettlerJob(sim.world, scout, SCOUT_JOB);
    pileAt(sim, 12, 2, PARCHMENT, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, PARCHMENT);
    grant(sim, MEAD);

    sim.run(6 * ERRAND_TICKS);

    const carried = (e: Entity): number[] => bagUnits(sim, e).sort((a, b) => a - b);
    for (const e of [fighter, carrier, civilian, woodcutter]) expect(carried(e)).toEqual([MEAD, PARCHMENT]);
    expect(carried(scout)).toEqual([MEAD]);
  });

  it('hands a fighter his parchment after the rest, and none to one with full fight experience', () => {
    const sim = new Simulation({ seed: 1, content: parchmentContent(), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const veteran = ownedSettler(sim, 2, 2);
    enlist(sim, veteran);
    sim.world
      .mut(veteran, SettlerProgress)
      .experience.set(FIGHT_EXPERIENCE_TYPE.PERSONAL, FIGHT_EXPERIENCE_FULL_UNITS);
    const recruit = ownedSettler(sim, 2, 4);
    enlist(sim, recruit);
    pileAt(sim, 12, 2, PARCHMENT, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, PARCHMENT);
    grant(sim, MEAD);

    sim.run(6 * ERRAND_TICKS);

    const carried = (e: Entity): number[] => bagUnits(sim, e);
    expect(carried(veteran)).toEqual([MEAD]);
    expect(carried(recruit)).toEqual([MEAD, PARCHMENT]);
  });

  it("hands no parchment past the player's experience limit, and to a master craftsman until he sets one", () => {
    const sim = new Simulation({ seed: 1, content: parchmentContent(), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const novice = ownedSettler(sim, 2, 2);
    const skilled = ownedSettler(sim, 2, 4);
    sim.world.mut(skilled, SettlerProgress).skill = new Map([[WOODCUTTER_WOOD_TRACK, SKILL_XP_AT_95_PCT]]);
    pileAt(sim, 12, 2, PARCHMENT, 5);
    grant(sim, PARCHMENT);
    const limit = (percent: number): void => {
      sim.enqueueSetup({ kind: 'setAssistantExperienceLimit', player: HUMAN_PLAYER, percent });
    };
    const carries = (e: Entity): boolean =>
      sim.world.tryGet(e, Equipment)?.misc.some((slot) => slot?.goodType === PARCHMENT) === true;

    limit(90);
    sim.run(2 * ERRAND_TICKS);
    expect(sim.assistantExperienceLimit(HUMAN_PLAYER)).toBe(90);
    expect([carries(novice), carries(skilled)]).toEqual([true, false]);

    limit(DEFAULT_ASSISTANT_EXPERIENCE_LIMIT);
    sim.world.mut(skilled, SettlerProgress).skill = new Map([[WOODCUTTER_WOOD_TRACK, EXPERIENCE_MASTERY_XP]]);
    sim.run(2 * ERRAND_TICKS);
    expect(carries(skilled)).toBe(true);

    limit(ASSISTANT_EXPERIENCE_LIMIT_MAX + 50);
    sim.step();
    expect(sim.assistantExperienceLimit(HUMAN_PLAYER)).toBe(ASSISTANT_EXPERIENCE_LIMIT_MAX);
    limit(DEFAULT_ASSISTANT_EXPERIENCE_LIMIT);
    sim.step();
    expect([...sim.world.query(AssistantExperienceLimit)]).toEqual([]);
  });

  it('hands no tool to a priest, whose work makes no goods, but a parchment', () => {
    const base = parchmentContent();
    const content = parseContentSet(
      withLooks({
        ...base,
        jobs: [...base.jobs, { typeId: PRIEST_JOB, id: 'priest', baseJob: CIVILIST_JOB }],
        jobExperience: [
          ...base.jobExperience,
          {
            typeId: 79,
            id: 'priest_general',
            name: 'priest general',
            jobType: PRIEST_JOB,
            experienceFactor: 100,
          },
        ],
      }),
    );
    const sim = new Simulation({ seed: 1, content, map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const priest = ownedSettler(sim, 2, 2);
    setSettlerJob(sim.world, priest, PRIEST_JOB);
    const goods = [PARCHMENT, TOOL_IRON, SHOES];
    for (const [i, good] of goods.entries()) {
      pileAt(sim, 12, 1 + i, good, 5);
      grant(sim, good);
    }

    sim.run(3 * ERRAND_TICKS);

    const { boots, tool, misc } = sim.world.get(priest, Equipment);
    expect(boots?.goodType).toBe(SHOES);
    expect(tool).toBeNull();
    expect(misc.flatMap((slot) => (slot === null ? [] : [slot.goodType]))).toEqual([PARCHMENT]);
  });

  it('hands a rage draught to a soldier who fights hand to hand, never to a worker or a civilian', () => {
    const sim = new Simulation({ seed: 1, content: brewContent(), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const fighter = ownedSettler(sim, 2, 2);
    enlist(sim, fighter);
    const woodcutter = ownedSettler(sim, 2, 4);
    const civilian = ownedSettler(sim, 2, 5);
    setSettlerJob(sim.world, civilian, CIVILIST_JOB);
    pileAt(sim, 12, 2, BREW, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, BREW);
    grant(sim, MEAD);

    sim.run(4 * ERRAND_TICKS);

    const carried = (e: Entity): number[] => bagUnits(sim, e).sort((a, b) => a - b);
    expect(carried(fighter)).toEqual([MEAD, BREW]);
    expect(carried(woodcutter)).toEqual([MEAD]);
    expect(carried(civilian)).toEqual([MEAD]);
  });

  it('hands no rage draught to a soldier armed at range', () => {
    const sim = new Simulation({ seed: 1, content: brewContent(true), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const archer = ownedSettler(sim, 2, 2);
    enlist(sim, archer);
    pileAt(sim, 12, 2, BREW, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, BREW);
    grant(sim, MEAD);

    sim.run(4 * ERRAND_TICKS);

    expect(bagUnits(sim, archer)).toEqual([MEAD]);
  });

  it('hands Greek fire to a soldier armed at range, never to a worker', () => {
    const sim = new Simulation({ seed: 1, content: greekFireContent(true), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const archer = ownedSettler(sim, 2, 2);
    enlist(sim, archer);
    const woodcutter = ownedSettler(sim, 2, 4);
    pileAt(sim, 12, 2, GREEK_FIRE, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, GREEK_FIRE);
    grant(sim, MEAD);

    sim.run(4 * ERRAND_TICKS);

    const carried = (e: Entity): number[] => bagUnits(sim, e).sort((a, b) => a - b);
    expect(carried(archer)).toEqual([MEAD, GREEK_FIRE]);
    expect(carried(woodcutter)).toEqual([MEAD]);
  });

  it('hands no Greek fire to a soldier who fights hand to hand', () => {
    const sim = new Simulation({ seed: 1, content: greekFireContent(false), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const swordsman = ownedSettler(sim, 2, 2);
    enlist(sim, swordsman);
    pileAt(sim, 12, 2, GREEK_FIRE, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, GREEK_FIRE);
    grant(sim, MEAD);

    sim.run(4 * ERRAND_TICKS);

    expect(bagUnits(sim, swordsman)).toEqual([MEAD]);
  });

  it('hands each group only the goods it receives: civilians, workers and soldiers apart', () => {
    const sim = freshSim();
    const fighter = ownedSettler(sim, 2, 1);
    setSettlerJob(sim.world, fighter, FIGHTER_JOB);
    const woodcutter = ownedSettler(sim, 2, 3);
    const civilian = ownedSettler(sim, 2, 5);
    setSettlerJob(sim.world, civilian, CIVILIST_JOB);
    pileAt(sim, 12, 1, MEAD, 5);
    pileAt(sim, 12, 3, STRENGTH_AMULET, 5);
    pileAt(sim, 12, 5, DEFENSE_AMULET, 5);
    for (const good of [MEAD, STRENGTH_AMULET, DEFENSE_AMULET]) grant(sim, good);
    setAudience(sim, MEAD, ['civilians']);
    setAudience(sim, STRENGTH_AMULET, ['workers']);
    setAudience(sim, DEFENSE_AMULET, ['workers', 'soldiers']);

    sim.run(4 * ERRAND_TICKS);

    const carried = (e: Entity): number[] => bagUnits(sim, e).sort((a, b) => a - b);
    expect(carried(civilian)).toEqual([MEAD]);
    expect(carried(woodcutter)).toEqual([STRENGTH_AMULET, DEFENSE_AMULET]);
    expect(carried(fighter)).toEqual([DEFENSE_AMULET]);
  });

  it('sends no soldier for a company draught', () => {
    const sim = new Simulation({ seed: 1, content: beerContent(), map: grassMap(16, 6) });
    setNeedsEnabled(sim.world, false);
    const civilian = ownedSettler(sim, 2, 2);
    const soldier = ownedSettler(sim, 2, 4);
    enlist(sim, soldier);
    pileAt(sim, 12, 2, BEER, 2);
    grant(sim, BEER);

    sim.run(3 * ERRAND_TICKS);

    const mugs = (e: Entity): number =>
      (sim.world.tryGet(e, Equipment)?.misc ?? []).filter((s) => s?.goodType === BEER).length;
    expect(mugs(civilian)).toBe(1);
    expect(mugs(soldier)).toBe(0);
  });

  it('hands nothing to a woman, a child or a hero', () => {
    const sim = freshSim();
    const woman = ownedSettler(sim, 2, 2);
    setSettlerJob(sim.world, woman, CIVILIST_JOB);
    sim.world.add(woman, Female, { female: true });
    const child = ownedSettler(sim, 2, 3);
    setSettlerJob(sim.world, child, CIVILIST_JOB);
    sim.world.add(child, Age, { ticks: 0, asOf: null, stage: 'child' });
    const hero = ownedSettler(sim, 2, 4);
    makeHeroOf(sim.world, sim.content, hero, HERO_JOB);
    const man = ownedSettler(sim, 2, 5);
    pileAt(sim, 12, 2, SHOES, 5);
    pileAt(sim, 12, 4, MEAD, 5);
    grant(sim, SHOES);
    grant(sim, MEAD);

    sim.run(2 * ERRAND_TICKS); // short of the childhood, so the boy is still a child at the end

    expect(sim.world.get(man, Equipment).boots?.goodType).toBe(SHOES);
    expect(sim.world.has(child, Age)).toBe(true);

    for (const [who, e] of Object.entries({ woman, child, hero })) {
      expect(sim.world.has(e, EquipOrder), who).toBe(false);
      expect(sim.world.tryGet(e, Equipment)?.boots ?? null, who).toBeNull();
    }
  });

  it('books no empty-handed walker passing a store, whose errand would start beyond its reach', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(64, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    setNeedsEnabled(sim.world, false);
    sim.enqueueSetup({ kind: 'setSignpostNavigation', enabled: true });
    sim.step();
    // The walk sets out beside the pair and ends past the goods search's reach of it. An errand booked on
    // the way would start at the walk's end, fail there and walk him back to where it was booked.
    const walker = ownedSettler(sim, 8, 3);
    pileAt(sim, 2, 3, SHOES, 1);
    grant(sim, SHOES);
    const walkEnd = terrain.nodeAt(WALK_END_HX, WALK_END_HY);
    sim.world.add(walker, MoveGoal, { cell: walkEnd });

    sim.run(8 * ERRAND_TICKS);

    expect(nodeOf(sim, walker)).toBe(walkEnd);
    expect(sim.world.tryGet(walker, Equipment)?.boots ?? null).toBeNull();
  });

  it('sends a soldier for food before mead, which he packs as provisions and is sent for neither again, and no worker for food', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    const worker = ownedSettler(sim, 2, 4);
    const food = pileAt(sim, 12, 1, FOOD, 3);
    const mead = pileAt(sim, 12, 2, MEAD, 3);
    grant(sim, MEAD);
    grant(sim, FOOD);
    while (!sim.world.has(soldier, EquipOrder) && sim.tick < ERRAND_TICKS) sim.step();
    expect(sim.world.get(soldier, EquipOrder).goodType).toBe(FOOD);

    sim.run(3 * ERRAND_TICKS);
    const carried = (e: Entity): number[] =>
      (sim.world.tryGet(e, Equipment)?.misc ?? []).flatMap((slot) => (slot === null ? [] : [slot.goodType]));
    expect(carried(soldier)).toEqual([PROVISIONS]);
    expect(carried(worker)).toEqual([MEAD]); // food is a soldier's alone
    expect(sim.world.get(food, Stockpile).amounts.get(FOOD)).toBe(2);
    expect(sim.world.get(mead, Stockpile).amounts.get(MEAD)).toBe(1);
  });

  it('hands a soldier two of food while his player grants it in pairs, one outing for both, and one again after', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    const food = pileAt(sim, 12, 1, FOOD, 5);
    grant(sim, FOOD, true, HUMAN_PLAYER, 2);
    const meals = (): number =>
      (sim.world.tryGet(soldier, Equipment)?.misc ?? []).flatMap((slot) => slot?.holds ?? []).length;
    while (!sim.world.has(soldier, EquipOrder) && sim.tick < ERRAND_TICKS) sim.step();
    while (sim.world.has(soldier, EquipOrder) && sim.tick < 2 * ERRAND_TICKS) sim.step();
    expect(meals()).toBe(2);
    sim.run(ERRAND_TICKS);
    expect(sim.world.get(food, Stockpile).amounts.get(FOOD)).toBe(3);
    expect(sim.assistantPairGrants(HUMAN_PLAYER)).toEqual([FOOD]);

    // The second unit comes back once eaten, unless the player has gone down to one.
    spendSip(sim.world, ctxOf(sim), soldier, { slot: 0, goodType: FOOD });
    sim.run(2 * ERRAND_TICKS);
    expect(meals()).toBe(2);
    grant(sim, FOOD);
    sim.step();
    spendSip(sim.world, ctxOf(sim), soldier, { slot: 0, goodType: FOOD });
    sim.run(2 * ERRAND_TICKS);
    expect(meals()).toBe(1);
    expect(sim.assistantPairGrants(HUMAN_PLAYER)).toEqual([]);
    grant(sim, MEAD, true, HUMAN_PLAYER, 2); // no bundle has room for two
    sim.step();
    expect(sim.assistantPairGrants(HUMAN_PLAYER)).toEqual([]);
  });

  it('hands out bread off the bakery shelf and meat off the ground as food, one man for each unit', () => {
    const sim = freshSim();
    const soldiers = [1, 2, 3].map((y) => {
      const e = ownedSettler(sim, 2, y);
      enlist(sim, e);
      return e;
    });
    const kitchen = kitchenAt(sim, 12, 1, 1);
    pileAt(sim, 12, 4, MEAT, 1);
    pileAt(sim, 10, 4, MEAD, 3);
    grant(sim, MEAD);
    grant(sim, FOOD);

    let mostAfterFood = 0;
    for (let i = 0; i < 3 * ERRAND_TICKS; i++) {
      sim.step();
      const afterFood = soldiers.filter((e) => {
        const order = sim.world.tryGet(e, EquipOrder);
        return order?.goodType === FOOD && order.stage === 'acquire';
      });
      mostAfterFood = Math.max(mostAfterFood, afterFood.length);
    }
    const carried = soldiers.map((e) => bagUnits(sim, e).join());
    expect(carried.sort()).toEqual([`${MEAD}`, `${FOOD},${MEAD}`, `${FOOD},${MEAD}`]);
    expect(mostAfterFood).toBe(2); // the loaf and the meat count together, and hold one man each
    expect(sim.world.get(kitchen, Stockpile).amounts.get(BREAD)).toBe(0);
  });

  it('sends a soldier for meat where no other food lies', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    pileAt(sim, 12, 2, MEAT, 1);
    grant(sim, FOOD);

    sim.run(ERRAND_TICKS);
    expect(bagUnits(sim, soldier)).toEqual([FOOD]);
  });

  it('chains a loaf baked while a soldier is out for mead onto the same outing', () => {
    const sim = freshSim();
    const soldier = ownedSettler(sim, 2, 2);
    enlist(sim, soldier);
    pileAt(sim, 12, 4, MEAD, 1);
    const kitchen = kitchenAt(sim, 12, 1, 0);
    grant(sim, MEAD);
    grant(sim, FOOD);
    while (!sim.world.has(soldier, EquipOrder) && sim.tick < ERRAND_TICKS) sim.step();
    expect(sim.world.get(soldier, EquipOrder).goodType).toBe(MEAD);
    sim.world.mut(kitchen, Stockpile).amounts.set(BREAD, 1);

    while (sim.world.has(soldier, EquipOrder) && sim.tick < 2 * ERRAND_TICKS) sim.step();
    expect(sim.world.get(soldier, Equipment).misc[0]?.goodType).toBe(PROVISIONS); // home once, with both
  });

  it('sends a soldier with one free place for food and mead, one with mead in his last place for food, none with a full bag', () => {
    const sim = freshSim();
    const amulets = [FOOD_AMULET, STAMINA_AMULET, STRENGTH_AMULET];
    const soldierWith = (y: number, last: number | null): Entity => {
      const e = ownedSettler(sim, 2, y);
      enlist(sim, e);
      const misc = [...amulets, last].map((goodType) =>
        goodType === null ? null : { goodType, degreeOfUse: fx.fromInt(0) },
      );
      sim.world.add(e, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc });
      packBag(sim.world, ctxOf(sim), e);
      return e;
    };
    const oneFree = soldierWith(1, null);
    const withMead = soldierWith(2, MEAD);
    const full = soldierWith(3, DEFENSE_AMULET);
    const worker = ownedSettler(sim, 2, 4);
    sim.world.add(worker, Equipment, {
      boots: null,
      tool: null,
      weapon: null,
      armor: null,
      misc: [...amulets, MEAD].map((goodType) => ({ goodType, degreeOfUse: fx.fromInt(0) })),
    });
    pileAt(sim, 12, 1, FOOD, 3);
    pileAt(sim, 12, 2, MEAD, 3);
    grant(sim, MEAD);
    grant(sim, FOOD);

    sim.run(3 * ERRAND_TICKS);
    const carried = (e: Entity) => sim.world.get(e, Equipment).misc.map((slot) => slot?.goodType ?? null);
    expect(carried(oneFree)).toEqual([...amulets, PROVISIONS]);
    expect(carried(withMead)).toEqual([...amulets, PROVISIONS]);
    expect(carried(full)).toEqual([...amulets, DEFENSE_AMULET]);
    expect(carried(worker)).toEqual([...amulets, MEAD]); // food and provisions are a soldier's alone
    expect([...sim.world.query(Carrying)]).toEqual([]);
  });
});

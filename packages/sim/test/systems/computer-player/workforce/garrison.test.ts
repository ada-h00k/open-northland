import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { aiControlEntity, ComputerStrategy, type MilitaryRule } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { TOWER_GARRISON_ARCHERS } from '../../../../src/systems/ai-shared/military/defence/index.js';
import { ownedSettlers } from '../../../../src/systems/ai-shared/seat-roster.js';
import { SpareForce } from '../../../../src/systems/ai-shared/workforce/pool.js';
import { AI_PROFILES } from '../../../../src/systems/computer-player/difficulty.js';
import {
  type MilitaryOrders,
  militaryOrdersOf,
} from '../../../../src/systems/computer-player/strategy/military.js';
import {
  ARMY_FLOOR_LEAD_TICKS,
  ARMY_FLOOR_MIN,
  callsWorkers,
  claimArmyCore,
  claimArmyFloor,
  garrisonArms,
} from '../../../../src/systems/computer-player/workforce/garrison.js';
import type { SystemContext } from '../../../../src/systems/context.js';
import { placing } from '../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import {
  aiSim,
  armedContent,
  BARRACKS_TYPE,
  BOW,
  CIVILIST,
  collectModule,
  ctxOf,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  JOINERY_TYPE,
  makeAiSeat,
  placeHq,
  SEAT,
  SWORD,
  spawnMen,
  TOWER_TYPE,
  VIKING,
  WOOD,
} from '../support.js';

/** Idle men enough for the floor's smallest claim. */
const IDLE_MEN = 5;
/** A barracks clear of the headquarters. */
const BARRACKS_AT = { x: HQ_X + 10, y: HQ_Y };

/** Puts the seat's last posture review at defending on `evidence`. */
function standDefending(sim: Simulation, evidence: MilitaryRule[]): void {
  const carrier = aiControlEntity(sim.world, SEAT);
  const military = carrier === null ? undefined : sim.world.tryGet(carrier, ComputerStrategy)?.military;
  if (carrier === null || military === undefined) throw new Error('setup: no strategy');
  sim.world.mut(carrier, ComputerStrategy).military = {
    ...military,
    challenger: null,
    posture: 'defend',
    evidence,
  };
}

describe('the army floor before its lead', () => {
  /** A seat with a barracks, a sword in store and idle men, its deadline twice the floor's lead away. */
  function earlySeat(): { sim: Simulation; ctx: SystemContext } {
    const content = armedContent();
    const sim = aiSim(1, content);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HQ_TYPE, VIKING),
      x: HQ_X,
      y: HQ_Y,
      owner: SEAT,
      initialGoods: [{ good: SWORD, amount: 1 }],
    });
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BARRACKS_TYPE, VIKING),
      ...BARRACKS_AT,
      owner: SEAT,
    });
    sim.enqueueSetup({ kind: 'setPeaceTime', untilTick: 2 * ARMY_FLOOR_LEAD_TICKS, players: [SEAT] });
    spawnMen(sim, IDLE_MEN, CIVILIST);
    makeAiSeat(sim, SEAT);
    sim.step();
    return { sim, ctx: { ...ctxOf(sim, sim.tick), content } };
  }

  function claimed(sim: Simulation, ctx: SystemContext): number {
    const men = ownedSettlers(sim.world, SEAT);
    const arms = garrisonArms(sim.world, ctx, SEAT, AI_PROFILES.hard);
    return claimArmyFloor(sim.world, ctx, SEAT, new SpareForce(men), arms, AI_PROFILES.hard).men.length;
  }

  it('drafts nobody for a stronger enemy alone, and drafts against a raid', () => {
    const { sim, ctx } = earlySeat();
    standDefending(sim, ['outmatched']);
    expect(claimed(sim, ctx)).toBe(0);
    standDefending(sim, ['underAttack']);
    expect(claimed(sim, ctx)).toBeGreaterThan(0);
  });
});

describe('the draft of a seat with no weapon and no shop to make one', () => {
  it('drills no more bare-handed men than the smallest army floor where the map is won by holding ground', () => {
    const content = armedContent();
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(128, 32) });
    for (const [type, at] of [
      [HQ_TYPE, { x: HQ_X, y: HQ_Y }],
      [BARRACKS_TYPE, BARRACKS_AT],
    ] as const) {
      sim.enqueueSetup({
        kind: 'placeBuilding',
        ...placing(sim.content, type, VIKING),
        ...at,
        owner: SEAT,
      });
    }
    spawnMen(sim, 4 * ARMY_FLOOR_MIN, CIVILIST);
    makeAiSeat(sim, SEAT);
    sim.step();
    standDefending(sim, ['holdAimed']);
    const drills = collectModule
      .run(sim.world, { ...ctxOf(sim, sim.tick), content }, SEAT)
      .flatMap((c) => (c.kind === 'setAssistantCounter' && c.counter === 'trainSoldiers' ? [c.value] : []));
    expect(drills).toEqual([ARMY_FLOOR_MIN]);
  });
});

it('takes men off their posts until the peace ends, then only against a raid; a lower level always', () => {
  const PEACE_UNTIL = 100;
  const sim = aiSim();
  placeHq(sim);
  sim.enqueueSetup({ kind: 'setPeaceTime', untilTick: PEACE_UNTIL, players: [SEAT] });
  makeAiSeat(sim, SEAT);
  sim.step();
  const calls = (tick: number, profile = AI_PROFILES.hard) =>
    callsWorkers(sim.world, ctxOf(sim, tick), SEAT, profile);
  standDefending(sim, ['outmatched']);
  expect(calls(PEACE_UNTIL - 1)).toBe(true);
  expect(calls(PEACE_UNTIL)).toBe(false);
  expect(calls(PEACE_UNTIL, AI_PROFILES.medium)).toBe(true);
  standDefending(sim, ['underAttack']);
  expect(calls(PEACE_UNTIL)).toBe(true);
});

describe('the call-up as the peace ends', () => {
  const MEN = 60;
  const PEACE_UNTIL = 2 * ARMY_FLOOR_LEAD_TICKS;

  /** The men a hard seat with a sword for each of them claims at `tick`; with `shop`, its joinery makes bows. */
  function called(shop: boolean, tick: number): { men: number; orders: MilitaryOrders } {
    const base = armedContent();
    const recipe = {
      inputs: [{ goodType: WOOD, amount: 1 }],
      outputs: [{ goodType: shop ? BOW : WOOD, amount: 1 }],
      ticks: 180,
    };
    const content = parseContentSet({
      ...base,
      buildings: base.buildings.map((b) => (b.typeId === JOINERY_TYPE ? { ...b, recipes: [recipe] } : b)),
    });
    const sim = aiSim(1, content);
    const at = (type: number, x: number) => ({ ...placing(content, type, VIKING), x, y: HQ_Y, owner: SEAT });
    const initialGoods = [{ good: SWORD, amount: MEN }];
    sim.enqueueSetup({ kind: 'placeBuilding', ...at(HQ_TYPE, HQ_X), initialGoods });
    sim.enqueueSetup({ kind: 'placeBuilding', ...at(BARRACKS_TYPE, BARRACKS_AT.x) });
    sim.enqueueSetup({ kind: 'placeBuilding', ...at(JOINERY_TYPE, BARRACKS_AT.x + 10) });
    sim.enqueueSetup({ kind: 'setPeaceTime', untilTick: PEACE_UNTIL, players: [SEAT] });
    spawnMen(sim, MEN, CIVILIST);
    makeAiSeat(sim, SEAT);
    sim.step();
    const ctx = { ...ctxOf(sim, tick), content };
    const reserve = { men: [], builderJob: null };
    const force = new SpareForce(ownedSettlers(sim.world, SEAT));
    const arms = garrisonArms(sim.world, ctx, SEAT, AI_PROFILES.hard);
    const { men } = claimArmyCore(sim.world, ctx, SEAT, force, arms, AI_PROFILES.hard, MEN, reserve);
    return { men: men.length, orders: militaryOrdersOf(sim.world, SEAT) };
  }

  it('takes the share of its people its plan names, and only a few of a seat that makes no weapons', () => {
    const { men, orders } = called(true, PEACE_UNTIL);
    expect(men).toBe(Math.floor((MEN * (orders.callUp?.atPeaceEndPct ?? 0)) / 100));
    const few = called(true, PEACE_UNTIL - ARMY_FLOOR_LEAD_TICKS).men;
    expect(few).toBeLessThan(men);
    expect(called(false, PEACE_UNTIL).men).toBe(few);
  });
});

describe('the draft and the empty towers', () => {
  const BOWMAN = 40;
  /** Men enough that the ladder leaves a draft past the towers' archers. */
  const SPARE = 40;
  const TOWERS = 2;

  /** The counter wants of a seat holding `arms` swords and bows each, a barracks and `towers` standing
   *  empty towers. */
  function wants(
    towers: number,
    arms = { swords: SPARE, bows: SPARE },
    nation?: number,
    content = armedContent(),
    archers = 0,
  ): { trainSword: number; trainBow: number } {
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(128, 32) });
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HQ_TYPE, VIKING),
      x: HQ_X,
      y: HQ_Y,
      owner: SEAT,
      initialGoods: [
        { good: SWORD, amount: arms.swords },
        { good: BOW, amount: arms.bows },
      ],
    });
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BARRACKS_TYPE, VIKING),
      ...BARRACKS_AT,
      owner: SEAT,
    });
    for (let i = 0; i < towers; i++) {
      sim.enqueueSetup({
        kind: 'placeBuilding',
        ...placing(sim.content, TOWER_TYPE, VIKING),
        x: 60 + 8 * i,
        y: 8,
        owner: SEAT,
      });
    }
    if (nation !== undefined) {
      sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [nation] });
    }
    spawnMen(sim, SPARE, CIVILIST);
    spawnMen(sim, archers, BOWMAN);
    makeAiSeat(sim, SEAT);
    sim.step();
    const out = { trainSword: 0, trainBow: 0 };
    for (const c of collectModule.run(sim.world, { ...ctxOf(sim, sim.tick), content }, SEAT)) {
      if (c.kind === 'setAssistantCounter' && (c.counter === 'trainSword' || c.counter === 'trainBow')) {
        out[c.counter] = c.value;
      }
    }
    return out;
  }

  /** The archers among the drafted. */
  const bowShare = (draft: { trainSword: number; trainBow: number }): number =>
    draft.trainBow / (draft.trainSword + draft.trainBow);

  it('gives each empty tower its first archer, then splits the rest as before', () => {
    const open = wants(0);
    const drafted = open.trainSword + open.trainBow;
    expect(drafted).toBeGreaterThan(TOWERS);
    const manned = wants(TOWERS);
    expect(manned.trainSword + manned.trainBow).toBe(drafted);
    const fieldBows = (drafted - TOWERS) * bowShare(open);
    // Both splits round to a man.
    expect(Math.abs(manned.trainBow - TOWERS - fieldBows)).toBeLessThan(2);
  });

  it('leaves the archers its towers need out of the split, on foot or not', () => {
    const open = wants(0);
    const crews = TOWERS * TOWER_GARRISON_ARCHERS;
    const crewed = wants(TOWERS, undefined, undefined, undefined, crews);
    const drafted = crewed.trainSword + crewed.trainBow;
    expect(drafted).toBeGreaterThan(crews);
    // Both splits round to a man.
    expect(Math.abs(crewed.trainBow - drafted * bowShare(open))).toBeLessThan(2);
  });

  it("drafts toward its nation's field army, a Viking one of more swordsmen", () => {
    const viking = wants(0, { swords: SPARE, bows: SPARE }, VIKING);
    expect(bowShare(viking)).toBeLessThan(bowShare(wants(0)));
  });
});

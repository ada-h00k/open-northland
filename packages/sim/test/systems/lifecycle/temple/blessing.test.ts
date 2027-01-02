import { type ContentSet, hexDistanceBetween, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  AiControl,
  AtomicClock,
  atomicElapsed,
  BlessingOil,
  Building,
  Carrying,
  CurrentAtomic,
  computerModuleEnables,
  DefenceMode,
  DeferredOrder,
  Engagement,
  Health,
  JobAssignment,
  LostWay,
  MoveGoal,
  Owner,
  PathRequest,
  Position,
  Resting,
  Sheltering,
  Stockpile,
  SupplyRun,
  setNeedsEnabled,
  setStockAmount,
} from '../../../../src/components/index.js';
import { ONE, ZERO } from '../../../../src/core/fixed.js';
import { TICKS_PER_SECOND } from '../../../../src/core/loop.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  playerCommand,
  type ScriptLandscapeType,
  Simulation,
  type TerrainMap,
} from '../../../../src/index.js';
import { positionOfNode } from '../../../../src/nav/halfcell.js';
import { mutNeeds, STARVATION_HITPOINTS_PER_TICK } from '../../../../src/systems/lifecycle/needs/index.js';
import {
  BLESSING_BEAT_TICKS,
  BLESSING_HITPOINTS,
  BLESSING_HITPOINTS_AT_FULL,
  BLESSING_RADIUS,
  BLESSING_RADIUS_AT_FULL,
  BLESSING_SEARCH_RANGE,
  BLESSING_STAND_REACH,
  blessedHitpointCeiling,
  OIL_HITPOINTS,
  setTempleFire,
} from '../../../../src/systems/lifecycle/temple/index.js';
import { HUMAN_HITPOINTS } from '../../../../src/systems/lifecycle/unit-health.js';
import { placePalisade } from '../../../../src/systems/palisades/index.js';
import { EXPERIENCE_MASTERY_XP } from '../../../../src/systems/progression/index.js';
import { mayFetchGoodFrom } from '../../../../src/systems/stores/index.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { COIN_SHELF, RITE_COIN, RITES } from '../../../fixtures/content/rites.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { setTrackXp } from '../../../fixtures/skill.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';

const VIKING = 1;
const PLAYER = 0;
const RIVAL = 1;
const TEMPLE_TYPE = 3;
const HEADQUARTERS_TYPE = 1;
/** The good that stands in for the holy oil. */
const OIL = 2;
const OIL_CAPACITY = 5;
const PRIEST = 59;
const PRIEST_TRACK = 959;
const CARRIER = 36;
const SOLDIER = 31;
const WOODCUTTER = 1;
const WALL = 691;
const PRIESTS = 3;
const BLESS_ATOMIC = 19;
const BLESS_CLIP = 'viking_druid_bless';
/** The original clip's length. */
const BLESS_TICKS = 60;
const TEMPLE_AT = { hx: 60, hy: 60 };
/** A spot well inside the priests' search. */
const NEAR = { hx: 85, hy: 60 } as const;

/** {@link testContent} with a priest and a temple he, two colleagues and a carrier work in; `rites` gives its
 *  nation rites. */
function templeContent(rites = false): ContentSet {
  const base = testContent();
  return parseContentSet(
    withLooks({
      ...base,
      jobs: [...base.jobs, { typeId: PRIEST, id: 'priest', baseJob: 6, allowedAtomics: [BLESS_ATOMIC] }],
      buildings: base.buildings.map((b) =>
        b.typeId === TEMPLE_TYPE
          ? {
              ...b,
              workers: [
                { jobType: PRIEST, count: PRIESTS },
                { jobType: CARRIER, count: 1 },
              ],
              stock: [
                { goodType: OIL, capacity: OIL_CAPACITY, input: rites },
                ...(rites ? [{ goodType: RITE_COIN, capacity: COIN_SHELF, input: true }] : []),
              ],
            }
          : b.typeId === HEADQUARTERS_TYPE
            ? { ...b, canEnableDefenceMode: true, shelterCapacity: 1 }
            : b,
      ),
      tribes: base.tribes.map((tribe) =>
        tribe.typeId === VIKING
          ? {
              ...tribe,
              ...(rites ? { templeRites: RITES } : {}),
              atomicBindings: [
                ...tribe.atomicBindings,
                { jobType: PRIEST, atomicId: BLESS_ATOMIC, animation: BLESS_CLIP },
              ],
            }
          : tribe,
      ),
      atomicAnimations: [
        ...base.atomicAnimations,
        { id: BLESS_CLIP, name: BLESS_CLIP, length: BLESS_TICKS, events: [] },
      ],
    }),
  );
}

function fresh(map: TerrainMap = grassNodeMap(160, 160), content = templeContent()): Simulation {
  const sim = new Simulation({ seed: 1, content, map });
  setNeedsEnabled(sim.world, false);
  return sim;
}

function houseAt(sim: Simulation, type: number, hx: number, hy: number, oil: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, positionOfNode(hx, hy));
  sim.world.add(e, Building, { ...standingHouse(sim.content, type, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Owner, { player: PLAYER });
  sim.world.add(e, Stockpile, { amounts: new Map([[OIL, oil]]) });
  return e;
}

const templeWith = (sim: Simulation, oil: number): Entity =>
  houseAt(sim, TEMPLE_TYPE, TEMPLE_AT.hx, TEMPLE_AT.hy, oil);

function personAt(
  sim: Simulation,
  jobType: number,
  hx: number,
  hy: number,
  opts: { player?: number; workplace?: Entity; hitpoints?: number } = {},
): Entity {
  const e = settlerAt(sim, { jobType, position: positionOfNode(hx, hy) });
  sim.world.add(e, Owner, { player: opts.player ?? PLAYER });
  sim.world.add(e, Health, { hitpoints: opts.hitpoints ?? HUMAN_HITPOINTS, max: HUMAN_HITPOINTS });
  if (opts.workplace !== undefined) sim.world.add(e, JobAssignment, { workplace: opts.workplace });
  return e;
}

const priestOf = (sim: Simulation, temple: Entity, at = 0): Entity =>
  personAt(sim, PRIEST, TEMPLE_AT.hx + at, TEMPLE_AT.hy + 4, { workplace: temple });

const hp = (sim: Simulation, e: Entity): number => sim.world.get(e, Health).hitpoints;
const oilIn = (sim: Simulation, store: Entity): number =>
  sim.world.get(store, Stockpile).amounts.get(OIL) ?? 0;

/** Step until `done`, at most `seconds`; returns the ticks it took, or null when it never came. */
function runUntil(sim: Simulation, seconds: number, done: () => boolean): number | null {
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick++) {
    if (done()) return tick;
    sim.step();
  }
  return done() ? seconds * TICKS_PER_SECOND : null;
}

const CEILING = blessedHitpointCeiling(HUMAN_HITPOINTS);
/** Seconds a healthy man takes to the ceiling beside one priest. */
const HEALING_SECONDS = (CEILING - HUMAN_HITPOINTS) / BLESSING_HITPOINTS;
/** That and the walks from and to the temple. */
const ONE_BLESSING_SECONDS = HEALING_SECONDS * 2;

describe('planPriest - a priest takes oil and blesses the soldiers round his temple', () => {
  it('walks to a soldier and heals him a share a second to the ceiling, then stops spending', () => {
    const sim = fresh();
    const temple = templeWith(sim, 1);
    const priest = priestOf(sim, temple);
    const soldier = personAt(sim, SOLDIER, TEMPLE_AT.hx + 25, TEMPLE_AT.hy);

    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) > HUMAN_HITPOINTS)).not.toBeNull();
    expect(hp(sim, soldier)).toBe(HUMAN_HITPOINTS + BLESSING_HITPOINTS);
    const ticks = runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) === CEILING);
    // The first share has landed, and he gives the last ones as he rises.
    expect(ticks).toBeGreaterThanOrEqual((HEALING_SECONDS - 1) * BLESSING_BEAT_TICKS);
    expect(ticks).toBeLessThan((HEALING_SECONDS + 2) * BLESSING_BEAT_TICKS);

    expect(oilIn(sim, temple)).toBe(0);
    // The priest stands in his own circle, so the oil heals the two of them.
    const spent = 2 * (CEILING - HUMAN_HITPOINTS);
    expect(sim.world.get(priest, BlessingOil).hitpointsLeft).toBe(OIL_HITPOINTS - spent);

    for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) sim.step();
    expect(sim.world.get(priest, BlessingOil).hitpointsLeft).toBe(OIL_HITPOINTS - spent);
    expect(sim.checkInvariants()).toEqual([]);
  });

  it.each([
    ['a novice', 0, BLESSING_HITPOINTS, BLESSING_RADIUS],
    ['a practised priest', EXPERIENCE_MASTERY_XP, BLESSING_HITPOINTS_AT_FULL, BLESSING_RADIUS_AT_FULL],
  ])('gives the share and the reach of %s', (_, xp, share, radius) => {
    const content = templeContent();
    const track = { typeId: PRIEST_TRACK, id: 'priest_general', name: 'priest', jobType: PRIEST };
    const taught = parseContentSet({ ...content, jobExperience: [...content.jobExperience, track] });
    const sim = fresh(undefined, taught);
    const priest = priestOf(sim, templeWith(sim, 1));
    setTrackXp(sim.world, priest, PRIEST_TRACK, xp);
    const soldier = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy);

    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) > HUMAN_HITPOINTS)).not.toBeNull();
    expect(hp(sim, soldier)).toBe(HUMAN_HITPOINTS + share);
    expect(sim.events.current()).toContainEqual({ kind: 'blessed', entity: soldier, priest, radius });
  });

  /** A priest at his blessing of one soldier, two clips in, and what he does from there. */
  function kneeling(content = templeContent()) {
    const sim = fresh(undefined, content);
    const temple = templeWith(sim, 1);
    const priest = priestOf(sim, temple);
    const soldier = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy);
    const blessing = () => {
      const effect = sim.world.tryGet(priest, CurrentAtomic)?.effect;
      return effect?.kind === 'bless' ? effect : undefined;
    };
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => blessing()?.kneelsOn === true)).not.toBeNull();
    for (let i = 0; i < BLESS_TICKS; i++) sim.step();
    return { sim, temple, priest, soldier, blessing };
  }

  /** The headquarters on alarm, with its one place to shelter in. */
  const alarmedHouse = (sim: Simulation): Entity => {
    const house = houseAt(sim, HEADQUARTERS_TYPE, TEMPLE_AT.hx, TEMPLE_AT.hy - 20, 0);
    sim.world.add(house, DefenceMode, {});
    return house;
  };

  it('stays on his knees until the soldier is whole, then rises before he leaves', () => {
    const { sim, soldier, blessing } = kneeling();
    let risesAt: number | undefined;
    const ticks = runUntil(sim, ONE_BLESSING_SECONDS, () => {
      if (blessing()?.kneelsOn === false) risesAt ??= sim.tick;
      return blessing() === undefined;
    });
    expect(ticks).not.toBeNull();
    expect(hp(sim, soldier)).toBe(CEILING);
    expect(sim.tick - (risesAt ?? 0)).toBe(BLESSING_BEAT_TICKS);
  });

  it.each<[string, (at: ReturnType<typeof kneeling>) => void]>([
    [
      'an order',
      ({ sim, priest }) =>
        sim.enqueueSetup({ kind: 'moveUnit', entity: priest, x: TEMPLE_AT.hx, y: TEMPLE_AT.hy + 20 }),
    ],
    ['an alarm with a place for him', ({ sim }) => alarmedHouse(sim)],
    ['the loss of his temple', ({ sim, temple }) => sim.world.destroy(temple)],
    [
      'the end of that task',
      ({ sim, priest }) =>
        sim.enqueueSetup({ kind: 'setPriestTask', entity: priest, task: 'bless', order: 'off' }),
    ],
  ])('rises from his knees at %s', (_, call) => {
    const at = kneeling(templeContent(true));
    call(at);
    let rose = false;
    const ticks = runUntil(at.sim, 10, () => {
      rose ||= at.blessing()?.kneelsOn === false;
      return at.blessing() === undefined;
    });
    expect(ticks).not.toBeNull();
    expect(rose).toBe(true);
    expect(hp(at.sim, at.soldier)).toBeLessThan(CEILING);
  });

  it('stays on his knees through an alarm that has no place for him', () => {
    const { sim, soldier, blessing } = kneeling();
    const shelter = alarmedHouse(sim);
    const sheltered = personAt(sim, WOODCUTTER, TEMPLE_AT.hx, TEMPLE_AT.hy);
    sim.world.add(sheltered, Sheltering, { shelter });
    let rose = false;
    runUntil(sim, HEALING_SECONDS / 2, () => {
      rose ||= blessing()?.kneelsOn !== true;
      return false;
    });
    expect(rose).toBe(false);
    expect(hp(sim, soldier)).toBeGreaterThan(HUMAN_HITPOINTS);
  });

  it('rises for an order that comes after he settled on another clip', () => {
    const { sim, priest, blessing } = kneeling();
    // The last beat of a clip, where he has already chosen to kneel on.
    const elapsedIs = (ticks: number) => () =>
      atomicElapsed(sim.world.get(priest, AtomicClock), sim.tick) === ticks;
    expect(runUntil(sim, 10, elapsedIs(BLESS_TICKS - 2))).not.toBeNull();
    sim.enqueueSetup({ kind: 'moveUnit', entity: priest, x: TEMPLE_AT.hx, y: TEMPLE_AT.hy + 20 });
    sim.step();
    expect(sim.world.has(priest, DeferredOrder)).toBe(true);
    sim.step();
    expect(blessing()?.kneelsOn).toBe(false);
    expect(runUntil(sim, 2, () => blessing() === undefined)).toBe(BLESSING_BEAT_TICKS);
  });

  it('sends one priest out of three with the oil his group lacks, two units at most', () => {
    const CROWD = 16;
    const ROW = 4;
    const sim = fresh();
    const temple = templeWith(sim, OIL_CAPACITY);
    const priests = Array.from({ length: PRIESTS }, (_, i) => priestOf(sim, temple, i * 2));
    for (let i = 0; i < 10 * TICKS_PER_SECOND; i++) sim.step();
    expect(priests.every((e) => sim.world.has(e, Resting))).toBe(true);

    const crowd = Array.from({ length: CROWD }, (_, i) =>
      personAt(sim, SOLDIER, NEAR.hx + (i % ROW), NEAR.hy + Math.floor(i / ROW), { hitpoints: 1000 }),
    );
    for (let i = 0; i < ONE_BLESSING_SECONDS * TICKS_PER_SECOND; i++) sim.step();
    expect(hp(sim, crowd[0] as Entity)).toBeGreaterThan(HUMAN_HITPOINTS);
    expect(oilIn(sim, temple)).toBe(OIL_CAPACITY - 2);
    expect(priests.filter((e) => sim.world.has(e, BlessingOil))).toHaveLength(1);
  });

  it('tops up in the temple before he goes out with less than his group lacks', () => {
    const sim = fresh();
    const temple = templeWith(sim, 1);
    const priest = priestOf(sim, temple);
    for (let i = 0; i < 10 * TICKS_PER_SECOND; i++) sim.step();
    sim.world.add(priest, BlessingOil, { hitpointsLeft: BLESSING_HITPOINTS });
    const soldier = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy);
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) > HUMAN_HITPOINTS)).not.toBeNull();
    expect(oilIn(sim, temple)).toBe(0);
    expect(sim.world.get(priest, BlessingOil).hitpointsLeft).toBeGreaterThan(OIL_HITPOINTS / 2);
  });

  it('shows on everyone the first share of a kneel heals, a lightly wounded man too', () => {
    const sim = fresh();
    priestOf(sim, templeWith(sim, 1));
    const soldier = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy, { hitpoints: CEILING - 1 });
    let shown = 0;
    for (let i = 0; i < ONE_BLESSING_SECONDS * TICKS_PER_SECOND; i++) {
      sim.step();
      shown += sim.events.current().filter((ev) => ev.kind === 'blessed' && ev.entity === soldier).length;
    }
    expect(hp(sim, soldier)).toBe(CEILING);
    expect(shown).toBe(1);
  });

  it('blesses a civilian beside the soldier, but walks to no civilian on his own', () => {
    const sim = fresh();
    const temple = templeWith(sim, 1);
    priestOf(sim, temple);
    const lonely = personAt(sim, WOODCUTTER, TEMPLE_AT.hx - 30, TEMPLE_AT.hy);
    const soldier = personAt(sim, SOLDIER, TEMPLE_AT.hx + 25, TEMPLE_AT.hy);
    const beside = personAt(sim, WOODCUTTER, TEMPLE_AT.hx + 26, TEMPLE_AT.hy);

    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) === CEILING)).not.toBeNull();
    expect(hp(sim, beside)).toBe(CEILING);
    expect(hp(sim, lonely)).toBe(HUMAN_HITPOINTS);
  });

  it.each<[string, (sim: Simulation) => void]>([
    [
      'one past the reach',
      (sim) => void personAt(sim, SOLDIER, TEMPLE_AT.hx + BLESSING_SEARCH_RANGE + 1, TEMPLE_AT.hy),
    ],
    ['a rival', (sim) => void personAt(sim, SOLDIER, NEAR.hx, NEAR.hy, { player: RIVAL })],
    [
      'a man already at the ceiling',
      (sim) => void personAt(sim, SOLDIER, NEAR.hx, NEAR.hy, { hitpoints: CEILING }),
    ],
  ])('leaves %s alone and keeps the oil', (_, place) => {
    const sim = fresh();
    const temple = templeWith(sim, 1);
    const priest = priestOf(sim, temple);
    // A rival far off, so the passive rule set does not end the game.
    personAt(sim, SOLDIER, 2, 2, { player: RIVAL });
    place(sim);

    for (let i = 0; i < 3 * TICKS_PER_SECOND; i++) sim.step();
    expect(sim.world.has(priest, BlessingOil)).toBe(false);
    expect(oilIn(sim, temple)).toBe(1);
  });

  it('heals the fed soldier and not the starving one beside him', () => {
    const sim = fresh();
    priestOf(sim, templeWith(sim, 1));
    const fed = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy);
    const starving = personAt(sim, SOLDIER, NEAR.hx + 1, NEAR.hy);
    setNeedsEnabled(sim.world, true);
    mutNeeds(sim.world, starving, sim.tick).hunger = ONE;
    const from = sim.tick;

    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, fed) === CEILING)).not.toBeNull();
    expect(hp(sim, starving)).toBe(HUMAN_HITPOINTS - STARVATION_HITPOINTS_PER_TICK * (sim.tick - from));
  });

  it('walks to no starving soldier, and blesses him once he has eaten', () => {
    const sim = fresh();
    const priest = priestOf(sim, templeWith(sim, 1));
    const soldier = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy);
    setNeedsEnabled(sim.world, true);
    mutNeeds(sim.world, soldier, sim.tick).hunger = ONE;
    for (let i = 0; i < 5 * TICKS_PER_SECOND; i++) sim.step();
    expect(sim.world.has(priest, BlessingOil)).toBe(false);

    mutNeeds(sim.world, soldier, sim.tick).hunger = ZERO;
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) === CEILING)).not.toBeNull();
  });

  it('leaves a man alone while he fights, and blesses him after', () => {
    const sim = fresh();
    const priest = priestOf(sim, templeWith(sim, 1));
    const soldier = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy);
    for (let i = 0; i < 5 * TICKS_PER_SECOND; i++) {
      if (!sim.world.has(soldier, Engagement)) sim.world.add(soldier, Engagement, { repathAt: 0 });
      sim.step();
    }
    expect(sim.world.has(priest, BlessingOil)).toBe(false);
    sim.world.remove(soldier, Engagement);
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) === CEILING)).not.toBeNull();
  });

  it("blesses an ally's soldier, and takes no oil once the owner puts the fire out", () => {
    const sim = fresh();
    const temple = templeWith(sim, 2);
    const priest = priestOf(sim, temple);
    for (const [from, to] of [
      [PLAYER, RIVAL],
      [RIVAL, PLAYER],
    ] as const)
      sim.enqueueSetup({ kind: 'setDiplomacy', from, to, state: 'friend' });
    const ally = personAt(sim, SOLDIER, NEAR.hx, NEAR.hy, { player: RIVAL });
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, ally) === CEILING)).not.toBeNull();
    expect(oilIn(sim, temple)).toBe(1);

    sim.world.mut(priest, BlessingOil).hitpointsLeft = 0;
    setTempleFire(sim.world, ctxOf(sim), { kind: 'setTempleFire', building: temple, lit: false });
    sim.step();
    sim.world.mut(ally, Health).hitpoints = HUMAN_HITPOINTS;
    for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) sim.step();
    expect(oilIn(sim, temple)).toBe(1);
    expect(hp(sim, ally)).toBeLessThan(CEILING);
  });

  it('blesses the men he has walked to even when another group looks better from there', () => {
    const sim = fresh();
    priestOf(sim, templeWith(sim, 1));
    // Two groups side by side, each one's first man beside the other's middle, so either group ranks first
    // from the other's side. The two nearly whole men draw each middle away from that first man.
    const first = [
      [89, 69],
      [90, 60],
    ];
    const middles = [
      [89, 60],
      [90, 69],
    ];
    const men = [...first, ...middles].map(([hx = 0, hy = 0]) => personAt(sim, SOLDIER, hx, hy));
    personAt(sim, SOLDIER, 79, 60, { hitpoints: CEILING - 1 });
    personAt(sim, SOLDIER, 100, 69, { hitpoints: CEILING - 1 });

    expect(
      runUntil(sim, 3 * ONE_BLESSING_SECONDS, () => men.every((e) => hp(sim, e) === CEILING)),
    ).not.toBeNull();
  });

  it('leaves the men behind a wall alone and blesses the one he can walk to', () => {
    const WALL_ROW = 80;
    const wall: ScriptLandscapeType = {
      typeId: WALL,
      walk: [{ dx: 0, dy: 0 }],
      build: [],
      groups: [],
      wall: { maxHitpoints: 100, repairPerStrike: 1, construction: [{ goodType: OIL, amount: 1 }] },
    };
    const map = grassNodeMap(160, 160);
    const sim = fresh({ ...map, landscapes: { types: [wall], placements: [] } });
    for (let x = 0; x < 160; x++)
      placePalisade(sim.world, ctxOf(sim), {
        kind: 'placePalisade',
        gfxIndex: WALL,
        x,
        y: WALL_ROW,
        tribe: VIKING,
        owner: PLAYER,
      });
    const temple = templeWith(sim, 2);
    const priest = priestOf(sim, temple);
    // Eight badly hurt men outside, whom the priest would sooner serve, and one inside.
    const outside = Array.from({ length: 8 }, (_, i) =>
      personAt(sim, SOLDIER, 52 + 2 * i, WALL_ROW + 10, { hitpoints: 1000 }),
    );
    const inside = personAt(sim, SOLDIER, TEMPLE_AT.hx, TEMPLE_AT.hy - 30, { hitpoints: 1000 });
    let failed = 0;
    const ticks = runUntil(sim, 2 * ONE_BLESSING_SECONDS, () => {
      if (sim.world.tryGet(priest, PathRequest)?.failed === true) failed++;
      return hp(sim, inside) === CEILING;
    });
    expect(ticks).not.toBeNull();
    expect(failed).toBe(0);
    for (const e of outside) expect(hp(sim, e)).toBeLessThan(HUMAN_HITPOINTS);
  });

  it('walks to a man who stands rather than after one who marches', () => {
    const sim = fresh();
    const temple = templeWith(sim, 1);
    const marcher = personAt(sim, SOLDIER, TEMPLE_AT.hx + 10, TEMPLE_AT.hy, { hitpoints: 1000 });
    sim.enqueueSetup({ kind: 'moveUnit', entity: marcher, x: TEMPLE_AT.hx + 10, y: 150 });
    sim.step();
    const standing = personAt(sim, SOLDIER, TEMPLE_AT.hx - 25, TEMPLE_AT.hy);
    const priest = priestOf(sim, temple);
    sim.world.add(priest, BlessingOil, { hitpointsLeft: OIL_HITPOINTS });
    expect(runUntil(sim, 10, () => sim.world.has(priest, MoveGoal))).not.toBeNull();
    const terrain = sim.terrain as NonNullable<typeof sim.terrain>;
    const goal = terrain.coordsOf(sim.world.get(priest, MoveGoal).cell);
    expect(hexDistanceBetween(goal.x, goal.y, TEMPLE_AT.hx - 25, TEMPLE_AT.hy)).toBeLessThanOrEqual(
      BLESSING_STAND_REACH,
    );
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, standing) === CEILING)).not.toBeNull();
  });

  it("fills the temple by its porter's hands alone, and lends none of the oil back", () => {
    const sim = fresh();
    const temple = templeWith(sim, 0);
    const store = houseAt(sim, HEADQUARTERS_TYPE, TEMPLE_AT.hx + 20, TEMPLE_AT.hy, 9);
    personAt(sim, CARRIER, TEMPLE_AT.hx, TEMPLE_AT.hy + 4, { workplace: temple });
    expect(runUntil(sim, 240, () => oilIn(sim, temple) === OIL_CAPACITY)).not.toBeNull();
    expect(mayFetchGoodFrom(sim.world, ctxOf(sim), temple, OIL)).toBe(false);
    expect(mayFetchGoodFrom(sim.world, ctxOf(sim), store, OIL)).toBe(true);
  });

  it('sends one of the porter and the priests for the last free unit, not all', () => {
    const sim = fresh();
    const temple = templeWith(sim, OIL_CAPACITY - 1);
    houseAt(sim, HEADQUARTERS_TYPE, TEMPLE_AT.hx + 20, TEMPLE_AT.hy, 9);
    const crew = Array.from({ length: PRIESTS }, (_, i) => priestOf(sim, temple, 2 * i));
    crew.push(personAt(sim, CARRIER, TEMPLE_AT.hx - 2, TEMPLE_AT.hy + 4, { workplace: temple }));
    let most = 0;
    runUntil(sim, 60, () => {
      most = Math.max(most, crew.filter((e) => sim.world.has(e, SupplyRun)).length);
      return false;
    });
    expect(most).toBe(1);
    expect(oilIn(sim, temple)).toBe(OIL_CAPACITY);
  });

  it('says why a priest waits: nobody left to bless, or no oil to bless with', () => {
    const sim = fresh();
    const temple = templeWith(sim, 1);
    const priest = priestOf(sim, temple);
    for (let i = 0; i < 10 * TICKS_PER_SECOND; i++) sim.step();
    expect(sim.workStatus(priest)).toEqual({ kind: 'nobodyToBless' });
    setStockAmount(sim.world, temple, OIL, 0);
    expect(sim.workStatus(priest)).toEqual({ kind: 'noBlessingOil' });
  });

  it('brings the temple oil from a store when it has none, and a woodcutter with oil does not', () => {
    const sim = fresh();
    const temple = templeWith(sim, 0);
    const store = houseAt(sim, HEADQUARTERS_TYPE, TEMPLE_AT.hx + 20, TEMPLE_AT.hy, 3);
    priestOf(sim, temple);
    expect(runUntil(sim, 120, () => oilIn(sim, temple) === 3)).not.toBeNull();
    expect(oilIn(sim, store)).toBe(0);

    const other = fresh();
    const dry = templeWith(other, 0);
    houseAt(other, HEADQUARTERS_TYPE, TEMPLE_AT.hx + 20, TEMPLE_AT.hy, 0);
    const hand = personAt(other, WOODCUTTER, TEMPLE_AT.hx + 5, TEMPLE_AT.hy + 6);
    other.world.add(hand, Carrying, { goodType: OIL, amount: 1 });
    for (let i = 0; i < 30 * TICKS_PER_SECOND; i++) other.step();
    expect(oilIn(other, dry)).toBe(0);
  });

  it("does nothing for a map-scripted seat, whose temple's aura heals", () => {
    const sim = fresh();
    sim.world.add(sim.world.create(), AiControl, {
      player: PLAYER,
      computerEnabled: false,
      modules: computerModuleEnables(),
      mapAiEnabled: true,
      difficulty: 'hard',
    });
    const temple = templeWith(sim, 1);
    const priest = priestOf(sim, temple);
    const soldier = personAt(sim, SOLDIER, TEMPLE_AT.hx + 25, TEMPLE_AT.hy);
    expect(runUntil(sim, ONE_BLESSING_SECONDS, () => hp(sim, soldier) === CEILING)).not.toBeNull();
    expect(sim.world.has(priest, BlessingOil)).toBe(false);
    expect(oilIn(sim, temple)).toBe(1);
  });

  it('raises an army of 150 to the ceiling with three priests and five units of oil', () => {
    const ARMY = 150;
    const ROW = 15;
    const sim = fresh();
    const temple = templeWith(sim, OIL_CAPACITY);
    for (let i = 0; i < PRIESTS; i++) priestOf(sim, temple, i * 2);
    const army: Entity[] = [];
    for (let i = 0; i < ARMY; i++) {
      const row = Math.floor(i / ROW);
      army.push(personAt(sim, SOLDIER, TEMPLE_AT.hx + 10 + (i % ROW) * 2, TEMPLE_AT.hy - 10 + row * 2));
    }
    // A rival stands apart, so the passive rule set does not end the game.
    personAt(sim, SOLDIER, 2, 2, { player: RIVAL, hitpoints: HUMAN_HITPOINTS });

    const ticks = runUntil(sim, 300, () => army.every((e) => hp(sim, e) === CEILING));
    expect(ticks).not.toBeNull();
    // Owner ruling: it may be slower than the aura, which heals them all at once.
    expect((ticks ?? 0) / TICKS_PER_SECOND).toBeGreaterThan(HEALING_SECONDS);
    expect((ticks ?? 0) / TICKS_PER_SECOND).toBeLessThan(180);
    expect(oilIn(sim, temple)).toBe(0);
  });

  it("passes over the wounded in his player's forbidden zone for one outside it", () => {
    const sim = fresh();
    const priest = priestOf(sim, templeWith(sim, 2));
    for (let i = 0; i < 6; i++) personAt(sim, SOLDIER, NEAR.hx + 2 * i, NEAR.hy, { hitpoints: 1 });
    const outside = personAt(sim, SOLDIER, TEMPLE_AT.hx, TEMPLE_AT.hy + 30, {
      hitpoints: HUMAN_HITPOINTS / 2,
    });
    sim.enqueue(
      playerCommand(PLAYER, {
        kind: 'paintForbiddenZone',
        player: PLAYER,
        stamps: [{ x: NEAR.hx + 5, y: NEAR.hy }],
        radius: 16,
        shape: 'circle',
        closed: true,
      }),
    );
    let refused = false;
    // His hitpoints also rise on their own, so the blessing itself is what counts.
    const blessed = runUntil(sim, ONE_BLESSING_SECONDS * 2, () => {
      refused ||= sim.world.tryGet(priest, PathRequest)?.failed === true || sim.world.has(priest, LostWay);
      return sim.events.current().some((event) => event.kind === 'blessed' && event.entity === outside);
    });
    expect(blessed).not.toBeNull();
    expect(refused).toBe(false);
  });
});

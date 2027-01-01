import { type ContentSet, IR_VERSION, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  Equipment,
  ensureEquipment,
  Health,
  MoveGoal,
  Owner,
  Position,
  Projectile,
  ThrowCooldown,
  writeEquipSlot,
} from '../../../src/components/index.js';
import { contentIndex } from '../../../src/core/content-index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, Simulation, TICKS_PER_SECOND } from '../../../src/index.js';
import type { TerrainGraph } from '../../../src/nav/terrain/index.js';
import {
  mayTakeThrow,
  pullsUpToThrow,
  readyThrow,
  spendThrow,
} from '../../../src/systems/conflict/thrown.js';
import { hexNodeDistance } from '../../../src/systems/spatial/metric.js';
import { entityNode } from '../../../src/systems/spatial/nodes.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { ctxOf } from '../../fixtures/context.js';
import { addSettlerOfTribe } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';

// A player's swordsman with a javelin in his bag and an unowned enemy of another tribe who stands still.

const VIKING = 1;
const FRANK = 2;
const IDLE = 0;
const HUMAN_PLAYER = 0;
const SOLDIER = 31;
const SWORDSMAN = 34;
const BOWMAN = 40;
const SWORD = 7;
const BOW = 8;
const SWORD_DAMAGE = 40;
const SWORD_LEN = 12;
const SWORD_FIRST_HIT_FRAME = 5;
const SWORD_HIT_FRAME = 9;
const ATTACK_ATOMIC = 81;
const THROW_ATOMIC = 83;
const AXE_THROW_ATOMIC = 96;
const THROW_LEN = 27;
const THROW_RELEASE_FRAME = 14;
const JAVELIN = 9;
const JAVELIN_THROWS = 3;
const JAVELIN_MIN = 3;
const JAVELIN_MAX = 7;
const JAVELIN_DAMAGE = 300;
const JAVELIN_COOLDOWN_SECONDS = 10;
const AXE = 12;
const AXE_MIN = 2;
const AXE_MAX = 6;
const AXE_COOLDOWN_SECONDS = 4;
const AXE_STUN_SECONDS = 2;
const FIRE_POT = 10;
const FIRE_POT_USES = 30;
const VIAL = 11;
const VIAL_USES = 300;
const DOSE = { damagePct: 30, seconds: 6, healingPct: 50 } as const;
const TARGET_HP = 5000;
/** Two cells east is four map points: inside the javelin's band, outside the sword's reach. */
const IN_BAND_CELLS = 2;
/** The next cell is two map points off, further than the sword reaches and nearer than a throw. */
const TOO_NEAR_CELLS = 1;
const FAR_CELLS = 30;
const WALK_UP_TICKS = 600;
const SWORD_REACH = { minRange: 1, maxRange: 1 };

function content(fallbackClip = false): ContentSet {
  return parseContentSet(
    withLooks({
      manifest: { version: IR_VERSION, generatedFrom: { data: 'synthetic-thrown-test' }, locale: 'eng' },
      goods: [
        { typeId: 0, id: 'none' },
        {
          typeId: JAVELIN,
          id: 'javelin',
          equip: {
            category: 'misc',
            wears: true,
            uses: JAVELIN_THROWS,
            thrown: {
              clip: 'spear',
              minRange: JAVELIN_MIN,
              maxRange: JAVELIN_MAX,
              speed: 6,
              munitionType: 4,
              cooldownSeconds: JAVELIN_COOLDOWN_SECONDS,
              damage: { '0': JAVELIN_DAMAGE },
            },
          },
        },
        {
          typeId: AXE,
          id: 'throwing_axe',
          equip: {
            category: 'misc',
            wears: true,
            uses: JAVELIN_THROWS,
            thrown: {
              clip: 'axe',
              minRange: AXE_MIN,
              maxRange: AXE_MAX,
              speed: 6,
              munitionType: 5,
              cooldownSeconds: AXE_COOLDOWN_SECONDS,
              stunSeconds: AXE_STUN_SECONDS,
              damage: { '0': JAVELIN_DAMAGE },
            },
          },
        },
        {
          typeId: FIRE_POT,
          id: 'greek_fire',
          equip: { category: 'misc', wears: true, uses: FIRE_POT_USES, burningShots: true },
        },
        {
          typeId: VIAL,
          id: 'poison',
          equip: { category: 'misc', wears: true, uses: VIAL_USES, poisonOnHit: DOSE },
        },
      ],
      jobs: [
        { typeId: IDLE, id: 'idle' },
        { typeId: SOLDIER, id: 'soldier_unarmed' },
        { typeId: SWORDSMAN, id: 'soldier_sword_short', baseJob: SOLDIER },
        { typeId: BOWMAN, id: 'soldier_bow_short', baseJob: SOLDIER },
      ],
      landscape: [{ typeId: 0, id: 'grass', walkable: true, buildable: true }],
      weapons: [
        {
          typeId: SWORD,
          id: 'short_sword',
          tribeType: VIKING,
          jobType: SWORDSMAN,
          mainType: 3,
          damage: { '0': SWORD_DAMAGE },
        },
        {
          typeId: BOW,
          id: 'short_bow',
          tribeType: VIKING,
          jobType: BOWMAN,
          mainType: 6,
          damage: { '0': SWORD_DAMAGE },
        },
      ],
      tribes: [
        {
          typeId: VIKING,
          id: 'viking',
          kind: 'civilization',
          atomicBindings: [
            { jobType: SWORDSMAN, atomicId: ATTACK_ATOMIC, animation: 'sword_attack' },
            ...(fallbackClip
              ? []
              : [
                  { jobType: SWORDSMAN, atomicId: THROW_ATOMIC, animation: 'soldier_throw' },
                  { jobType: SWORDSMAN, atomicId: AXE_THROW_ATOMIC, animation: 'soldier_axe_throw' },
                ]),
          ],
        },
      ],
      atomicAnimations: [
        {
          id: 'sword_attack',
          name: 'sword_attack',
          length: SWORD_LEN,
          events: [
            { at: SWORD_FIRST_HIT_FRAME, type: 25 },
            { at: SWORD_HIT_FRAME, type: 25 },
          ],
        },
        {
          id: 'soldier_throw',
          name: 'soldier_throw',
          length: THROW_LEN,
          events: [{ at: THROW_RELEASE_FRAME, type: 25 }],
        },
        {
          id: 'soldier_axe_throw',
          name: 'soldier_axe_throw',
          length: THROW_LEN,
          events: [{ at: THROW_RELEASE_FRAME, type: 25 }],
        },
      ],
    }),
  );
}

function fighterAt(sim: Simulation, x: number, tribe: number, jobType: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(0) });
  const sated = fx.fromInt(0);
  addSettlerOfTribe(sim, e, {
    tribe,
    jobType,
    hunger: sated,
    fatigue: sated,
    piety: sated,
    enjoyment: sated,
  });
  sim.world.add(e, Health, { hitpoints: TARGET_HP, max: TARGET_HP });
  return e;
}

function throwerAt(
  sim: Simulation,
  x: number,
  player: number | null = HUMAN_PLAYER,
  carried: readonly number[] = [JAVELIN],
): Entity {
  const e = fighterAt(sim, x, VIKING, SWORDSMAN);
  if (player !== null) sim.world.add(e, Owner, { player });
  ensureEquipment(sim.world, e);
  for (const [slot, goodType] of carried.entries()) {
    writeEquipSlot(sim.world, e, 'misc', slot, { goodType, degreeOfUse: fx.fromInt(0) });
  }
  return e;
}

/** An enemy on cell `from` under way to cell `to`. */
function walkerAt(sim: Simulation, from: number, to: number): Entity {
  const e = fighterAt(sim, from, FRANK, IDLE);
  if (to !== from) sim.world.add(e, MoveGoal, { cell: terrainOf(sim).nodeAt(2 * to, 0) });
  return e;
}

function terrainOf(sim: Simulation): TerrainGraph {
  if (sim.terrain === undefined) throw new Error('the sim has no terrain');
  return sim.terrain;
}

function shots(sim: Simulation): number {
  return [...sim.world.query(Projectile)].length;
}

/** Step until `sim` has loosed `count` shots in all, or `max` ticks pass. */
function stepUntilLoosed(sim: Simulation, count: number, max: number): number {
  let loosed = 0;
  let flying = shots(sim);
  for (let i = 0; i < max && loosed < count; i++) {
    sim.step();
    const now = shots(sim);
    if (now > flying) loosed += now - flying;
    flying = now;
  }
  return loosed;
}

describe('a thrown good', () => {
  it('goes from the assistant to a soldier armed by his kind with a sword, not with a bow, to no bare-handed one and no worker', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const takes = (jobType: number) =>
      mayTakeThrow(sim.world, ctxOf(sim), fighterAt(sim, 0, VIKING, jobType));

    expect(takes(SWORDSMAN)).toBe(true);
    expect(takes(BOWMAN)).toBe(false);
    expect(takes(SOLDIER)).toBe(false);
    expect(takes(IDLE)).toBe(false);
  });

  it('is thrown at an enemy inside its band, with the throw clip, and wounds where it lands', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0);
    const target = fighterAt(sim, IN_BAND_CELLS, FRANK, IDLE);

    sim.step();
    expect(sim.world.get(thrower, CurrentAtomic)).toMatchObject({ atomicId: THROW_ATOMIC });
    expect(stepUntilLoosed(sim, 1, THROW_LEN)).toBe(1);
    expect(sim.world.get(target, Health).hitpoints).toBe(TARGET_HP);
    const [shot] = [...sim.world.query(Projectile)];
    if (shot === undefined) throw new Error('no javelin in flight');
    while (sim.world.isAlive(shot)) sim.step();
    expect(sim.world.get(target, Health).hitpoints).toBe(TARGET_HP - JAVELIN_DAMAGE);
  });

  it('strikes a man who turns back while it flies', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(40, 1) });
    throwerAt(sim, 0);
    const target = walkerAt(sim, IN_BAND_CELLS, FAR_CELLS);
    expect(stepUntilLoosed(sim, 1, THROW_LEN)).toBe(1);
    const [shot] = [...sim.world.query(Projectile)];
    if (shot === undefined) throw new Error('no javelin in flight');
    const { x } = sim.world.get(target, Position);

    sim.world.add(target, MoveGoal, { cell: terrainOf(sim).nodeAt(0, 0) });
    while (sim.world.isAlive(shot)) sim.step();
    expect(sim.world.get(target, Position).x).toBeLessThan(x);
    expect(sim.world.get(target, Health).hitpoints).toBe(TARGET_HP - JAVELIN_DAMAGE);
  });

  it('spends one use a throw, waits between throws and is gone after the last', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(40, 1) });
    // Unowned and out of every reach, both stand still while the rule is asked directly.
    const thrower = throwerAt(sim, 0, null);
    const target = fighterAt(sim, FAR_CELLS, FRANK, IDLE);
    const ready = (): boolean =>
      readyThrow(sim.world, ctxOf(sim), thrower, target, JAVELIN_MIN, SWORD_REACH) !== null;

    for (let thrown = 1; thrown <= JAVELIN_THROWS; thrown++) {
      expect(ready()).toBe(true);
      expect(spendThrow(sim.world, ctxOf(sim), thrower, JAVELIN)).toBe(true);
      expect(ready()).toBe(false);
      for (let i = 1; i < JAVELIN_COOLDOWN_SECONDS * TICKS_PER_SECOND; i++) sim.step();
      expect(ready()).toBe(false);
      sim.step();
    }
    expect(sim.world.get(thrower, Equipment).misc[0]).toBeNull();
    expect(spendThrow(sim.world, ctxOf(sim), thrower, JAVELIN)).toBe(false);
  });

  it('stays in the hand, unspent, when its target falls before the release', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0);
    const target = fighterAt(sim, IN_BAND_CELLS, FRANK, IDLE);
    for (let i = 0; i < THROW_RELEASE_FRAME; i++) sim.step();
    expect(sim.world.get(thrower, CurrentAtomic)).toMatchObject({ atomicId: THROW_ATOMIC });

    sim.world.mut(target, Health).hitpoints = 0;
    sim.step();
    expect(sim.world.has(thrower, CurrentAtomic)).toBe(false);
    expect(stepUntilLoosed(sim, 1, THROW_LEN)).toBe(0);
    expect(sim.world.get(thrower, Equipment).misc[0]?.degreeOfUse).toBe(fx.fromInt(0));
    expect(sim.world.has(thrower, ThrowCooldown)).toBe(false);
  });

  it('plays its clip out when its target falls after the release', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0);
    const target = fighterAt(sim, IN_BAND_CELLS, FRANK, IDLE);
    expect(stepUntilLoosed(sim, 1, THROW_LEN)).toBe(1);

    sim.world.mut(target, Health).hitpoints = 0;
    sim.step();
    expect(sim.world.get(thrower, CurrentAtomic)).toMatchObject({ atomicId: THROW_ATOMIC });
  });

  it("carries its bearer's poison but never flies alight, leaving his Greek fire unspent", () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0);
    writeEquipSlot(sim.world, thrower, 'misc', 1, { goodType: FIRE_POT, degreeOfUse: fx.fromInt(0) });
    writeEquipSlot(sim.world, thrower, 'misc', 2, { goodType: VIAL, degreeOfUse: fx.fromInt(0) });
    fighterAt(sim, IN_BAND_CELLS, FRANK, IDLE);

    expect(stepUntilLoosed(sim, 1, THROW_LEN + 1)).toBe(1);
    const [shot] = [...sim.world.query(Projectile)];
    if (shot === undefined) throw new Error('no javelin in flight');
    expect(sim.world.get(shot, Projectile)).toMatchObject({ thrown: true, poison: DOSE });
    expect(sim.world.get(shot, Projectile).burning).toBeUndefined();
    const [, pot, vial] = sim.world.get(thrower, Equipment).misc;
    expect(pot?.degreeOfUse).toBe(fx.fromInt(0));
    expect(vial?.degreeOfUse).toBeGreaterThan(fx.fromInt(0));
  });

  it('looses one missile from an attack clip that lands two blows', () => {
    const sim = new Simulation({ seed: 1, content: content(true), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0);
    fighterAt(sim, IN_BAND_CELLS, FRANK, IDLE);

    sim.step();
    expect(sim.world.get(thrower, CurrentAtomic)).toMatchObject({ atomicId: ATTACK_ATOMIC });
    expect(stepUntilLoosed(sim, 2, SWORD_LEN + 1)).toBe(1);
  });

  it('plays the clip slot its good names, and stuns whom it strikes', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0, HUMAN_PLAYER, [AXE]);
    const target = fighterAt(sim, IN_BAND_CELLS, FRANK, IDLE);

    sim.step();
    expect(sim.world.get(thrower, CurrentAtomic)).toMatchObject({ atomicId: AXE_THROW_ATOMIC });
    expect(stepUntilLoosed(sim, 1, THROW_LEN)).toBe(1);
    const [shot] = [...sim.world.query(Projectile)];
    if (shot === undefined) throw new Error('no axe in flight');
    expect(sim.world.get(shot, Projectile).stunTicks).toBe(AXE_STUN_SECONDS * TICKS_PER_SECOND);
    while (sim.world.isAlive(shot)) sim.step();
    expect(sim.world.get(target, CurrentAtomic).effect.kind).toBe('stunned');
  });

  it('waits on each good apart, and picks the first whose band holds the enemy', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(40, 1) });
    const thrower = throwerAt(sim, 0, null, [JAVELIN, AXE]);
    const target = fighterAt(sim, FAR_CELLS, FRANK, IDLE);
    const ready = (dist: number): number | undefined =>
      readyThrow(sim.world, ctxOf(sim), thrower, target, dist, SWORD_REACH)?.goodType;

    expect(ready(JAVELIN_MIN)).toBe(JAVELIN);
    expect(ready(AXE_MIN)).toBe(AXE);
    spendThrow(sim.world, ctxOf(sim), thrower, JAVELIN);
    expect(ready(JAVELIN_MIN)).toBe(AXE);
    spendThrow(sim.world, ctxOf(sim), thrower, AXE);
    expect(ready(JAVELIN_MIN)).toBeUndefined();
    for (let i = 0; i < AXE_COOLDOWN_SECONDS * TICKS_PER_SECOND; i++) sim.step();
    expect(ready(JAVELIN_MIN)).toBe(AXE);
    expect(ready(JAVELIN_MAX)).toBeUndefined();
  });

  /** Map points between a thrower walking up and his enemy as the axe leaves his hand. */
  function looseDistance(enemyFrom: number, enemyTo: number): number {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(40, 1) });
    const thrower = throwerAt(sim, 0, HUMAN_PLAYER, [AXE]);
    const target = walkerAt(sim, enemyFrom, enemyTo);
    expect(stepUntilLoosed(sim, 1, WALK_UP_TICKS)).toBe(1);
    const terrain = terrainOf(sim);
    return hexNodeDistance(
      terrain,
      entityNode(sim.world, terrain, thrower),
      entityNode(sim.world, terrain, target),
    );
  }

  it('leaves the hand of a thrower walking up while an enemy who stands or comes on is still far', () => {
    expect(looseDistance(8, 8)).toBe(AXE_MAX);
    // The enemy covers two points during the wind-up.
    expect(looseDistance(12, 0)).toBe(AXE_MAX - 2);
  });

  it('is held back at full reach only from an enemy walking off', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(40, 1) });
    const terrain = terrainOf(sim);
    const middle = 20;
    const thrown = contentIndex(sim.content).goods.get(AXE)?.equip?.thrown;
    if (thrown === undefined) throw new Error('the axe is not thrown');
    const pullsUp = (target: Entity, dist: number): boolean =>
      pullsUpToThrow(sim.world, terrain, terrain.nodeAt(0, 0), target, thrown, dist);
    const standing = walkerAt(sim, middle, middle);
    const coming = walkerAt(sim, middle, 0);
    const leaving = walkerAt(sim, middle, 39);
    for (let i = 0; i < TICKS_PER_SECOND; i++) sim.step();

    expect(pullsUp(standing, AXE_MAX)).toBe(true);
    expect(pullsUp(coming, AXE_MAX)).toBe(true);
    expect(pullsUp(coming, AXE_MAX + 1)).toBe(false);
    expect(pullsUp(leaving, AXE_MAX)).toBe(false);
    expect(pullsUp(leaving, AXE_MIN)).toBe(true);
  });

  it('stays in the bag when the enemy is nearer than its band', () => {
    const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(16, 1) });
    const thrower = throwerAt(sim, 0);
    fighterAt(sim, TOO_NEAR_CELLS, FRANK, IDLE);

    expect(stepUntilLoosed(sim, 1, THROW_LEN)).toBe(0);
    expect(sim.world.get(thrower, Equipment).misc[0]).toMatchObject({ degreeOfUse: fx.fromInt(0) });
  });
});

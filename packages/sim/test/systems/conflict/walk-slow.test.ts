import { describe, expect, it } from 'vitest';
import {
  ActionPace,
  actionPacePct,
  addPerson,
  FROST_FULL,
  FULL_PACE_PCT,
  Health,
  Owner,
  PathFollow,
  PlayerOrder,
  Position,
  WalkSlow,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { cellAnchorNode, fx, Simulation, TICKS_PER_SECOND } from '../../../src/index.js';
import { type MissileWeapon, missileOf } from '../../../src/systems/conflict/weapons.js';
import type { PendingHitReaction } from '../../../src/systems/settlers/atomics/effects/combat/hit/reaction.js';
import {
  type LandingBlow,
  resolveCombatHit,
} from '../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { createVehicle } from '../../../src/systems/vehicles/index.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

// A shot's slow, landed on its own the way a missile's blow lands.

const VIKING = 1;
const WOODCUTTER = 1;
const HUMAN_PLAYER = 0;
const ENEMY_PLAYER = 1;
const HANDCART = 1;
const HITPOINTS = 100;
const BLOW = 5;
const SLOW_TICKS = 24;
const HALF_PACE_PCT = 50;
const SLOW = { walkPacePct: HALF_PACE_PCT, ticks: SLOW_TICKS };
/** Ticks a walker is let go before the blow, so it is mid-route. */
const WALK_TICKS = 14;
/** Ticks that take in the whole of a long walk's slower and full-paced steps. */
const MARCH_TICKS = 72;
const GOAL = cellAnchorNode(38, 1);

function settlerAt(sim: Simulation, x: number, player: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(1) });
  const sated = fx.fromInt(0);
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: WOODCUTTER,
    hunger: sated,
    fatigue: sated,
    piety: sated,
    enjoyment: sated,
  });
  sim.world.add(e, Owner, { player });
  sim.world.add(e, Health, { hitpoints: HITPOINTS, max: HITPOINTS });
  return e;
}

function stage(): { sim: Simulation; shooter: Entity; target: Entity } {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassCellMap(40, 4) });
  return { sim, shooter: settlerAt(sim, 1, ENEMY_PLAYER), target: settlerAt(sim, 3, HUMAN_PLAYER) };
}

/** A target ordered across the map, already on his way. */
function walkingStage() {
  const at = stage();
  at.sim.enqueueSetup({ kind: 'moveUnit', entity: at.target, x: GOAL.hx, y: GOAL.hy });
  for (let i = 0; i < WALK_TICKS; i++) at.sim.step();
  expect(at.sim.world.has(at.target, PathFollow)).toBe(true);
  return at;
}

function land(sim: Simulation, shooter: Entity, target: Entity, blow: Partial<LandingBlow> = {}): void {
  const pending: PendingHitReaction[] = [];
  const shot = { damage: BLOW, slow: SLOW, ...blow };
  resolveCombatHit(sim.world, ctxOf(sim), shooter, target, shot, pending, 'projectile');
}

const walkPace = (sim: Simulation, e: Entity): number => actionPacePct(sim.world, e, 'walk');
const xOf = (sim: Simulation, e: Entity): number => sim.world.get(e, Position).x;

describe("a shot's slow", () => {
  it('halves the walk of the body it wounds until its time is out, and nothing else he does', () => {
    const { sim, shooter, target } = stage();
    land(sim, shooter, target);
    expect(walkPace(sim, target)).toBe(HALF_PACE_PCT);
    expect(actionPacePct(sim.world, target, 'attack')).toBe(FULL_PACE_PCT);
    expect(actionPacePct(sim.world, target, 'work')).toBe(FULL_PACE_PCT);
    const { until } = sim.world.get(target, WalkSlow);
    while (sim.tick < until - 1) sim.step();
    expect(walkPace(sim, target)).toBe(HALF_PACE_PCT);
    sim.step();
    expect(walkPace(sim, target)).toBe(FULL_PACE_PCT);
  });

  it('takes its share of the pace the body has on its own', () => {
    const { sim, shooter, target } = stage();
    sim.world.add(target, ActionPace, { walk: 2 * FULL_PACE_PCT });
    land(sim, shooter, target);
    expect(walkPace(sim, target)).toBe(FULL_PACE_PCT);
  });

  it('starts its full time again on a new hit and never stacks', () => {
    const { sim, shooter, target } = stage();
    land(sim, shooter, target);
    const first = sim.world.get(target, WalkSlow).until;
    for (let i = 0; i < SLOW_TICKS / 2; i++) sim.step();
    land(sim, shooter, target);
    expect(sim.world.get(target, WalkSlow).until).toBe(first + SLOW_TICKS / 2);
    expect(walkPace(sim, target)).toBe(HALF_PACE_PCT);
  });

  it('keeps a walker on his way, order and all, only slower', () => {
    const slowed = walkingStage();
    const free = walkingStage();
    land(slowed.sim, slowed.shooter, slowed.target);
    const from = xOf(slowed.sim, slowed.target);
    for (let i = 0; i < SLOW_TICKS; i++) {
      slowed.sim.step();
      free.sim.step();
    }
    expect(slowed.sim.world.has(slowed.target, PlayerOrder)).toBe(true);
    expect(xOf(slowed.sim, slowed.target)).toBeGreaterThan(from);
    const behind = xOf(free.sim, free.target) - xOf(slowed.sim, slowed.target);
    expect(behind).toBeGreaterThan(0);
    for (let i = 0; i < MARCH_TICKS; i++) slowed.sim.step();
    expect(slowed.sim.world.has(slowed.target, WalkSlow)).toBe(false);
  });

  it('slows no one it does not wound', () => {
    const { sim, shooter, target } = stage();
    land(sim, shooter, target, { damage: 0 });
    expect(sim.world.has(target, WalkSlow)).toBe(false);
  });

  it('slows neither a vehicle nor a frozen body', () => {
    const { sim, shooter, target } = stage();
    const cart = createVehicle(sim.world, ctxOf(sim), {
      vehicleType: HANDCART,
      x: 12,
      y: 4,
      tribe: VIKING,
      owner: HUMAN_PLAYER,
    });
    if (cart === null) throw new Error('setup: the fixture holds no handcart');
    land(sim, shooter, cart);
    expect(sim.world.get(cart, Health).hitpoints).toBeLessThan(sim.world.get(cart, Health).max);
    expect(sim.world.has(cart, WalkSlow)).toBe(false);
    sim.enqueueSetup({ kind: 'debugChill', target, points: FROST_FULL });
    sim.step();
    land(sim, shooter, target);
    expect(sim.world.has(target, WalkSlow)).toBe(false);
  });

  it('rides on the shot of a weapon whose row names one', () => {
    const [weapon] = testContent().weapons;
    if (weapon === undefined) throw new Error('setup: the fixture holds no weapon');
    const bow: MissileWeapon = { ...weapon, munitionType: 1, speed: 8 };
    expect(missileOf(bow).slow).toBeUndefined();
    const seconds = 4;
    expect(missileOf({ ...bow, slowOnHit: { walkPacePct: HALF_PACE_PCT, seconds } }).slow).toEqual({
      walkPacePct: HALF_PACE_PCT,
      ticks: seconds * TICKS_PER_SECOND,
    });
  });
});

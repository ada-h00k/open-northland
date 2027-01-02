import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  CurrentAtomic,
  Equipment,
  FROST_FULL,
  Health,
  isFrozen,
  isHeldFast,
  MISC_EQUIP_SLOTS,
  MoveGoal,
  Owner,
  PathFollow,
  PlayerOrder,
  Position,
  SettlerNeeds,
  Stance,
} from '../../../../../../../src/components/index.js';
import type { Entity } from '../../../../../../../src/ecs/world.js';
import { cellAnchorNode, fx, Simulation } from '../../../../../../../src/index.js';
import { DRAIN_RELIEF_DRINK_LEVEL } from '../../../../../../../src/systems/lifecycle/needs/draughts.js';
import { onNodeCentre } from '../../../../../../../src/systems/movement/nav-state.js';
import { MILITARY_MODE } from '../../../../../../../src/systems/readviews/index.js';
import {
  ATTACKED_ATOMIC_ID,
  applyPendingHitReactions,
  CRITICAL_STUN_TICKS,
  type PendingHitReaction,
} from '../../../../../../../src/systems/settlers/atomics/effects/combat/hit/reaction.js';
import { resolveCombatHit } from '../../../../../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { createVehicle } from '../../../../../../../src/systems/vehicles/index.js';
import { testContent } from '../../../../../../fixtures/content.js';
import { ctxOf } from '../../../../../../fixtures/context.js';
import { settlerAt } from '../../../../../../fixtures/settler.js';
import { grassCellMap } from '../../../../../../fixtures/terrain.js';

// A thrown good's stun, landed on its own the way a missile's blow lands.

const VIKING = 1;
const WOODCUTTER = 1;
const MEAD = 13;
const HUMAN_PLAYER = 0;
const ENEMY_PLAYER = 1;
const HANDCART = 1;
const STUN_TICKS = 24;
const SHORT_STUN_TICKS = STUN_TICKS / 2;
/** Ticks into a hold at which more than {@link SHORT_STUN_TICKS} of it are left. */
const EARLY_TICKS = STUN_TICKS / 4;
/** Stands in for the victim until the stage is set. */
const NOBODY = 0 as Entity;
const HITPOINTS = 100;
const BLOW = 5;
/** Ticks a walker is let go before the blow, so it is mid-route. */
const WALK_TICKS = 14;
/** Ticks a walker may take to reach a node centre far enough along its route to stop there for mead. */
const NODE_BUDGET = 200;
/** Route stops a walk must be past before a stop for mead is allowed. */
const MEAD_STOP_LEGS = 3;
const GOAL = cellAnchorNode(10, 1);

function manAt(sim: Simulation, x: number, y: number): Entity {
  return settlerAt(sim, {
    jobType: WOODCUTTER,
    position: { x: fx.fromInt(x), y: fx.fromInt(y) },
    owner: HUMAN_PLAYER,
    hitpoints: HITPOINTS,
  });
}

/** The stage: a thrower of the other side and the target, both on one grass strip. */
function stage(): { sim: Simulation; thrower: Entity; target: Entity } {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassCellMap(12, 4) });
  const thrower = manAt(sim, 1, 1);
  sim.world.mut(thrower, Owner).player = ENEMY_PLAYER;
  return { sim, thrower, target: manAt(sim, 3, 1) };
}

/** A settler who fights, though no soldier, walking an errand of his own toward {@link GOAL} that no order
 *  of the player's gave him. A blow does not turn him on its striker as it turns a soldier. */
function errandWalker(sim: Simulation): Entity {
  const walker = manAt(sim, 3, 1);
  sim.world.add(walker, Stance, { mode: MILITARY_MODE.DEFEND, anchorCell: null });
  const cell = sim.terrain?.nodeAt(GOAL.hx, GOAL.hy);
  if (cell === undefined) throw new Error('setup: the fixture map has no goal cell');
  sim.world.add(walker, MoveGoal, { cell });
  for (let i = 0; i < WALK_TICKS; i++) sim.step();
  if (!sim.world.has(walker, PathFollow)) throw new Error('setup: the walker stands');
  return walker;
}

/** Land one stunning missile of `thrower` on `target` and apply what it leaves. */
function landStun(sim: Simulation, thrower: Entity, target: Entity, damage = BLOW): void {
  const pending: PendingHitReaction[] = [];
  const ctx = ctxOf(sim);
  resolveCombatHit(sim.world, ctx, thrower, target, { damage, stunTicks: STUN_TICKS }, pending, 'projectile');
  applyPendingHitReactions(sim.world, ctx, pending);
}

/** The ticks a body goes on being held from `gap` ticks into `first`, where `second` may strike it. */
function ticksHeldAfter(first: PendingHitReaction, gap: number, second?: PendingHitReaction): number {
  const { sim, target } = stage();
  applyPendingHitReactions(sim.world, ctxOf(sim), [{ ...first, victim: target }]);
  for (let i = 0; i < gap; i++) sim.step();
  if (second !== undefined) applyPendingHitReactions(sim.world, ctxOf(sim), [{ ...second, victim: target }]);
  let ticks = 0;
  for (; isHeldFast(sim.world, target); ticks++) sim.step();
  return ticks;
}

const stunned = (sim: Simulation, e: Entity): boolean =>
  sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'stunned';

describe("a thrown good's stun", () => {
  it('stops a walker where it is struck for its time, keeping his route and his order', () => {
    const { sim, thrower, target } = stage();
    const goal = cellAnchorNode(10, 1);
    sim.enqueueSetup({ kind: 'moveUnit', entity: target, x: goal.hx, y: goal.hy });
    for (let i = 0; i < WALK_TICKS; i++) sim.step();
    expect(sim.world.has(target, PathFollow)).toBe(true);

    landStun(sim, thrower, target);
    expect(sim.world.get(target, CurrentAtomic)).toMatchObject({ duration: STUN_TICKS });
    const stood = { ...sim.world.get(target, Position) };
    for (let i = 0; i < STUN_TICKS - 1; i++) sim.step();
    expect(stunned(sim, target)).toBe(true);
    expect(sim.world.get(target, Position)).toEqual(stood);
    expect(sim.world.has(target, PathFollow)).toBe(true);
    expect(sim.world.has(target, PlayerOrder)).toBe(true);

    for (let i = 0; i < WALK_TICKS; i++) sim.step();
    expect(stunned(sim, target)).toBe(false);
    expect(sim.world.get(target, Position)).not.toEqual(stood);
  });

  it('holds a walker struck on a node centre with his mead due, his order kept', () => {
    const { sim, thrower, target } = stage();
    const misc = new Array(MISC_EQUIP_SLOTS).fill(null);
    misc[0] = { goodType: MEAD, degreeOfUse: fx.fromInt(0) };
    sim.world.add(target, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc });
    sim.enqueueSetup({ kind: 'moveUnit', entity: target, x: GOAL.hx, y: GOAL.hy });
    const alongRoute = () =>
      onNodeCentre(sim.world, target) && (sim.world.tryGet(target, PathFollow)?.index ?? 0) > MEAD_STOP_LEGS;
    for (let i = 0; i < NODE_BUDGET && !alongRoute(); i++) sim.step();
    expect(alongRoute()).toBe(true);

    landStun(sim, thrower, target);
    const needs = sim.world.mut(target, SettlerNeeds);
    needs.hunger = DRAIN_RELIEF_DRINK_LEVEL;
    needs.asOf = sim.tick;
    for (let i = 0; i < STUN_TICKS - 1; i++) sim.step();
    expect(stunned(sim, target)).toBe(true);
    expect(sim.world.has(target, PlayerOrder)).toBe(true);
    expect(sim.world.get(target, Equipment).misc[0]).toEqual({ goodType: MEAD, degreeOfUse: fx.fromInt(0) });
  });

  it("keeps the errand's end a blow of the same tick raised, so he stands to fight after the stun", () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassCellMap(12, 4) });
    const walker = errandWalker(sim);
    // An earlier blow of the tick halted him before the axe's stun was collected.
    const pending: PendingHitReaction[] = [
      { kind: 'halt', victim: walker },
      { kind: 'stun', victim: walker, ticks: STUN_TICKS },
    ];
    applyPendingHitReactions(sim.world, ctxOf(sim), pending);
    expect(stunned(sim, walker)).toBe(true);
    expect(sim.world.has(walker, PathFollow)).toBe(false);
    expect(sim.world.has(walker, MoveGoal)).toBe(false);
  });

  it('ends that errand on a later blow of the stun too', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassCellMap(12, 4) });
    const walker = errandWalker(sim);
    addCurrentAtomic(sim.world, walker, {
      atomicId: ATTACKED_ATOMIC_ID,
      duration: STUN_TICKS,
      effect: { kind: 'stunned' },
      targetEntity: null,
      targetTile: null,
    });
    const thrower = manAt(sim, 1, 1);
    sim.world.mut(thrower, Owner).player = ENEMY_PLAYER;
    const pending: PendingHitReaction[] = [];
    const ctx = ctxOf(sim);
    resolveCombatHit(sim.world, ctx, thrower, walker, { damage: BLOW }, pending, 'projectile');
    applyPendingHitReactions(sim.world, ctx, pending);
    expect(stunned(sim, walker)).toBe(true);
    expect(sim.world.has(walker, PathFollow)).toBe(false);
  });

  it('starts its full time again on a body it already holds', () => {
    const { sim, thrower, target } = stage();
    landStun(sim, thrower, target);
    for (let i = 0; i < STUN_TICKS / 2; i++) sim.step();
    landStun(sim, thrower, target);
    for (let i = 0; i < STUN_TICKS - 1; i++) sim.step();
    expect(stunned(sim, target)).toBe(true);
    for (let i = 0; i < 2; i++) sim.step();
    expect(stunned(sim, target)).toBe(false);
  });

  it.each([
    ['stun', 'stun'],
    ['stun', 'shock'],
    ['shock', 'stun'],
    ['shock', 'shock'],
  ] as const)(
    'a %s with longer to run outlasts a fresh %s, and one with less gives way',
    (running, fresh) => {
      const long = { kind: running, victim: NOBODY, ticks: STUN_TICKS };
      const short = { kind: fresh, victim: NOBODY, ticks: SHORT_STUN_TICKS };
      expect(ticksHeldAfter(long, EARLY_TICKS, short)).toBe(ticksHeldAfter(long, EARLY_TICKS));
      expect(ticksHeldAfter(long, STUN_TICKS - EARLY_TICKS, short)).toBe(ticksHeldAfter(short, 0));
    },
  );

  it('never shortens ice and is never cut short by it', () => {
    const ice = { kind: 'chill', victim: NOBODY, points: FROST_FULL } as const;
    const frozenFor = ticksHeldAfter(ice, 0);
    for (const kind of ['stun', 'shock'] as const) {
      const hold = { kind, victim: NOBODY, ticks: CRITICAL_STUN_TICKS };
      expect(ticksHeldAfter(ice, EARLY_TICKS, hold)).toBe(frozenFor - EARLY_TICKS);
      expect(ticksHeldAfter(hold, EARLY_TICKS, ice)).toBe(frozenFor);
      expect(frozenFor).toBeGreaterThan(ticksHeldAfter(hold, 0));
    }
  });

  it('never holds a vehicle', () => {
    const { sim, thrower } = stage();
    const cart = createVehicle(sim.world, ctxOf(sim), {
      vehicleType: HANDCART,
      x: 12,
      y: 4,
      tribe: VIKING,
      owner: HUMAN_PLAYER,
    });
    if (cart === null) throw new Error('setup: the fixture holds no handcart');
    landStun(sim, thrower, cart);
    expect(sim.world.get(cart, Health).hitpoints).toBeLessThan(sim.world.get(cart, Health).max);
    expect(stunned(sim, cart)).toBe(false);
  });

  it('leaves a body it kills alone', () => {
    const { sim, thrower, target } = stage();
    landStun(sim, thrower, target, HITPOINTS);
    expect(sim.world.get(target, Health).hitpoints).toBe(0);
    expect(stunned(sim, target)).toBe(false);
  });

  it('leaves a frozen body frozen', () => {
    const { sim, thrower, target } = stage();
    sim.enqueueSetup({ kind: 'debugChill', target, points: FROST_FULL });
    sim.step();
    expect(isFrozen(sim.world, target)).toBe(true);
    landStun(sim, thrower, target);
    expect(isFrozen(sim.world, target)).toBe(true);
  });

  it('wins over the flinch the same blow raises', () => {
    const { sim, thrower, target } = stage();
    const pending: PendingHitReaction[] = [{ kind: 'flinch', victim: target, duration: 1 }];
    const ctx = ctxOf(sim);
    resolveCombatHit(
      sim.world,
      ctx,
      thrower,
      target,
      { damage: BLOW, stunTicks: STUN_TICKS },
      pending,
      'projectile',
    );
    applyPendingHitReactions(sim.world, ctx, pending);
    expect(sim.world.get(target, CurrentAtomic)).toMatchObject({
      duration: STUN_TICKS,
      effect: { kind: 'stunned' },
    });
  });
});

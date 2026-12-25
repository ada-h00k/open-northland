import { type ContentSet, IR_VERSION, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  CurrentAtomic,
  Health,
  isReloading,
  Owner,
  Position,
  Settler,
  Unloaded,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, Simulation } from '../../../src/index.js';
import { fightExperienceEffects } from '../../../src/systems/progression/fight-effects.js';
import { settlerIdentity } from '../../../src/systems/readviews/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { addSettlerOfTribe } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';

// A weapon that shoots as its clip opens and is loaded again in the rest of it (`reloadsAfterShot`).

const VIKING = 1;
const FRANK = 2;
const IDLE = 0;
const COIN = 3;
const SOLDIER = 31;
const CROSSBOWMAN = 60;
const BOLT = 6;
const CLIP_TICKS = 30;
const RELEASE_FRAME = 4;
const RELOAD_TICKS = CLIP_TICKS - RELEASE_FRAME;
const AIM_BONUS_PCT = 25;
/** True shots in a hundred of a man who has never fought, with a bow. */
const NOVICE_AIM_PCT = 11;
/** High enough that no man dies in a test. */
const HITPOINTS = 100_000;
const STUN_TICKS = 5;
const ATTACKED_ATOMIC_ID = 82;
/** Ticks that take in several clips. */
const WATCH_TICKS = 4 * CLIP_TICKS;
/** Ticks into the reload an order or a stun comes. */
const INTO_RELOAD = 3;

function content(): ContentSet {
  return parseContentSet(
    withLooks({
      manifest: { version: IR_VERSION, generatedFrom: { data: 'synthetic-reload-test' }, locale: 'eng' },
      goods: [
        { typeId: 0, id: 'none' },
        { typeId: COIN, id: 'coin' },
      ],
      jobs: [
        { typeId: IDLE, id: 'idle' },
        { typeId: SOLDIER, id: 'soldier_unarmed' },
        { typeId: CROSSBOWMAN, id: 'soldier_crossbow', baseJob: SOLDIER },
      ],
      buildings: [{ typeId: 1, id: 'headquarters', kind: 'storage' }],
      landscape: [{ typeId: 0, id: 'grass', walkable: true, buildable: true }],
      weapons: [
        {
          typeId: 22,
          id: 'crossbow',
          tribeType: VIKING,
          jobType: CROSSBOWMAN,
          mainType: 6,
          munitionType: BOLT,
          speed: 20,
          minRange: 3,
          maxRange: 20,
          damage: { '0': 1 },
          reloadsAfterShot: true,
          aimBonusPct: AIM_BONUS_PCT,
        },
      ],
      tribes: [
        {
          typeId: VIKING,
          id: 'viking',
          kind: 'civilization',
          atomicBindings: [{ jobType: CROSSBOWMAN, atomicId: 81, animation: 'viking_crossbow_attack' }],
          jobEnables: [{ jobType: CROSSBOWMAN, kind: 'good', targetId: COIN }],
        },
        {
          typeId: FRANK,
          id: 'frank',
          kind: 'civilization',
          atomicBindings: [],
          jobEnables: [{ jobType: CROSSBOWMAN, kind: 'good', targetId: COIN }],
        },
      ],
      atomicAnimations: [
        {
          id: 'viking_crossbow_attack',
          name: 'viking_crossbow_attack',
          length: CLIP_TICKS,
          events: [{ at: RELEASE_FRAME, type: 25 }],
        },
      ],
    }),
  );
}

function personAt(
  sim: Simulation,
  x: number,
  y: number,
  tribe: number,
  jobType: number,
  player: number,
): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  const sated = fx.fromInt(0);
  addSettlerOfTribe(sim, e, {
    tribe,
    jobType,
    hunger: sated,
    fatigue: sated,
    piety: sated,
    enjoyment: sated,
  });
  sim.world.add(e, Owner, { player });
  sim.world.add(e, Health, { hitpoints: HITPOINTS, max: HITPOINTS });
  return e;
}

/** A crossbowman with two enemies in his reach, each standing where he can hit neither with one bolt. */
function stage() {
  const sim = new Simulation({ seed: 1, content: content(), map: grassCellMap(24, 7) });
  const shooter = personAt(sim, 0, 3, VIKING, CROSSBOWMAN, 0);
  const first = personAt(sim, 6, 1, FRANK, IDLE, 1);
  const second = personAt(sim, 6, 5, FRANK, IDLE, 1);
  sim.enqueueSetup({ kind: 'attackUnit', entity: shooter, target: first });
  return { sim, shooter, first, second };
}

/** Step until the next bolt leaves, and the tick it left on with the man it was loosed at. */
function nextShot(sim: Simulation): { tick: number; target: number | null } {
  for (let i = 0; i < WATCH_TICKS; i++) {
    sim.step();
    for (const event of sim.events.current()) {
      if (event.kind === 'projectileLaunched') return { tick: sim.tick, target: event.target ?? null };
    }
  }
  throw new Error('no bolt loosed');
}

function stepBy(sim: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) sim.step();
}

describe('a weapon that reloads after its shot', () => {
  it('is loaded in the rest of the clip and shoots once a clip', () => {
    const { sim, shooter } = stage();
    const shot = nextShot(sim);
    expect(isReloading(sim.world, shooter)).toBe(true);
    stepBy(sim, RELOAD_TICKS);
    expect(sim.world.has(shooter, Unloaded)).toBe(false);
    expect(nextShot(sim).tick - shot.tick).toBeGreaterThanOrEqual(CLIP_TICKS);
  });

  it('is loaded to the end when its bearer is ordered to attack another man, whom he then shoots', () => {
    const undisturbed = stage();
    nextShot(undisturbed.sim);
    const due = nextShot(undisturbed.sim).tick;

    const { sim, shooter, first, second } = stage();
    expect(nextShot(sim).target).toBe(first);
    stepBy(sim, INTO_RELOAD);
    sim.enqueueSetup({ kind: 'attackUnit', entity: shooter, target: second });
    expect(nextShot(sim)).toEqual({ tick: due, target: second });
  });

  it('is loaded from the start of the reload after a stun that broke it, before the next shot', () => {
    const { sim, shooter } = stage();
    nextShot(sim);
    stepBy(sim, INTO_RELOAD);
    addCurrentAtomic(sim.world, shooter, {
      atomicId: ATTACKED_ATOMIC_ID,
      duration: STUN_TICKS,
      effect: { kind: 'stunned' },
      targetEntity: null,
      targetTile: null,
    });
    const stunnedAt = sim.tick;
    stepBy(sim, STUN_TICKS + 1);
    expect(sim.world.tryGet(shooter, CurrentAtomic)?.effect.kind).toBe('attack');
    expect(nextShot(sim).tick - stunnedAt).toBeGreaterThanOrEqual(STUN_TICKS + RELOAD_TICKS + RELEASE_FRAME);
  });

  it('does not guard a throw he makes with a reload still owed', () => {
    const { sim, shooter } = stage();
    nextShot(sim);
    const reload = sim.world.get(shooter, CurrentAtomic);
    if (reload.effect.kind !== 'attack' || reload.effect.projectile === undefined)
      throw new Error('setup: a shot');
    const { reloads: _, ...thrown } = reload.effect.projectile;
    addCurrentAtomic(sim.world, shooter, { ...reload, effect: { ...reload.effect, projectile: thrown } });
    expect(sim.world.has(shooter, Unloaded)).toBe(true);
    expect(isReloading(sim.world, shooter)).toBe(false);
  });

  it('is loaded again once he has left the trade', () => {
    const { sim, shooter } = stage();
    nextShot(sim);
    sim.enqueueSetup({ kind: 'setJob', entity: shooter, jobType: SOLDIER });
    stepBy(sim, CLIP_TICKS + 1);
    expect(sim.world.get(shooter, Settler).jobType).toBe(SOLDIER);
    expect(sim.world.has(shooter, Unloaded)).toBe(false);
  });

  it('adds its aim bonus to the true shots of its bearer', () => {
    const { sim, shooter } = stage();
    const identity = settlerIdentity(sim.world, sim.content, shooter);
    const { accuracyPct } = fightExperienceEffects(sim.content, identity, undefined, new Map());
    expect(accuracyPct).toBe(NOVICE_AIM_PCT + AIM_BONUS_PCT);
  });
});

import { type ContentSet, IR_VERSION, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  ensureEquipment,
  Health,
  Hiding,
  Owner,
  Position,
  Projectile,
  Stance,
  WALK_DIRECTION,
  WalkFacing,
  writeEquipSlot,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, nodeHxOfPosition, positionOfNode, Simulation, TICKS_PER_SECOND } from '../../../src/index.js';
import { MILITARY_MODE } from '../../../src/systems/readviews/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { addSettlerOfTribe } from '../../fixtures/settler.js';
import { grassNodeMap } from '../../fixtures/terrain.js';

// The first blow of a man who hid in the desert cloak. Hiding itself is hiding.test.ts's.

const VIKING = 1;
const FRANK = 2;
const OWN = 0;
const IDLE = 0;
const SOLDIER = 31;
const SWORDSMAN = 34;
const BOWMAN = 40;
const CLOAK = 92;
const JAVELIN = 8;
const AMULET = 54;
const ATTACK_ATOMIC = 81;
const ARROW = 1;
/** Longer than the while after it, or he would have hidden again. */
const HIDE_SECONDS = 5;
const MELEE_SECONDS = 3;
const SPRINGS_WITHIN = 4;
const RUSH = 200;
const DAMAGE = 100;
const RAISED = 150;
const HITPOINTS = 100_000;
const SWORD_LEN = 12;
/** The sword's clip strikes twice. */
const SWORD_FRAMES = [4, 8] as const;
/** A sword whose one blow comes down later than the while after hiding lasts. */
const SLOW_SWORD = { length: 60, frames: [50] } as const;
const BOW_LEN = 20;
const BOW_FRAME = 12;
const AT = { hx: 20, hy: 10 };
const BOW_RANGE = 12;
const BOW_REACH = 15;
const JAVELIN_RANGE = 5;
/** Long enough for three blows of any weapon here to come down. */
const WATCH_TICKS = 120;

function content(sword: { length: number; frames: readonly number[] }): ContentSet {
  const misc = (typeId: number, id: string, equip: object) => ({
    typeId,
    id,
    equip: { category: 'misc' as const, wears: false, ...equip },
  });
  const weapon = (typeId: number, jobType: number, row: object) => ({
    typeId,
    id: `weapon_${typeId}`,
    tribeType: VIKING,
    jobType,
    damage: { '0': DAMAGE },
    ...row,
  });
  const clip = (name: string, length: number, frames: readonly number[]) => ({
    id: name,
    name,
    length,
    events: frames.map((at) => ({ at, type: 25 })),
  });
  return parseContentSet(
    withLooks({
      manifest: { version: IR_VERSION, generatedFrom: { data: 'synthetic-ambush-test' }, locale: 'eng' },
      goods: [
        { typeId: 0, id: 'none' },
        misc(CLOAK, 'desert_cloak', {
          hidesAfterSeconds: HIDE_SECONDS,
          ambush: {
            damagePct: RAISED,
            meleeSeconds: MELEE_SECONDS,
            rushPacePct: RUSH,
            springsWithin: SPRINGS_WITHIN,
          },
        }),
        misc(AMULET, 'amulet_crithit', { criticalHit: { chancePct: 100, damagePct: RAISED } }),
        misc(JAVELIN, 'javelin', {
          wears: true,
          uses: 4,
          thrown: {
            clip: 'spear',
            minRange: 3,
            maxRange: 7,
            speed: 6,
            munitionType: ARROW,
            cooldownSeconds: 1,
            damage: { '0': DAMAGE },
          },
        }),
      ],
      jobs: [
        { typeId: IDLE, id: 'idle' },
        { typeId: SOLDIER, id: 'soldier_unarmed' },
        { typeId: SWORDSMAN, id: 'soldier_sword_short', baseJob: SOLDIER },
        { typeId: BOWMAN, id: 'soldier_bow_short', baseJob: SOLDIER },
      ],
      landscape: [{ typeId: 0, id: 'grass', walkable: true, buildable: true }],
      weapons: [
        weapon(7, SWORDSMAN, { mainType: 3, minRange: 1, maxRange: 1 }),
        weapon(16, BOWMAN, { mainType: 6, munitionType: ARROW, speed: 20, minRange: 2, maxRange: BOW_REACH }),
      ],
      tribes: [
        {
          typeId: VIKING,
          id: 'viking',
          kind: 'civilization',
          atomicBindings: [
            { jobType: SWORDSMAN, atomicId: ATTACK_ATOMIC, animation: 'sword_attack' },
            { jobType: BOWMAN, atomicId: ATTACK_ATOMIC, animation: 'bow_attack' },
          ],
        },
        { typeId: FRANK, id: 'frank', kind: 'civilization', atomicBindings: [] },
      ],
      atomicAnimations: [
        clip('sword_attack', sword.length, sword.frames),
        clip('bow_attack', BOW_LEN, [BOW_FRAME]),
      ],
    }),
  );
}

function manAt(sim: Simulation, hx: number, tribe: number, jobType: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, positionOfNode(hx, AT.hy));
  const sated = fx.fromInt(0);
  const needs = { hunger: sated, fatigue: sated, piety: sated, enjoyment: sated };
  addSettlerOfTribe(sim, e, { tribe, jobType, ...needs });
  sim.world.add(e, Health, { hitpoints: HITPOINTS, max: HITPOINTS });
  return e;
}

/** A man of `jobType` who has hidden in his cloak, with the goods of `carried` beside it. */
function ambusher(
  jobType: number,
  carried: readonly number[] = [],
  sword: Parameters<typeof content>[0] = { length: SWORD_LEN, frames: SWORD_FRAMES },
) {
  const sim = new Simulation({ seed: 1, content: content(sword), map: grassNodeMap(64, 32) });
  const man = manAt(sim, AT.hx, VIKING, jobType);
  sim.world.add(man, Owner, { player: OWN });
  sim.world.add(man, Stance, { mode: MILITARY_MODE.IGNORE, anchorCell: null });
  ensureEquipment(sim.world, man);
  for (const [slot, goodType] of [CLOAK, ...carried].entries())
    writeEquipSlot(sim.world, man, 'misc', slot, { goodType, degreeOfUse: fx.fromInt(0) });
  run(sim, HIDE_SECONDS * TICKS_PER_SECOND + 2);
  expect(sim.world.get(man, Hiding).seenBy).toBeDefined();
  return { sim, man };
}

/** An enemy of nobody's side `ahead` nodes before the ambusher, who stands still and faces him, so every blow
 *  lands at its own damage. */
function markAt(sim: Simulation, ahead: number): Entity {
  const mark = manAt(sim, AT.hx + ahead, FRANK, IDLE);
  sim.world.add(mark, WalkFacing, { direction: WALK_DIRECTION.W, target: WALK_DIRECTION.W });
  return mark;
}

const run = (sim: Simulation, ticks: number): void => {
  for (let i = 0; i < ticks; i++) sim.step();
};

/** Whether each blow landing on `mark` over the next ticks was raised, and whether any stunned it. What he
 *  learns of being struck takes a little off the later ones, so a raise reads as more than a plain blow. */
function blowsOn(sim: Simulation, mark: Entity, ticks = WATCH_TICKS) {
  const raised: boolean[] = [];
  let stunned = false;
  for (let i = 0; i < ticks; i++) {
    const before = sim.world.get(mark, Health).hitpoints;
    sim.step();
    const lost = before - sim.world.get(mark, Health).hitpoints;
    if (lost > 0) raised.push(lost > DAMAGE);
    if (sim.world.tryGet(mark, CurrentAtomic)?.effect.kind === 'stunned') stunned = true;
  }
  return { raised, stunned };
}

/** What each shot loosed over the next ticks carries, in the order they fly. */
function raisesOfShots(sim: Simulation): (number | undefined)[] {
  const shots = new Map<Entity, number | undefined>();
  for (let i = 0; i < WATCH_TICKS; i++) {
    sim.step();
    for (const e of sim.world.query(Projectile)) shots.set(e, sim.world.get(e, Projectile).ambushPct);
  }
  return [...shots.values()];
}

const attack = (sim: Simulation, entity: Entity, target: Entity): void =>
  sim.enqueueSetup({ kind: 'attackUnit', entity, target });

/** Have `man` show himself by a step, and stand again. */
function stepOut(sim: Simulation, man: Entity): void {
  sim.enqueueSetup({ kind: 'moveUnit', entity: man, x: AT.hx - 1, y: AT.hy });
  sim.step();
  expect(sim.world.get(man, Hiding).seenBy).toBeUndefined();
}

describe('the first blow out of hiding', () => {
  it('is raised once, of a clip of two blows the first alone, and stuns nobody', () => {
    const { sim } = ambusher(SWORDSMAN);
    const { raised, stunned } = blowsOn(sim, markAt(sim, 1));
    expect(raised[0]).toBe(true);
    expect(raised.length).toBeGreaterThan(SWORD_FRAMES.length);
    expect(raised.slice(1)).not.toContain(true);
    expect(stunned).toBe(false);
  });

  it('is an arrow drawn in hiding, and none drawn after he has shown himself', () => {
    const hidden = ambusher(BOWMAN);
    markAt(hidden.sim, BOW_RANGE);
    const raised = raisesOfShots(hidden.sim);
    expect(raised[0]).toBe(RAISED);
    expect(raised.length).toBeGreaterThan(1);
    expect(new Set(raised.slice(1))).toEqual(new Set([undefined]));

    const shown = ambusher(BOWMAN);
    stepOut(shown.sim, shown.man);
    attack(shown.sim, shown.man, markAt(shown.sim, BOW_RANGE));
    expect(new Set(raisesOfShots(shown.sim))).toEqual(new Set([undefined]));
  });

  it('is a javelin thrown from hiding, which leaves none to the sword', () => {
    const { sim, man } = ambusher(SWORDSMAN, [JAVELIN]);
    const mark = markAt(sim, JAVELIN_RANGE);
    attack(sim, man, mark);
    const { raised } = blowsOn(sim, mark, 2 * WATCH_TICKS);
    expect(raised[0]).toBe(true);
    expect(raised.length).toBeGreaterThan(1);
    expect(raised.slice(1)).not.toContain(true);
  });

  it('may be a hand-to-hand blow a while after he has come out, and no longer', () => {
    const firstBlowAfter = (ticks: number): boolean | undefined => {
      const { sim, man } = ambusher(SWORDSMAN);
      stepOut(sim, man);
      run(sim, ticks);
      const mark = markAt(sim, 0);
      attack(sim, man, mark);
      return blowsOn(sim, mark).raised[0];
    };
    expect(firstBlowAfter(TICKS_PER_SECOND)).toBe(true);
    expect(firstBlowAfter(MELEE_SECONDS * TICKS_PER_SECOND)).toBe(false);
  });

  it('is raised by when its swing begins, however long that takes to come down', () => {
    expect(SLOW_SWORD.frames[0]).toBeGreaterThan(MELEE_SECONDS * TICKS_PER_SECOND);
    const { sim, man } = ambusher(SWORDSMAN, [], SLOW_SWORD);
    stepOut(sim, man);
    const mark = markAt(sim, 0);
    attack(sim, man, mark);
    expect(blowsOn(sim, mark).raised[0]).toBe(true);
  });

  it('is not raised a second time by the critical hit of the amulet, which still stuns', () => {
    const { sim } = ambusher(SWORDSMAN, [AMULET]);
    const mark = markAt(sim, 1);
    // A blow that takes three quarters of his hitpoints stuns for certain.
    sim.world.add(mark, Health, { hitpoints: 2 * DAMAGE, max: 2 * DAMAGE });
    const before = sim.world.get(mark, Health).hitpoints;
    const { raised, stunned } = blowsOn(sim, mark, SWORD_FRAMES[0] + 2);
    expect(raised).toEqual([true]);
    expect(before - sim.world.get(mark, Health).hitpoints).toBe(RAISED);
    expect(stunned).toBe(true);
  });

  it('comes again once he has hidden anew', () => {
    const { sim } = ambusher(SWORDSMAN);
    const first = markAt(sim, 1);
    expect(blowsOn(sim, first).raised[0]).toBe(true);
    sim.world.destroy(first);
    run(sim, SWORD_LEN + HIDE_SECONDS * TICKS_PER_SECOND + 2);
    expect(blowsOn(sim, markAt(sim, 1)).raised[0]).toBe(true);
  });

  it('is worth waiting for: on guard he springs at whoever comes near enough, and at nobody farther off', () => {
    const { sim, man } = ambusher(SWORDSMAN);
    sim.world.mut(man, Stance).mode = MILITARY_MODE.DEFEND;
    const far = markAt(sim, SPRINGS_WITHIN + 1);
    run(sim, WATCH_TICKS);
    expect(sim.world.get(man, Hiding).seenBy).toBeDefined();
    sim.world.destroy(far);
    expect(blowsOn(sim, markAt(sim, SPRINGS_WITHIN)).raised[0]).toBe(true);
  });

  it('is shot from where he hides: on guard he does not walk out to whom his bow does not reach', () => {
    const { sim, man } = ambusher(BOWMAN);
    sim.world.mut(man, Stance).mode = MILITARY_MODE.DEFEND;
    markAt(sim, BOW_REACH + 1);
    run(sim, WATCH_TICKS);
    expect(sim.world.get(man, Hiding).seenBy).toBeDefined();
  });
});

describe('a fighter leaving his hiding', () => {
  /** How long each step takes a man of `jobType` sent off out of hiding. */
  const stepsOf = (jobType: number, prepare?: (sim: Simulation, man: Entity) => void): number[] => {
    const { sim, man } = ambusher(jobType);
    prepare?.(sim, man);
    sim.enqueueSetup({ kind: 'moveUnit', entity: man, x: AT.hx + FAR, y: AT.hy });
    const steps: number[] = [];
    let since = sim.tick;
    let hx = AT.hx;
    for (let i = 0; i < WATCH_TICKS; i++) {
      sim.step();
      const at = nodeHxOfPosition(sim.world.get(man, Position).x, sim.world.get(man, Position).y);
      if (at === hx) continue;
      steps.push(sim.tick - since);
      since = sim.tick;
      hx = at;
    }
    return steps.slice(1);
  };
  const FAR = 16;

  it('runs until the while for his first blow is over, and walks on at his own pace', () => {
    const plain = stepsOf(BOWMAN);
    const [usual] = plain;
    if (usual === undefined) throw new Error('he never walked');
    expect(new Set(plain)).toEqual(new Set([usual]));
    const steps = stepsOf(SWORDSMAN);
    expect(steps[0]).toBe(Math.ceil(usual / 2));
    expect(steps.at(-1)).toBe(usual);
    const running = steps.filter((ticks) => ticks < usual);
    expect(running.length * Math.ceil(usual / 2)).toBeLessThanOrEqual(
      MELEE_SECONDS * TICKS_PER_SECOND + usual,
    );
  });

  it('runs no further once that blow has landed', () => {
    const { sim, man } = ambusher(SWORDSMAN);
    expect(sim.world.get(man, Hiding).rushPacePct).toBe(RUSH);
    blowsOn(sim, markAt(sim, 1), SWORD_FRAMES[0] + 2);
    expect(sim.world.get(man, Hiding).rushPacePct).toBeUndefined();
  });
});

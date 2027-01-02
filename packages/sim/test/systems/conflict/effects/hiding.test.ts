import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  AttackOrder,
  addCurrentAtomic,
  Equipment,
  FOG_MODE,
  Health,
  Hiding,
  hasMetContact,
  hiddenFrom,
  Stance,
  writeEquipSlot,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  exportSaveGame,
  fx,
  restoreSimulation,
  Simulation,
  TICKS_PER_SECOND,
} from '../../../../src/index.js';
import { isFleeThreat, isValidTarget, keepsWildTarget } from '../../../../src/systems/conflict/targeting.js';
import { isTravelling } from '../../../../src/systems/movement/nav-state.js';
import { MILITARY_MODE, settlerIdentity } from '../../../../src/systems/readviews/index.js';
import { resolveCombatHit } from '../../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { VISION_CADENCE_TICKS } from '../../../../src/systems/vision/index.js';
import { allyVision } from '../../../fixtures/allies.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import { BEAR, fighterAtNode } from '../combat-system/support.js';
import { combatantAtNode } from '../stances/support.js';

const CLOAK = 90;
const SECONDS = 2;
const HIDE_TICKS = SECONDS * TICKS_PER_SECOND;
const OWN = 0;
const ENEMY = 1;
const ALLY = 2;
const BLOW = 10;
/** The fixture's soldier, whom an attack order gives an anchor to come back to. */
const SOLDIER = 31;
const LONGEST_FLIGHT_TICKS = 1000;
const LONGEST_FIGHT_TICKS = 2000;
/** A blow's clip, and one a man only passes the time with. */
const STRIKE_ATOMIC = 81;
const IDLE_ATOMIC = 1;
/** Where the cloaked man stands, and a row of nodes past the reach of any weapon here. */
const AT = { hx: 20, hy: 10 };
const FAR = 12;
const MAP = grassNodeMap(64, 32);
const HITPOINTS = 1000;

function cloakContent(): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected a good in testContent');
  const equip = { category: 'misc' as const, wears: false, hidesAfterSeconds: SECONDS };
  return {
    ...base,
    goods: [...base.goods, { ...sample, typeId: CLOAK, id: 'desert_cloak', atomics: {}, equip }],
  };
}

function setup() {
  const sim = new Simulation({ seed: 1, content: cloakContent(), map: MAP });
  const cloaked = combatantAtNode(sim, AT.hx, AT.hy, OWN, MILITARY_MODE.IGNORE, { hitpoints: HITPOINTS });
  sim.world.add(cloaked, Equipment, { tool: null, weapon: null, armor: null, boots: null, misc: wearing() });
  return { sim, cloaked };
}

const wearing = () => [{ goodType: CLOAK, degreeOfUse: fx.fromInt(0) }, null, null, null];

const run = (sim: Simulation, ticks: number): void => {
  for (let i = 0; i < ticks; i++) sim.step();
};

/** Keep `sim` running until the cloaked man has hidden. */
const hide = (sim: Simulation): void => run(sim, HIDE_TICKS + 2);

const enemyAt = (sim: Simulation, ahead: number): Entity =>
  combatantAtNode(sim, AT.hx + ahead, AT.hy, ENEMY, MILITARY_MODE.IGNORE);

const picks = (sim: Simulation, self: Entity, target: Entity): boolean =>
  isValidTarget(sim.world, ctxOf(sim), self, settlerIdentity(sim.world, sim.content, self), target);

describe('a good that hides who keeps still', () => {
  it('hides its bearer from the enemy and not from his own side, once he has kept still long enough', () => {
    const { sim, cloaked } = setup();
    const enemy = enemyAt(sim, FAR);
    run(sim, HIDE_TICKS - 1);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(false);
    expect(picks(sim, enemy, cloaked)).toBe(true);
    run(sim, 3);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(true);
    expect(hiddenFrom(sim.world, OWN, cloaked)).toBe(false);
    expect(picks(sim, enemy, cloaked)).toBe(false);
  });

  it('shows him to whoever stands on the next node, and hides him again when they leave', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    const near = enemyAt(sim, 1);
    sim.step();
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(false);
    expect(picks(sim, near, cloaked)).toBe(true);
    sim.world.destroy(near);
    enemyAt(sim, 2);
    sim.step();
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(true);
  });

  it('shows him as soon as he walks', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    sim.enqueueSetup({ kind: 'moveUnit', entity: cloaked, x: AT.hx + FAR, y: AT.hy });
    run(sim, 2);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(false);
  });

  it('shows him while he strikes, and not while he passes the time', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    const clip = { duration: HIDE_TICKS, targetEntity: null, targetTile: null };
    addCurrentAtomic(sim.world, cloaked, { ...clip, atomicId: IDLE_ATOMIC, effect: { kind: 'idle' } });
    sim.step();
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(true);

    const other = setup();
    hide(other.sim);
    const target = enemyAt(other.sim, FAR);
    addCurrentAtomic(other.sim.world, other.cloaked, {
      ...clip,
      atomicId: STRIKE_ATOMIC,
      effect: { kind: 'attack', target, damage: BLOW },
      targetEntity: target,
    });
    other.sim.step();
    expect(hiddenFrom(other.sim.world, ENEMY, other.cloaked)).toBe(false);
  });

  it('shows a man a blow lands on, who then has to keep still anew', () => {
    const { sim, cloaked } = setup();
    const enemy = enemyAt(sim, FAR);
    hide(sim);
    resolveCombatHit(sim.world, ctxOf(sim), enemy, cloaked, { damage: BLOW }, [], 'projectile');
    expect(sim.world.get(cloaked, Health).hitpoints).toBeLessThan(HITPOINTS);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(false);
    // He first runs from the archer, and with nobody left to run from stops at the end of his way.
    sim.world.destroy(enemy);
    let walked = 0;
    for (; isTravelling(sim.world, cloaked); walked++) {
      if (walked > LONGEST_FLIGHT_TICKS) throw new Error('he never stops');
      sim.step();
    }
    run(sim, HIDE_TICKS - 1);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(false);
    run(sim, 3);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(true);
  });

  it('leaves him in sight of an ally', () => {
    const { sim, cloaked } = setup();
    allyVision(sim, OWN, ALLY);
    hide(sim);
    expect(hiddenFrom(sim.world, ALLY, cloaked)).toBe(false);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(true);
  });

  it('hides him from a wild beast until it stands beside him', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    expect(hiddenFrom(sim.world, undefined, cloaked)).toBe(true);
    fighterAtNode(sim, AT.hx + 1, AT.hy, BEAR, null);
    sim.step();
    expect(hiddenFrom(sim.world, undefined, cloaked)).toBe(false);
    expect(hiddenFrom(sim.world, ENEMY, cloaked)).toBe(true);
  });

  it('ends the attack of a beast and the flight of a man it scared', () => {
    const { sim, cloaked } = setup();
    const bear = fighterAtNode(sim, AT.hx + FAR, AT.hy, BEAR, null);
    const enemy = enemyAt(sim, FAR);
    const scares = () =>
      isFleeThreat(
        sim.world,
        ctxOf(sim),
        enemy,
        settlerIdentity(sim.world, sim.content, enemy),
        cloaked,
        new Set(),
      );
    expect(keepsWildTarget(sim.world, bear, cloaked)).toBe(true);
    expect(scares()).toBe(true);
    sim.world.destroy(bear);
    hide(sim);
    const later = fighterAtNode(sim, AT.hx + FAR, AT.hy, BEAR, null);
    expect(keepsWildTarget(sim.world, later, cloaked)).toBe(false);
    expect(scares()).toBe(false);
  });

  it('lets a fighter on an attack march who comes upon him strike him down', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    const enemy = enemyAt(sim, FAR);
    sim.enqueueSetup({ kind: 'attackMoveUnit', entity: enemy, x: AT.hx - FAR, y: AT.hy });
    for (let i = 0; sim.world.isAlive(cloaked); i++) {
      if (i > LONGEST_FIGHT_TICKS) throw new Error('he outlives the fight');
      sim.step();
    }
  });

  it('takes no order to attack him, so nobody is walked up to a man he cannot see', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    const enemy = combatantAtNode(sim, AT.hx + FAR, AT.hy, ENEMY, MILITARY_MODE.DEFEND, { jobType: SOLDIER });
    sim.enqueueSetup({ kind: 'setStance', entity: enemy, mode: MILITARY_MODE.DEFEND });
    sim.step();
    const post = sim.world.get(enemy, Stance).anchorCell;
    sim.enqueueSetup({ kind: 'attackUnit', entity: enemy, target: cloaked });
    sim.step();
    expect(post).not.toBeNull();
    expect(sim.world.get(enemy, Stance).anchorCell).toBe(post);
    expect(sim.world.has(enemy, AttackOrder)).toBe(false);
  });

  it('drops an attack under way once its target hides', () => {
    const { sim, cloaked } = setup();
    const enemy = enemyAt(sim, FAR);
    sim.enqueueSetup({ kind: 'attackUnit', entity: enemy, target: cloaked });
    run(sim, HIDE_TICKS / 2);
    expect(sim.world.get(enemy, AttackOrder).target).toBe(cloaked);
    hide(sim);
    expect(sim.world.has(enemy, AttackOrder)).toBe(false);
  });

  it.each([FOG_MODE.CLASSIC, FOG_MODE.CLASSIC_FOG_OF_WAR])(
    'introduces him to nobody until he shows himself, in fog mode %i',
    (mode) => {
      const { sim, cloaked } = setup();
      sim.enqueueSetup({ kind: 'setFogMode', mode });
      hide(sim);
      enemyAt(sim, FAR);
      run(sim, VISION_CADENCE_TICKS * 2);
      expect(hasMetContact(sim.world, OWN, ENEMY)).toBe(true);
      expect(hasMetContact(sim.world, ENEMY, OWN)).toBe(false);
      expect(sim.world.verifyCaches()).toEqual([]);
      // He takes the cloak off where he stands, which moves nobody.
      writeEquipSlot(sim.world, cloaked, 'misc', 0, null);
      run(sim, VISION_CADENCE_TICKS + 1);
      expect(hasMetContact(sim.world, ENEMY, OWN)).toBe(true);
      expect(sim.world.verifyCaches()).toEqual([]);
    },
  );

  it('hides nobody who has put the good away', () => {
    const { sim, cloaked } = setup();
    hide(sim);
    writeEquipSlot(sim.world, cloaked, 'misc', 0, null);
    sim.step();
    expect(sim.world.has(cloaked, Hiding)).toBe(false);
  });

  it('runs on the same from a save taken while he waits to hide', () => {
    const { sim, cloaked } = setup();
    enemyAt(sim, FAR);
    run(sim, HIDE_TICKS / 2);
    const restored = restoreSimulation(exportSaveGame(sim), { content: sim.content, map: MAP });
    run(sim, HIDE_TICKS);
    run(restored, HIDE_TICKS);
    expect(hiddenFrom(restored.world, ENEMY, cloaked)).toBe(true);
    expect(restored.hashState()).toBe(sim.hashState());
  });
});

import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { actionPacePct, Equipment, Rage } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx, Simulation, TICKS_PER_SECOND } from '../../../../src/index.js';
import { RAGE_RENEWAL_SECONDS } from '../../../../src/systems/conflict/effects/rage.js';
import { resolveCombatHit } from '../../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { wieldWeaponGood } from '../../../../src/systems/settlers/atomics/effects/goods/weapon-class.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassCellMap } from '../../../fixtures/terrain.js';

const WOODCUTTER = 1;
const SOLDIER = 31;
const ARCHER = 40;
/** The bow as a weapon and as the good that arms a soldier as an {@link ARCHER}. */
const BOW = 91;
const BREW = 90;
const ARROW = 1;
const SIPS = 2;
const RAGE = {
  seconds: 10,
  attackPacePct: 150,
  walkPacePct: 120,
  damageTakenPct: 50,
  spentSeconds: 4,
  spentAttackPacePct: 80,
  spentWalkPacePct: 60,
};
const RAGE_TICKS = RAGE.seconds * TICKS_PER_SECOND;
const SPENT_TICKS = RAGE.spentSeconds * TICKS_PER_SECOND;
const FULL_PACE = 100;
const BLOW = 20;

function brewContent(soldiersShoot = false): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  const axe = base.weapons[0];
  const trade = base.jobs[0];
  if (sample === undefined || axe === undefined || trade === undefined)
    throw new Error('expected a good, a weapon and a job in testContent');
  return {
    ...base,
    jobs: [
      ...base.jobs,
      { ...trade, typeId: ARCHER, id: 'archer', plays: { profession: SOLDIER, armed: true } },
    ],
    goods: [
      ...base.goods,
      {
        ...sample,
        typeId: BREW,
        id: 'potion_berserker',
        atomics: {},
        equip: { category: 'misc', wears: true, uses: SIPS, rage: RAGE },
      },
      { ...sample, typeId: BOW, id: 'bow', atomics: {}, equip: { category: 'weapon', wears: false } },
    ],
    weapons: [
      ...base.weapons,
      {
        ...axe,
        typeId: BOW,
        id: 'test_bow',
        jobType: soldiersShoot ? SOLDIER : ARCHER,
        goodType: BOW,
        munitionType: ARROW,
      },
    ],
  };
}

function fighter(sim: Simulation, x: number, player: number, jobType = SOLDIER): Entity {
  return settlerAt(sim, {
    jobType,
    position: { x: fx.fromInt(x), y: fx.fromInt(1) },
    owner: player,
    hitpoints: 1000,
  });
}

function carryBrew(sim: Simulation, e: Entity): void {
  sim.world.add(e, Equipment, {
    tool: null,
    weapon: null,
    armor: null,
    boots: null,
    misc: [{ goodType: BREW, degreeOfUse: fx.fromInt(0) }, null, null, null],
  });
}

function strike(sim: Simulation, attacker: Entity, target: Entity): number {
  const wound = resolveCombatHit(sim.world, ctxOf(sim), attacker, target, { damage: BLOW }, [], 'melee');
  return wound !== null && 'damage' in wound ? wound.damage : 0;
}

function stepTicks(sim: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) sim.step();
}

describe('rage draught', () => {
  it('is drunk on a blow dealt or taken, quickens and shields, then leaves the body spent', () => {
    const sim = new Simulation({ seed: 1, content: brewContent(), map: grassCellMap(12, 4) });
    const striker = fighter(sim, 3, 0);
    const struck = fighter(sim, 4, 1);
    carryBrew(sim, striker);
    carryBrew(sim, struck);
    const plain = strike(sim, striker, struck);

    for (const e of [striker, struck]) {
      expect(sim.world.get(e, Rage).phase).toBe('raging');
      expect(actionPacePct(sim.world, e, 'attack')).toBe(RAGE.attackPacePct);
      expect(actionPacePct(sim.world, e, 'walk')).toBe(RAGE.walkPacePct);
      expect(actionPacePct(sim.world, e, 'work')).toBe(FULL_PACE);
    }
    // Fight experience from the blows shaves a point more, so the shield is read as a bound.
    const shielded = strike(sim, striker, struck);
    expect(shielded).toBeGreaterThan(0);
    expect(shielded * FULL_PACE).toBeLessThanOrEqual(plain * RAGE.damageTakenPct);
    // A blow early in the rage saves the second sip.
    expect(sim.world.get(striker, Equipment).misc[0]?.degreeOfUse).toBe(
      fx.div(fx.fromInt(1), fx.fromInt(SIPS)),
    );

    stepTicks(sim, RAGE_TICKS);
    expect(sim.world.get(striker, Rage).phase).toBe('spent');
    expect(actionPacePct(sim.world, striker, 'attack')).toBe(RAGE.spentAttackPacePct);
    expect(actionPacePct(sim.world, striker, 'walk')).toBe(RAGE.spentWalkPacePct);
    // A spent body takes blows whole and drinks nothing.
    expect(strike(sim, struck, striker)).toBeGreaterThan(shielded);
    expect(sim.world.get(striker, Equipment).misc[0]).not.toBeNull();

    stepTicks(sim, SPENT_TICKS);
    expect(sim.world.has(striker, Rage)).toBe(false);
  });

  it('extends the rage with the next sip on a blow in its last seconds', () => {
    const sim = new Simulation({ seed: 1, content: brewContent(), map: grassCellMap(12, 4) });
    const striker = fighter(sim, 3, 0);
    const struck = fighter(sim, 4, 1);
    carryBrew(sim, striker);
    strike(sim, striker, struck);
    const firstEnd = sim.world.get(striker, Rage).until;
    stepTicks(sim, RAGE_TICKS - RAGE_RENEWAL_SECONDS * TICKS_PER_SECOND);
    strike(sim, striker, struck);
    expect(sim.world.get(striker, Rage)).toMatchObject({ phase: 'raging', until: firstEnd + RAGE_TICKS });
    expect(sim.world.get(striker, Equipment).misc[0]).toBeNull();
  });

  it('gives way to the weakness at once, for its usual time, when its man takes up a weapon that shoots', () => {
    const sim = new Simulation({ seed: 1, content: brewContent(), map: grassCellMap(12, 4) });
    const striker = fighter(sim, 3, 0);
    carryBrew(sim, striker);
    strike(sim, striker, fighter(sim, 4, 1));
    stepTicks(sim, TICKS_PER_SECOND);
    expect(sim.world.get(striker, Rage).phase).toBe('raging');

    wieldWeaponGood(sim.world, ctxOf(sim), striker, BOW);
    const rearmedAt = sim.tick;
    sim.step();
    expect(sim.world.get(striker, Rage)).toMatchObject({
      phase: 'spent',
      attackPacePct: RAGE.spentAttackPacePct,
      walkPacePct: RAGE.spentWalkPacePct,
      damageTakenPct: FULL_PACE,
    });
    while (sim.world.has(striker, Rage)) sim.step();
    expect(sim.tick - rearmedAt).toBe(SPENT_TICKS + 1);
  });

  it('is never drunk by one armed at range, nor by one who is no fighter', () => {
    const sim = new Simulation({ seed: 1, content: brewContent(true), map: grassCellMap(12, 4) });
    const archer = fighter(sim, 3, 0);
    const civilian = fighter(sim, 5, 0, WOODCUTTER);
    const foe = fighter(sim, 4, 1, WOODCUTTER);
    for (const e of [archer, civilian]) {
      carryBrew(sim, e);
      strike(sim, foe, e);
      expect(sim.world.has(e, Rage)).toBe(false);
      expect(sim.world.get(e, Equipment).misc[0]?.degreeOfUse).toBe(fx.fromInt(0));
    }
  });
});

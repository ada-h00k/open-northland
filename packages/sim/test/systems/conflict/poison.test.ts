import type { EquipPoison } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Equipment,
  Health,
  Owner,
  Poison,
  Position,
  Projectile,
  playerCombatLedger,
  playerTally,
} from '../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, positionOfNode, Simulation } from '../../../src/index.js';
import { poison } from '../../../src/systems/conflict/poison.js';
import { REGENERATION_HITPOINTS_PER_TICK } from '../../../src/systems/index.js';
import { looseSettlerShot } from '../../../src/systems/settlers/atomics/effects/combat/hit/projectile-launch.js';
import { resolveCombatHit } from '../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const STRIKER_PLAYER = 0;
const VICTIM_PLAYER = 1;
const VIAL = 999;
const VIAL_USES = 4;
const DOSE: EquipPoison = { damagePct: 50, seconds: 4, healingPct: 50 };
const POOL = 10_000;
const BLOW = 200;
/** What the blow leaves in an unarmored body under {@link DOSE}. */
const BLOW_POISON = 100;
const UNUSED = fx.fromInt(0);
const ARROW = {
  munitionType: 1,
  speed: 4,
  hitSelf: false,
  area: false,
  damage: {},
  hitSounds: {},
  missSounds: {},
};

function poisonContent() {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good in testContent');
  const vial = {
    ...sample,
    typeId: VIAL,
    id: 'poison',
    weight: 0,
    atomics: {},
    equip: { category: 'misc' as const, wears: true, uses: VIAL_USES, poisonOnHit: DOSE },
  };
  return { ...base, goods: [...base.goods, vial] };
}

function personAt(sim: Simulation, x: number, player: number): Entity {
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
  sim.world.add(e, Health, { hitpoints: POOL, max: POOL });
  return e;
}

function carryVial(sim: Simulation, e: Entity): void {
  sim.world.add(e, Equipment, {
    tool: null,
    weapon: null,
    armor: null,
    boots: null,
    misc: [{ goodType: VIAL, degreeOfUse: UNUSED }, null, null, null],
  });
}

function usesSpent(sim: Simulation, e: Entity): number {
  const held = sim.world.get(e, Equipment).misc[0];
  return held == null ? VIAL_USES : Math.round(fx.toFloat(held.degreeOfUse) * VIAL_USES);
}

describe('poison', () => {
  it('leaves a share of each wounding melee blow in the victim and spends a use of the vial on it', () => {
    const sim = new Simulation({ seed: 1, content: poisonContent(), map: grassCellMap(12, 4) });
    const striker = personAt(sim, 3, STRIKER_PLAYER);
    const victim = personAt(sim, 4, VICTIM_PLAYER);
    carryVial(sim, striker);
    const ctx = ctxOf(sim);
    const strike = () => resolveCombatHit(sim.world, ctx, striker, victim, { damage: BLOW }, [], 'melee');

    strike();
    expect(sim.world.get(victim, Poison)).toMatchObject({
      pending: BLOW_POISON,
      perSecond: BLOW_POISON / DOSE.seconds,
    });
    strike();
    expect(sim.world.get(victim, Poison).pending).toBeGreaterThan(BLOW_POISON);
    expect(usesSpent(sim, striker)).toBe(2);
  });

  it('spends no use on a blow at what poison does not take in', () => {
    const sim = new Simulation({ seed: 1, content: poisonContent(), map: grassCellMap(12, 4) });
    const striker = personAt(sim, 3, STRIKER_PLAYER);
    const wall = sim.world.create();
    sim.world.add(wall, Position, { x: fx.fromInt(4), y: fx.fromInt(1) });
    sim.world.add(wall, Health, { hitpoints: POOL, max: POOL });
    carryVial(sim, striker);

    resolveCombatHit(sim.world, ctxOf(sim), striker, wall, { damage: BLOW }, [], 'melee');

    expect(sim.world.get(wall, Health).hitpoints).toBeLessThan(POOL);
    expect(sim.world.has(wall, Poison)).toBe(false);
    expect(usesSpent(sim, striker)).toBe(0);
  });

  it('leaves the poison an arrow carries without opening a vial', () => {
    const sim = new Simulation({ seed: 1, content: poisonContent(), map: grassCellMap(12, 4) });
    const archer = personAt(sim, 3, STRIKER_PLAYER);
    const victim = personAt(sim, 4, VICTIM_PLAYER);
    carryVial(sim, archer);
    const shot = { damage: BLOW, side: STRIKER_PLAYER, poison: DOSE };

    resolveCombatHit(sim.world, ctxOf(sim), archer, victim, shot, [], 'projectile');

    expect(sim.world.get(victim, Poison).pending).toBe(BLOW_POISON);
    expect(usesSpent(sim, archer)).toBe(0);
  });

  it('opens the vial as the arrow leaves the bow and sends its poison with the arrow', () => {
    const sim = new Simulation({ seed: 1, content: poisonContent(), map: grassCellMap(12, 4) });
    const archer = personAt(sim, 3, STRIKER_PLAYER);
    const victim = personAt(sim, 8, VICTIM_PLAYER);
    carryVial(sim, archer);

    looseSettlerShot(sim.world, ctxOf(sim), archer, archer, victim, ARROW, null, 0);

    expect(usesSpent(sim, archer)).toBe(1);
    const [arrow] = [...sim.world.query(Projectile)];
    if (arrow === undefined) throw new Error('expected the arrow in flight');
    expect(sim.world.get(arrow, Projectile).poison).toEqual(DOSE);
  });

  it('leaves the vial closed for an arrow at the place where its target fell', () => {
    const sim = new Simulation({ seed: 1, content: poisonContent(), map: grassCellMap(12, 4) });
    const archer = personAt(sim, 3, STRIKER_PLAYER);
    carryVial(sim, archer);

    looseSettlerShot(sim.world, ctxOf(sim), archer, archer, positionOfNode(16, 2), ARROW, null, 0);

    expect(usesSpent(sim, archer)).toBe(0);
    expect([...sim.world.query(Projectile)]).toHaveLength(1);
  });

  it('takes exactly what was left, a second at a time, and its death is the kill of the side that left it', () => {
    const sim = new Simulation({ seed: 1, content: poisonContent(), map: grassCellMap(12, 4) });
    const striker = personAt(sim, 3, STRIKER_PLAYER);
    const survivor = personAt(sim, 4, VICTIM_PLAYER);
    const doomed = personAt(sim, 6, VICTIM_PLAYER);
    sim.world.mut(survivor, Health).hitpoints = POOL / 2;
    sim.world.mut(doomed, Health).hitpoints = 1;
    // Left a tick after a beat, as most poison is.
    sim.step();
    const before = sim.world.get(survivor, Health).hitpoints;
    poison(sim.world, survivor, BLOW_POISON, DOSE, striker, STRIKER_PLAYER);
    poison(sim.world, doomed, BLOW_POISON, DOSE, striker, STRIKER_PLAYER);
    // The poisoner need not live to see it.
    sim.world.destroy(striker);

    for (let i = 0; i < DOSE.seconds * TICKS_PER_SECOND; i++) sim.step();

    // A body heals by itself meanwhile.
    const healed = DOSE.seconds * TICKS_PER_SECOND * REGENERATION_HITPOINTS_PER_TICK;
    expect(sim.world.get(survivor, Health).hitpoints).toBe(before - BLOW_POISON + healed);
    expect(sim.world.has(survivor, Poison)).toBe(false);
    expect(sim.world.isAlive(doomed)).toBe(false);
    expect(playerTally(sim.world, STRIKER_PLAYER).humansKilled).toBe(1);
    const lost = playerCombatLedger(sim.world, VICTIM_PLAYER);
    expect(lost.deaths.combat).toBe(1);
    expect(lost.lossesByKiller).toEqual(new Map([[STRIKER_PLAYER, 1]]));
    expect(playerCombatLedger(sim.world, STRIKER_PLAYER).kills.has(VICTIM_PLAYER)).toBe(true);
  });
});

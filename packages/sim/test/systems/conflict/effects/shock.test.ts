import type { EquipShock } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Armor,
  addCurrentAtomic,
  CurrentAtomic,
  Equipment,
  FROST_FULL,
  Health,
  isFrozen,
  isHeldFast,
  Owner,
  PathFollow,
  Position,
  Vehicle,
} from '../../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../../src/core/loop.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { cellAnchorNode, fx, Simulation } from '../../../../src/index.js';
import { shock } from '../../../../src/systems/conflict/effects/shock.js';
import { boltStrikes } from '../../../../src/systems/equipment/index.js';
import { ARMOR_MATERIAL } from '../../../../src/systems/readviews/index.js';
import {
  applyPendingHitReactions,
  type PendingHitReaction,
  resolveCombatHit,
} from '../../../../src/systems/settlers/atomics/effects/combat/index.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/needs.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassCellMap } from '../../../fixtures/terrain.js';

const THUNDER_AMULET = 999;
const DEFENCE_AMULET = 998;
const WOODCUTTER = 1;
const SWING_ATOMIC = 81;
const HP = 10_000;
const BLOW = 100;
const SHARED_BOLT = { chancePctPerTenth: 4, damagePct: 50, holdSeconds: 1 };
const LONG_STUN = 3 * TICKS_PER_SECOND;
const SHOCK: EquipShock = {
  damagePct: 15,
  metalFactor: 2,
  // A blow of the tests takes a hundredth of the full hitpoints: certain here, one in a thousand below.
  bolt: { chancePctPerTenth: 1000, damagePct: 50, holdSeconds: 1 },
};
const NO_BOLT: EquipShock = { ...SHOCK, bolt: { ...SHOCK.bolt, chancePctPerTenth: 1 } };

const woodcutterAt = (sim: Simulation, x: number): Entity =>
  settlerAt(sim, { jobType: WOODCUTTER, position: { x: fx.fromInt(x), y: fx.fromInt(1) } });

/** A striker with two amulets of `carried`, or none for null, and an enemy to strike. */
function fight(carried: EquipShock | null) {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected a good in testContent');
  const amulet = {
    ...sample,
    typeId: THUNDER_AMULET,
    id: 'amulet_thunder',
    weight: 0,
    atomics: {},
    equip: { category: 'misc' as const, wears: false, shockOnHit: carried ?? SHOCK },
  };
  const defence = {
    ...amulet,
    typeId: DEFENCE_AMULET,
    id: 'amulet_defense',
    equip: { category: 'misc' as const, wears: false, damageTakenPct: 50 },
  };
  const content = { ...base, goods: [...base.goods, amulet, defence] };
  const sim = new Simulation({ seed: 3, content, map: grassCellMap(12, 4) });
  const attacker = woodcutterAt(sim, 4);
  const target = woodcutterAt(sim, 3);
  sim.world.add(attacker, Health, { hitpoints: HP, max: HP });
  sim.world.add(target, Health, { hitpoints: HP, max: HP });
  sim.world.add(target, Owner, { player: 1 });
  const slot = { goodType: THUNDER_AMULET, degreeOfUse: fx.fromInt(0) };
  if (carried !== null) {
    const misc = [slot, { ...slot }];
    sim.world.add(attacker, Equipment, { tool: null, weapon: null, armor: null, boots: null, misc });
  }
  return { sim, attacker, target };
}

/** Land one blow and its reactions; answers what it took. */
function strike(sim: Simulation, attacker: Entity, target: Entity): number {
  const before = sim.world.get(target, Health).hitpoints;
  const pending: PendingHitReaction[] = [];
  const undirected = { damage: BLOW, undirected: true as const };
  resolveCombatHit(sim.world, ctxOf(sim), attacker, target, undirected, pending, 'melee');
  applyPendingHitReactions(sim.world, ctxOf(sim), pending);
  return before - sim.world.get(target, Health).hitpoints;
}

const heldBy = (sim: Simulation, e: Entity) => sim.world.tryGet(e, CurrentAtomic)?.effect;

describe('electric blows', () => {
  it('add their share once however many amulets, and twice that into metal armour', () => {
    const plain = fight(null);
    const taken = strike(plain.sim, plain.attacker, plain.target);
    const body = fight(NO_BOLT);
    expect(strike(body.sim, body.attacker, body.target)).toBe(taken + 15);
    const mailed = fight(NO_BOLT);
    mailed.sim.world.add(mailed.target, Armor, { armorClass: ARMOR_MATERIAL.CHAIN });
    expect(strike(mailed.sim, mailed.attacker, mailed.target)).toBe(taken + 30);
  });

  it('bring a bolt that wounds, breaks the swing and holds its pose, then lets go', () => {
    const { sim, attacker, target } = fight(SHOCK);
    addCurrentAtomic(sim.world, target, {
      atomicId: SWING_ATOMIC,
      duration: 20,
      effect: { kind: 'attack', target: attacker, damage: BLOW },
      targetEntity: attacker,
      targetTile: null,
    });
    expect(strike(sim, attacker, target)).toBe(BLOW + 15 + 50);
    const caught = { kind: 'shocked', pose: { atomicId: SWING_ATOMIC, duration: 20 } };
    expect(heldBy(sim, target)).toMatchObject(caught);
    strike(sim, attacker, target); // a second bolt keeps the pose of the first
    expect(heldBy(sim, target)).toMatchObject(caught);
    expect(sim.world.get(target, CurrentAtomic).duration).toBe(TICKS_PER_SECOND);
  });

  it('call a bolt in step with the share of full hitpoints a blow takes', () => {
    const bolts = (damage: number, blows: number): number => {
      const { sim } = fight(null);
      let struck = 0;
      for (let i = 0; i < blows; i++) if (boltStrikes(ctxOf(sim), SHARED_BOLT, damage, HP)) struck++;
      return struck;
    };
    // The same hitpoints in 4000 quick blows or 400 slow ones: some 80 bolts either way.
    const quick = bolts(HP / 20, 4000);
    const slow = bolts(HP / 2, 400);
    for (const struck of [quick, slow]) expect(Math.abs(struck - 80)).toBeLessThan(25);
  });

  it('count the share by what the blow takes of the full hitpoints, the bolt apart', () => {
    const bolt = { chancePctPerTenth: 200, damagePct: 900, holdSeconds: 1 };
    const { sim, attacker, target } = fight({ damagePct: 1, metalFactor: 1, bolt });
    const misc = [{ goodType: DEFENCE_AMULET, degreeOfUse: fx.fromInt(0) }];
    sim.world.add(target, Equipment, { tool: null, weapon: null, armor: null, boots: null, misc });
    let struck = 0;
    for (let i = 0; i < 400; i++) {
      sim.world.mut(target, Health).hitpoints = HP / 2;
      if (strike(sim, attacker, target) > BLOW) struck++;
    }
    // 50 of 10000 is half a percent, so one blow in ten. Of the 5000 left, or unhalved, it would be two.
    expect(Math.abs(struck - 40)).toBeLessThan(15);
  });

  it('spare a vehicle', () => {
    const { sim, attacker, target } = fight(SHOCK);
    const plain = fight(null);
    for (const side of [{ sim, target }, plain]) {
      side.sim.world.add(side.target, Vehicle, {} as never);
    }
    expect(strike(sim, attacker, target)).toBe(strike(plain.sim, plain.attacker, plain.target));
    expect(heldBy(sim, target)).toBeUndefined();
  });

  it('leave a body frozen or stunned for longer as it is', () => {
    const { sim, target } = fight(null);
    addCurrentAtomic(sim.world, target, {
      atomicId: SWING_ATOMIC,
      duration: LONG_STUN,
      effect: { kind: 'stunned' },
      targetEntity: null,
      targetTile: null,
    });
    shock(sim.world, ctxOf(sim), target, TICKS_PER_SECOND);
    expect(heldBy(sim, target)?.kind).toBe('stunned');
    sim.enqueueSetup({ kind: 'debugChill', target, points: FROST_FULL });
    sim.step();
    shock(sim.world, ctxOf(sim), target, TICKS_PER_SECOND);
    expect(isFrozen(sim.world, target)).toBe(true);
  });

  it('hold a march for the second and let it walk on', () => {
    const { sim, target } = fight(null);
    const goal = cellAnchorNode(9, 1);
    sim.enqueueSetup({ kind: 'moveUnit', entity: target, x: goal.hx, y: goal.hy });
    for (let i = 0; i < 14; i++) sim.step();
    sim.enqueueSetup({ kind: 'debugShock', target, ticks: TICKS_PER_SECOND });
    sim.step();
    expect(sim.events.current().some((event) => event.kind === 'lightningStruck')).toBe(true);
    const stood = { ...sim.world.get(target, Position) };
    for (let i = 0; i < TICKS_PER_SECOND - 2; i++) sim.step();
    expect(sim.world.get(target, Position)).toEqual(stood);
    expect(isHeldFast(sim.world, target) && sim.world.has(target, PathFollow)).toBe(true);
    for (let i = 0; i < 400; i++) sim.step();
    expect(sim.world.get(target, Position).x).toBeGreaterThan(stood.x + fx.fromInt(2));
  });
});

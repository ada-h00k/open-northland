import type { EquipFire, EquipPoison } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Ablaze,
  Armor,
  addPerson,
  DivineCare,
  Equipment,
  Health,
  Owner,
  Poison,
  Position,
  Projectile,
  playerTally,
} from '../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, Simulation } from '../../../src/index.js';
import { setAblaze } from '../../../src/systems/conflict/ablaze.js';
import { poison } from '../../../src/systems/conflict/poison.js';
import { REGENERATION_HITPOINTS_PER_TICK } from '../../../src/systems/index.js';
import { ARMOR_MATERIAL } from '../../../src/systems/readviews/index.js';
import { looseSettlerShot } from '../../../src/systems/settlers/atomics/effects/combat/hit/projectile-launch.js';
import type { PendingHitReaction } from '../../../src/systems/settlers/atomics/effects/combat/hit/reaction.js';
import { resolveCombatHit } from '../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const STRIKER_PLAYER = 0;
const VICTIM_PLAYER = 1;
const AMULET = 999;
const DOSE: EquipPoison = { damagePct: 50, seconds: 4, healingPct: 50 };
const FIRE: EquipFire = { damagePct: 10, burnPct: 20, seconds: 4, unmailedPct: 200 };
const POOL = 10_000;
const BLOW = 200;
const ARROW = {
  munitionType: 1,
  speed: 4,
  hitSelf: false,
  area: false,
  damage: { '0': BLOW },
  hitSounds: {},
  missSounds: {},
};

function fireContent() {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good in testContent');
  const amulet = {
    ...sample,
    typeId: AMULET,
    id: 'amulet_fire',
    weight: 0,
    atomics: {},
    equip: { category: 'misc' as const, wears: false, fireOnHit: FIRE },
  };
  return { ...base, goods: [...base.goods, amulet] };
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

function carryAmulet(sim: Simulation, e: Entity): void {
  sim.world.add(e, Equipment, {
    tool: null,
    weapon: null,
    armor: null,
    boots: null,
    misc: [{ goodType: AMULET, degreeOfUse: fx.fromInt(0) }, null, null, null],
  });
}

function duel() {
  const sim = new Simulation({ seed: 1, content: fireContent(), map: grassCellMap(12, 4) });
  const striker = personAt(sim, 3, STRIKER_PLAYER);
  const victim = personAt(sim, 4, VICTIM_PLAYER);
  carryAmulet(sim, striker);
  const lost = () => POOL - sim.world.get(victim, Health).hitpoints;
  return { sim, striker, victim, lost };
}

describe('a fiery blow', () => {
  it.each([
    ['chain', ARMOR_MATERIAL.CHAIN, 20, 40],
    ['plate', ARMOR_MATERIAL.PLATE, 20, 40],
    ['leather', ARMOR_MATERIAL.LEATHER, 40, 80],
    ['a tunic', ARMOR_MATERIAL.WOOL, 40, 80],
    ['no armor', ARMOR_MATERIAL.NONE, 40, 80],
  ])('adds its share at once and leaves the rest burning on a man in %s', (_, armorClass, hit, burn) => {
    const { sim, striker, victim, lost } = duel();
    if (armorClass !== ARMOR_MATERIAL.NONE) sim.world.add(victim, Armor, { armorClass });
    resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage: BLOW }, [], 'melee');
    expect(lost()).toBe(BLOW + hit);
    expect(sim.world.get(victim, Ablaze)).toMatchObject({ pending: burn, perSecond: burn / FIRE.seconds });
  });

  it('adds nothing to a blow at a wall', () => {
    const { sim, striker } = duel();
    const wall = sim.world.create();
    sim.world.add(wall, Position, { x: fx.fromInt(4), y: fx.fromInt(1) });
    sim.world.add(wall, Health, { hitpoints: POOL, max: POOL });
    resolveCombatHit(sim.world, ctxOf(sim), striker, wall, { damage: BLOW }, [], 'melee');
    expect(sim.world.get(wall, Health).hitpoints).toBe(POOL - BLOW);
    expect(sim.world.has(wall, Ablaze)).toBe(false);
  });

  it('flies with an arrow and lights the man it lands on, though its shooter has since died', () => {
    const { sim, striker, victim, lost } = duel();
    looseSettlerShot(sim.world, ctxOf(sim), striker, striker, victim, ARROW, null, 0);
    sim.world.destroy(striker);
    while ([...sim.world.query(Projectile)].length > 0) sim.step();
    expect(lost()).toBeGreaterThanOrEqual(BLOW);
    expect(sim.world.get(victim, Ablaze).pending).toBe(80);
  });

  it('chills and poisons no more for its fire', () => {
    const marks = (fiery: boolean) => {
      const { sim, striker, victim } = duel();
      if (!fiery) sim.world.remove(striker, Equipment);
      const pending: PendingHitReaction[] = [];
      const poisoned = { damage: BLOW, side: STRIKER_PLAYER, frostOnHitPct: 100, poison: DOSE };
      const shot = { ...poisoned, ...(fiery ? { fireOnHit: FIRE } : {}) };
      resolveCombatHit(sim.world, ctxOf(sim), striker, victim, shot, pending, 'projectile');
      return [pending.find(({ kind }) => kind === 'chill'), sim.world.get(victim, Poison).pending];
    };
    expect(marks(true)).toEqual(marks(false));
  });

  it('burns no one with a siege stone its bearer commands', () => {
    const { sim, striker, victim, lost } = duel();
    const stone = { damage: BLOW, side: STRIKER_PLAYER, vehicleShot: true, fireOnHit: FIRE };
    resolveCombatHit(sim.world, ctxOf(sim), striker, victim, stone, [], 'projectile');
    expect(lost()).toBe(BLOW);
    expect(sim.world.has(victim, Ablaze)).toBe(false);
  });

  it('leaves a man Divine Care saved from it unburnt', () => {
    const { sim, striker, victim } = duel();
    setAblaze(sim.world, victim, BLOW, FIRE.seconds, striker, STRIKER_PLAYER);
    sim.world.mut(victim, Health).hitpoints = 1;
    sim.world.add(victim, DivineCare, { until: sim.tick + TICKS_PER_SECOND, leftPct: 10 });
    resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage: BLOW }, [], 'melee');
    expect(sim.world.get(victim, Health).hitpoints).toBe(POOL / 10);
    expect(sim.world.has(victim, Ablaze)).toBe(false);
  });
});

describe('a body alight', () => {
  it('burns beside the poison in it and dies as the kill of the side that lit it', () => {
    const { sim, striker, victim: survivor } = duel();
    const doomed = personAt(sim, 6, VICTIM_PLAYER);
    sim.world.mut(survivor, Health).hitpoints = POOL / 2;
    sim.world.mut(doomed, Health).hitpoints = 1;
    // Lit a tick after a beat, as most fires are.
    sim.step();
    const before = sim.world.get(survivor, Health).hitpoints;
    setAblaze(sim.world, survivor, 400, FIRE.seconds, striker, STRIKER_PLAYER);
    poison(sim.world, survivor, 100, DOSE, striker, STRIKER_PLAYER);
    setAblaze(sim.world, doomed, 400, FIRE.seconds, striker, STRIKER_PLAYER);

    for (let i = 0; i < FIRE.seconds * TICKS_PER_SECOND; i++) sim.step();

    // A body heals by itself meanwhile.
    const healed = FIRE.seconds * TICKS_PER_SECOND * REGENERATION_HITPOINTS_PER_TICK;
    expect(sim.world.get(survivor, Health).hitpoints).toBe(before - 500 + healed);
    expect(sim.world.has(survivor, Ablaze)).toBe(false);
    expect(sim.world.isAlive(doomed)).toBe(false);
    expect(playerTally(sim.world, STRIKER_PLAYER).humansKilled).toBe(1);
  });
});

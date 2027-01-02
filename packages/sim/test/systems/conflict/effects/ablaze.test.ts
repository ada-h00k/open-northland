import type { BlazeSize, EquipFire, EquipPoison } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Ablaze,
  Armor,
  addWildlife,
  Building,
  Damaged,
  DivineCare,
  Equipment,
  FatalBlow,
  Health,
  Owner,
  Palisade,
  Poison,
  Position,
  Projectile,
  playerTally,
  setCustomRules,
  UnderConstruction,
  Vehicle,
} from '../../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../../src/core/loop.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  exportSaveGame,
  fx,
  ONE,
  parseSaveGame,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../../src/index.js';
import {
  ablazeSystem,
  type Blaze,
  fireTargetOf,
  ignitionChances,
  setAblaze,
} from '../../../../src/systems/conflict/effects/ablaze.js';
import { poison } from '../../../../src/systems/conflict/effects/poison.js';
import { REGENERATION_HITPOINTS_PER_TICK } from '../../../../src/systems/index.js';
import { ARMOR_MATERIAL } from '../../../../src/systems/readviews/index.js';
import { looseSettlerShot } from '../../../../src/systems/settlers/atomics/effects/combat/hit/projectile-launch.js';
import type { PendingHitReaction } from '../../../../src/systems/settlers/atomics/effects/combat/hit/reaction.js';
import { resolveCombatHit } from '../../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassCellMap } from '../../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const HOUSE = 1;
const STRIKER_PLAYER = 0;
const VICTIM_PLAYER = 1;
const WOLF = 2;
const AMULET = 999;
/** A defence amulet, and the percents it and the damage rule let through. */
const GUARD = 998;
/** A thunder amulet whose bolt never fails to come, and the percents it adds to a blow. */
const THUNDER = 997;
/** A jar that sets every shot alight, to strike with {@link JAR_FIRE}. */
const JAR = 996;
const SHOCK_PCT = 20;
const BOLT_PCT = 30;
const GUARDED_PCT = 50;
const RULED_PCT = 150;
const MAP = grassCellMap(12, 4);
const DOSE: EquipPoison = { damagePct: 50, seconds: 4, healingPct: 50 };
const SECONDS = 4;
/** Lights a fire with every blow. */
const FIRE: EquipFire = {
  damage: 20,
  ignite: { bare: 100, metal: 100, structure: 100 },
  small: { burn: 40, seconds: SECONDS },
  big: { burn: 400, seconds: SECONDS },
  house: { small: { burn: 80, seconds: 4 }, big: { burn: 800, seconds: 4 } },
  vehicle: { small: { burn: 20, seconds: 4 }, big: { burn: 200, seconds: 4 } },
};
const JAR_FIRE: EquipFire = { ...FIRE, damage: 0 };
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
  const guard = {
    ...amulet,
    typeId: GUARD,
    id: 'amulet_defense',
    equip: { category: 'misc' as const, wears: false, damageTakenPct: GUARDED_PCT },
  };
  const thunder = {
    ...amulet,
    typeId: THUNDER,
    id: 'amulet_thunder',
    equip: {
      category: 'misc' as const,
      wears: false,
      shockOnHit: {
        damagePct: SHOCK_PCT,
        metalFactor: 2,
        bolt: { chancePctPerTenth: POOL, damagePct: BOLT_PCT, holdSeconds: 1 },
      },
    },
  };
  const jar = {
    ...amulet,
    typeId: JAR,
    id: 'greek_fire',
    equip: {
      category: 'misc' as const,
      wears: true,
      uses: 100,
      burningShots: JAR_FIRE,
    },
  };
  return { ...base, goods: [...base.goods, amulet, guard, thunder, jar] };
}

function personAt(sim: Simulation, x: number, player: number): Entity {
  return settlerAt(sim, {
    jobType: WOODCUTTER,
    position: { x: fx.fromInt(x), y: fx.fromInt(1) },
    owner: player,
    hitpoints: POOL,
  });
}

function structureAt(sim: Simulation, kind: 'house' | 'vehicle'): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(4), y: fx.fromInt(1) });
  sim.world.add(e, Owner, { player: VICTIM_PLAYER });
  sim.world.add(e, Health, { hitpoints: POOL, max: POOL });
  if (kind === 'vehicle') sim.world.add(e, Vehicle, {} as never);
  else sim.world.add(e, Building, { ...standingHouse(sim.content, HOUSE, VIKING), built: ONE, level: 0 });
  return e;
}

function carry(sim: Simulation, e: Entity, ...goodTypes: readonly number[]): void {
  sim.world.add(e, Equipment, {
    tool: null,
    weapon: null,
    armor: null,
    boots: null,
    misc: goodTypes.map((goodType) => ({ goodType, degreeOfUse: fx.fromInt(0) })),
  });
}

function duel() {
  const sim = new Simulation({ seed: 1, content: fireContent(), map: MAP });
  const striker = personAt(sim, 3, STRIKER_PLAYER);
  const victim = personAt(sim, 4, VICTIM_PLAYER);
  carry(sim, striker, AMULET);
  const lost = () => POOL - sim.world.get(victim, Health).hitpoints;
  return { sim, striker, victim, lost };
}

const blaze = (size: BlazeSize, hitpoints: number): Blaze => ({ size, hitpoints, seconds: SECONDS });

describe('a fiery blow', () => {
  it.each([
    ['chain', ARMOR_MATERIAL.CHAIN, 'metal'],
    ['plate', ARMOR_MATERIAL.PLATE, 'metal'],
    ['leather', ARMOR_MATERIAL.LEATHER, 'bare'],
    ['a tunic', ARMOR_MATERIAL.WOOL, 'bare'],
    ['no armor', ARMOR_MATERIAL.NONE, 'bare'],
  ] as const)('burns a man in %s for the same amounts, by the chance of his armor', (_, armorClass, by) => {
    expect(fireTargetOf(armorClass)).toBe(by);
    for (const damage of [1, BLOW / 2]) {
      const { sim, striker, victim, lost } = duel();
      if (armorClass !== ARMOR_MATERIAL.NONE) sim.world.add(victim, Armor, { armorClass });
      resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage }, [], 'melee');
      expect(lost()).toBe(damage + FIRE.damage);
      const { burn } = FIRE.small;
      expect(sim.world.get(victim, Ablaze)).toMatchObject({
        size: 'small',
        pending: burn,
        perSecond: burn / SECONDS,
      });
    }
  });

  it('lights more often the more health the blow took, and more of those fires are big', () => {
    const fire = { ...FIRE, ignite: { bare: 30, metal: 10, structure: 20 } };
    expect(ignitionChances(fire, 'bare', 0, POOL)).toEqual({ big: 0, small: 30 });
    expect(ignitionChances(fire, 'metal', 0, POOL)).toEqual({ big: 0, small: 10 });
    expect(ignitionChances(fire, 'bare', POOL / 10, POOL)).toEqual({ big: 3, small: 36 });
    expect(ignitionChances(fire, 'metal', POOL / 2, POOL)).toEqual({ big: 12, small: 13 });
    expect(ignitionChances(fire, 'bare', 2 * POOL, POOL)).toEqual({ big: 100, small: 0 });

    const sizes = new Set<string>();
    const { sim, striker, victim } = duel();
    for (let i = 0; i < 40; i++) {
      sim.world.mut(victim, Health).hitpoints = POOL;
      sim.world.remove(victim, Ablaze);
      resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage: POOL / 2 }, [], 'melee');
      sizes.add(sim.world.get(victim, Ablaze).size);
    }
    expect(sizes).toEqual(new Set(['small', 'big']));
  });

  it.each(['house', 'vehicle'] as const)(
    'sets a %s alight for its own amounts, and hurts it no more at once',
    (kind) => {
      const { sim, striker } = duel();
      const target = structureAt(sim, kind);
      resolveCombatHit(sim.world, ctxOf(sim), striker, target, { damage: BLOW }, [], 'melee');
      expect(sim.world.get(target, Health).hitpoints).toBe(POOL - BLOW);
      const { burn } = FIRE[kind].small;
      expect(sim.world.get(target, Ablaze)).toMatchObject({ size: 'small', pending: burn });
      for (let second = 0; second < SECONDS; second++) ablazeSystem(sim.world, ctxOf(sim));
      expect(sim.world.get(target, Health).hitpoints).toBe(POOL - BLOW - burn);
      expect(sim.world.has(target, Ablaze)).toBe(false);
    },
  );

  it('lights the big fire on a building the more often the more of its health is gone', () => {
    const fire = { ...FIRE, ignite: { bare: 90, metal: 90, structure: 30 } };
    expect(ignitionChances(fire, 'structure', 1, POOL, 0)).toEqual({ big: 0, small: 30 });
    expect(ignitionChances(fire, 'structure', 1, POOL, POOL / 2)).toEqual({ big: 15, small: 15 });

    const { sim, striker } = duel();
    const house = structureAt(sim, 'house');
    sim.world.mut(house, Health).hitpoints = BLOW + 1;
    resolveCombatHit(sim.world, ctxOf(sim), striker, house, { damage: BLOW }, [], 'melee');
    expect(sim.world.get(house, Ablaze).size).toBe('big');
  });

  it('takes a site as built so far for unhurt, whatever it still lacks of the finished house', () => {
    const { sim, striker } = duel();
    const site = structureAt(sim, 'house');
    sim.world.mut(site, Building).built = fx.div(ONE, fx.fromInt(4));
    sim.world.add(site, UnderConstruction, { labor: fx.fromInt(0) });
    sim.world.mut(site, Health).hitpoints = POOL / 4;
    resolveCombatHit(sim.world, ctxOf(sim), striker, site, { damage: 1 }, [], 'melee');
    expect(sim.world.get(site, Ablaze).size).toBe('small');
  });

  it('razes a house on the account of the side that lit it, and keeps the builders off it meanwhile', () => {
    const { sim, striker } = duel();
    const house = structureAt(sim, 'house');
    setAblaze(sim.world, house, blaze('big', 400), striker, STRIKER_PLAYER);
    ablazeSystem(sim.world, ctxOf(sim));
    expect(sim.world.get(house, Damaged).lastHitTick).toBe(sim.tick);
    sim.world.mut(house, Health).hitpoints = 1;
    ablazeSystem(sim.world, ctxOf(sim));
    expect(sim.world.get(house, FatalBlow).player).toBe(STRIKER_PLAYER);
  });

  it('adds nothing to a blow at a wall', () => {
    const { sim, striker } = duel();
    const wall = sim.world.create();
    sim.world.add(wall, Position, { x: fx.fromInt(4), y: fx.fromInt(1) });
    sim.world.add(wall, Palisade, {
      gfxIndex: 0,
      tribe: VIKING,
      built: ONE,
      walk: [],
      placementWalk: [],
      construction: [],
      repairPerStrike: 1,
      reservation: null,
      gate: null,
    });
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
    expect(lost()).toBeGreaterThanOrEqual(BLOW + FIRE.damage);
    expect(sim.world.has(victim, Ablaze)).toBe(true);
  });

  it('adds its set amounts to a blow lightning comes down with', () => {
    const { sim, striker, victim, lost } = duel();
    carry(sim, striker, AMULET, THUNDER);
    resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage: BLOW }, [], 'melee');
    expect(lost()).toBe((BLOW * (100 + SHOCK_PCT + BOLT_PCT)) / 100 + FIRE.damage);
    expect(sim.world.has(victim, Ablaze)).toBe(true);
  });

  it('burns an animal as it burns a man without mail', () => {
    const { sim, striker } = duel();
    const beast = sim.world.create();
    sim.world.add(beast, Position, { x: fx.fromInt(5), y: fx.fromInt(1) });
    addWildlife(sim.world, beast, WOLF);
    sim.world.add(beast, Health, { hitpoints: POOL, max: POOL });
    resolveCombatHit(sim.world, ctxOf(sim), striker, beast, { damage: BLOW }, [], 'melee');
    expect(POOL - sim.world.get(beast, Health).hitpoints).toBe(BLOW + FIRE.damage);
    expect(sim.world.get(beast, Ablaze).pending).toBe(FIRE.small.burn);
  });

  const firesOfShot = (...carried: readonly number[]) => {
    const { sim, striker, victim } = duel();
    carry(sim, striker, ...carried);
    looseSettlerShot(sim.world, ctxOf(sim), striker, striker, victim, ARROW, null, 0);
    return [...sim.world.query(Projectile)].map((p) => sim.world.get(p, Projectile).fireOnHit);
  };

  it('flies with an arrow a jar of Greek fire sets alight', () => {
    expect(firesOfShot(JAR)).toEqual([JAR_FIRE]);
  });

  it("is the amulet's on an arrow of a man who carries both", () => {
    expect(firesOfShot(JAR, AMULET)).toEqual([FIRE]);
  });

  it('saves with two such arrows in flight', () => {
    const { sim, striker, victim } = duel();
    for (let i = 0; i < 2; i++)
      looseSettlerShot(sim.world, ctxOf(sim), striker, striker, victim, ARROW, null, 0);
    const save = parseSaveGame(JSON.parse(serializeSaveGame(exportSaveGame(sim))));
    const restored = restoreSimulation(save, { content: sim.content, map: MAP });
    const fires = [...restored.world.query(Projectile)].map(
      (p) => restored.world.get(p, Projectile).fireOnHit,
    );
    expect(fires).toEqual([FIRE, FIRE]);
  });

  it.each([
    ['an arrow flies alight', ARROW, true],
    ['a thrown good does not', { ...ARROW, thrown: true as const }, undefined],
  ])('%s, and either deals a man the blow and its fire alone', (_, weapon, alight) => {
    const { sim, striker, victim } = duel();
    looseSettlerShot(sim.world, ctxOf(sim), striker, striker, victim, weapon, null, 0);
    const [shot] = [...sim.world.query(Projectile)];
    if (shot === undefined) throw new Error('no shot in flight');
    expect(sim.world.get(shot, Projectile).burning).toBe(alight);
    const dealt: number[] = [];
    while (sim.world.isAlive(shot)) {
      sim.step();
      for (const ev of sim.snapshot().events) if (ev.kind === 'projectileHit') dealt.push(ev.damage);
    }
    expect(dealt).toEqual([BLOW + FIRE.damage]);
  });

  it("is cut once by the victim's defence amulet and scaled once by the damage rule of its side", () => {
    const { sim, striker, victim, lost } = duel();
    carry(sim, victim, GUARD);
    setCustomRules(sim.world, { playerDamagePct: RULED_PCT });
    resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage: BLOW }, [], 'melee');
    const share = (GUARDED_PCT / 100) * (RULED_PCT / 100);
    expect(lost()).toBe((BLOW + FIRE.damage) * share);
    expect(sim.world.get(victim, Ablaze).pending).toBe(FIRE.small.burn * share);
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

  it('gives a siege stone the fire it carries itself, never that of its commander', () => {
    for (const fireOnHit of [undefined, FIRE]) {
      const { sim, striker, victim } = duel();
      const stone = {
        damage: BLOW,
        side: STRIKER_PLAYER,
        vehicleShot: true,
        ...(fireOnHit && { fireOnHit }),
      };
      resolveCombatHit(sim.world, ctxOf(sim), striker, victim, stone, [], 'projectile');
      expect(sim.world.has(victim, Ablaze)).toBe(fireOnHit !== undefined);
    }
  });

  it('leaves a man Divine Care saved from it unburnt', () => {
    const { sim, striker, victim } = duel();
    setAblaze(sim.world, victim, blaze('small', BLOW), striker, STRIKER_PLAYER);
    sim.world.mut(victim, Health).hitpoints = 1;
    sim.world.add(victim, DivineCare, { until: sim.tick + TICKS_PER_SECOND, leftPct: 10 });
    resolveCombatHit(sim.world, ctxOf(sim), striker, victim, { damage: BLOW }, [], 'melee');
    expect(sim.world.get(victim, Health).hitpoints).toBe(POOL / 10);
    expect(sim.world.has(victim, Ablaze)).toBe(false);
  });
});

describe('a body alight', () => {
  it('bears one fire: a bigger one takes its place, and a smaller one only what has almost burned out', () => {
    const { sim, victim } = duel();
    const light = (size: BlazeSize, hitpoints: number) => {
      setAblaze(sim.world, victim, blaze(size, hitpoints), null, null);
      const { size: burning, pending } = sim.world.get(victim, Ablaze);
      return [burning, pending];
    };
    expect(light('small', 40)).toEqual(['small', 40]);
    expect(light('small', 40), 'no hotter').toEqual(['small', 40]);
    expect(light('big', 400)).toEqual(['big', 400]);
    expect(light('small', 40)).toEqual(['big', 400]);
    sim.world.mut(victim, Ablaze).pending = 10;
    expect(light('small', 40)).toEqual(['small', 40]);
  });

  it('burns beside the poison in it and dies as the kill of the side that lit it', () => {
    const { sim, striker, victim: survivor } = duel();
    const doomed = personAt(sim, 6, VICTIM_PLAYER);
    sim.world.mut(survivor, Health).hitpoints = POOL / 2;
    sim.world.mut(doomed, Health).hitpoints = 1;
    // Lit a tick after a beat, as most fires are.
    sim.step();
    const before = sim.world.get(survivor, Health).hitpoints;
    setAblaze(sim.world, survivor, blaze('big', 400), striker, STRIKER_PLAYER);
    poison(sim.world, survivor, 100, DOSE, striker, STRIKER_PLAYER);
    setAblaze(sim.world, doomed, blaze('big', 400), striker, STRIKER_PLAYER);

    for (let i = 0; i < SECONDS * TICKS_PER_SECOND; i++) sim.step();

    // A body heals by itself meanwhile.
    const healed = SECONDS * TICKS_PER_SECOND * REGENERATION_HITPOINTS_PER_TICK;
    expect(sim.world.get(survivor, Health).hitpoints).toBe(before - 500 + healed);
    expect(sim.world.has(survivor, Ablaze)).toBe(false);
    expect(sim.world.isAlive(doomed)).toBe(false);
    expect(playerTally(sim.world, STRIKER_PLAYER).humansKilled).toBe(1);
  });
});

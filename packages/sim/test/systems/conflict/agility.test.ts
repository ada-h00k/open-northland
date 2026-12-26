import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  ActionPace,
  Agility,
  actionPacePct,
  addPerson,
  Equipment,
  FULL_PACE_PCT,
  Health,
  Owner,
  Position,
  Projectile,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, type SimEvent, Simulation, TICKS_PER_SECOND } from '../../../src/index.js';
import { PASSED_ARROW_POINTS } from '../../../src/systems/conflict/passed-arrow.js';
import { resolveCombatHit } from '../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const POTION = 90;
const SIPS = 2;
const SECONDS = 10;
const HASTE_SECONDS = 4;
const HASTE_PACE_PCT = 130;
const SLOWED_PCT = 50;
const CERTAIN_PCT = 100;
const HALF_PCT = 50;
const WOOD_THUD = 80;
const BLOW = 20;
const HITPOINTS = 100_000;
const VOLLEY = 40;
const UNUSED = fx.fromInt(0);
const ONE_SIP = fx.div(fx.fromInt(1), fx.fromInt(SIPS));

function agilityContent(chancePct: number, shielded = false): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected a good in testContent');
  const agility = {
    seconds: SECONDS,
    dodgeChancePct: chancePct,
    hasteSeconds: HASTE_SECONDS,
    walkPacePct: HASTE_PACE_PCT,
  };
  const shield = { chancePct: CERTAIN_PCT, soundType: WOOD_THUD };
  return {
    ...base,
    // With `shielded`, every weapon blocks each arrow that comes at its bearer's front or side.
    weapons: shielded ? base.weapons.map((weapon) => ({ ...weapon, arrowBlock: shield })) : base.weapons,
    goods: [
      ...base.goods,
      {
        ...sample,
        typeId: POTION,
        id: 'potion_agility',
        atomics: {},
        equip: { category: 'misc', wears: true, uses: SIPS, agility },
      },
    ],
  };
}

function person(sim: Simulation, x: number, player: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.div(fx.fromInt(2 * x), fx.fromInt(2)), y: fx.fromInt(1) });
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

function setup(chancePct = CERTAIN_PCT, shielded = false) {
  const content = agilityContent(chancePct, shielded);
  const sim = new Simulation({ seed: 1, content, map: grassCellMap(12, 4) });
  const shooter = person(sim, 3, 0);
  const carrier = person(sim, 8, 1);
  sim.world.add(carrier, Equipment, {
    tool: null,
    weapon: null,
    armor: null,
    boots: null,
    misc: [{ goodType: POTION, degreeOfUse: UNUSED }, null, null, null],
  });
  return { sim, shooter, carrier };
}

/** Land one blow of `source` on `target`: 'blocked', 'dodged', or the hitpoints it took. */
function land(
  sim: Simulation,
  attacker: Entity,
  target: Entity,
  source: 'melee' | 'projectile',
  shot: 'arrow' | 'stone' | 'thrown' = 'arrow',
) {
  const kind = shot === 'stone' ? { vehicleShot: true } : shot === 'thrown' ? { thrownShot: true } : {};
  const blow = { damage: BLOW, ...kind };
  const wound = resolveCombatHit(sim.world, ctxOf(sim), attacker, target, blow, [], source);
  if (wound === null) return 0;
  if ('dodged' in wound) return 'dodged';
  return 'blocked' in wound ? 'blocked' : wound.damage;
}

const degree = (sim: Simulation, e: Entity) => sim.world.get(e, Equipment).misc[0]?.degreeOfUse;

const step = (sim: Simulation, seconds: number): void => {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) sim.step();
};

describe('agility draught', () => {
  it('is drunk on the arrow that wounds its bearer, then lets arrows by from any side until it ends', () => {
    const { sim, shooter, carrier } = setup();
    expect(land(sim, shooter, carrier, 'projectile')).toBeGreaterThan(0);
    expect(sim.world.has(carrier, Agility)).toBe(true);
    expect(degree(sim, carrier)).toBe(ONE_SIP);

    const behind = person(sim, 11, 0);
    expect(land(sim, shooter, carrier, 'projectile')).toBe('dodged');
    expect(land(sim, behind, carrier, 'projectile')).toBe('dodged');
    expect(degree(sim, carrier)).toBe(ONE_SIP);

    step(sim, SECONDS);
    expect(sim.world.has(carrier, Agility)).toBe(false);
    // The next wound drinks the last sip, and the empty bottle is gone.
    expect(land(sim, shooter, carrier, 'projectile')).toBeGreaterThan(0);
    expect(sim.world.has(carrier, Agility)).toBe(true);
    expect(sim.world.get(carrier, Equipment).misc[0]).toBeNull();
  });

  it('quickens the walk alone, for its first seconds, on top of the pace the body has', () => {
    const { sim, shooter, carrier } = setup();
    const pace = (activity: 'walk' | 'attack' | 'work') => actionPacePct(sim.world, carrier, activity);
    sim.world.add(carrier, ActionPace, { walk: SLOWED_PCT });
    land(sim, shooter, carrier, 'projectile');
    expect(pace('walk')).toBe((SLOWED_PCT * HASTE_PACE_PCT) / FULL_PACE_PCT);
    expect(pace('attack')).toBe(FULL_PACE_PCT);
    expect(pace('work')).toBe(FULL_PACE_PCT);
    step(sim, HASTE_SECONDS);
    expect(pace('walk')).toBe(SLOWED_PCT);
    expect(land(sim, shooter, carrier, 'projectile')).toBe('dodged');
  });

  it("leaves the first try to the bearer's weapon: an arrow it blocks drinks no sip", () => {
    const { sim, shooter, carrier } = setup(CERTAIN_PCT, true);
    expect(land(sim, shooter, carrier, 'projectile')).toBe('blocked');
    expect(sim.world.has(carrier, Agility)).toBe(false);
    expect(degree(sim, carrier)).toBe(UNUSED);
  });

  it('is not drunk on a hand-to-hand blow, a siege stone or a thrown javelin, and dodges none of them', () => {
    const { sim, shooter, carrier } = setup();
    const others = () => {
      expect(land(sim, shooter, carrier, 'melee')).toBeGreaterThan(0);
      expect(land(sim, shooter, carrier, 'projectile', 'stone')).toBeGreaterThan(0);
      expect(land(sim, shooter, carrier, 'projectile', 'thrown')).toBeGreaterThan(0);
    };
    others();
    expect(sim.world.has(carrier, Agility)).toBe(false);
    expect(degree(sim, carrier)).toBe(UNUSED);
    land(sim, shooter, carrier, 'projectile');
    others();
  });

  it('takes the rest when its chance is below certain, drawing no roll for a body without it', () => {
    const { sim, shooter, carrier } = setup(HALF_PCT);
    const rolls = sim.rng.getState();
    land(sim, carrier, shooter, 'projectile');
    expect(sim.rng.getState()).toBe(rolls);

    land(sim, shooter, carrier, 'projectile');
    const outcomes = Array.from({ length: VOLLEY }, () => land(sim, shooter, carrier, 'projectile'));
    const dodged = outcomes.filter((outcome) => outcome === 'dodged').length;
    expect(dodged).toBeGreaterThan(0);
    expect(dodged).toBeLessThan(VOLLEY);
  });
});

describe('an arrow a dodger let by', () => {
  const FLIGHT_TICKS = 6;

  /** An arrow loosed at the agile carrier, stepped to the tick it passes him, and the events from there on. */
  function pass(bystanderAt?: number) {
    const { sim, shooter, carrier } = setup();
    land(sim, shooter, carrier, 'projectile');
    const bystander = bystanderAt === undefined ? undefined : person(sim, bystanderAt, 1);
    const health = sim.world.get(carrier, Health).hitpoints;
    const { x: originX, y: originY } = sim.world.get(shooter, Position);
    const { x: aimX, y: aimY } = sim.world.get(carrier, Position);
    const arrow = sim.world.create();
    const launchTick = sim.tick;
    sim.world.add(arrow, Projectile, {
      source: shooter,
      target: carrier,
      player: 0,
      hitSelf: false,
      area: false,
      damage: { 0: BLOW },
      hitSounds: {},
      weaponMainType: null,
      blowTicks: 0,
      missSounds: { 2: WOOD_THUD },
      munitionType: 1,
      burning: true,
      originX,
      originY,
      aimX,
      aimY,
      cover: null,
      launchTick,
      landTick: launchTick + FLIGHT_TICKS,
      impact: null,
    });
    const shots: SimEvent[] = [];
    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        sim.step();
        const { events } = sim.snapshot();
        shots.push(
          ...events.filter(
            (e) => /^(projectile|arrow)/.test(e.kind) && 'projectile' in e && e.projectile === arrow,
          ),
        );
      }
    };
    run(FLIGHT_TICKS);
    return {
      sim,
      carrier,
      bystander,
      arrow,
      aimX,
      aimY,
      shots,
      run,
      wound: () => health - sim.world.get(carrier, Health).hitpoints,
    };
  }

  it('flies on along its line and sticks in the ground behind him, landing as any stray', () => {
    const { sim, arrow, aimX, aimY, shots, run, wound } = pass();
    expect(shots).toEqual([]);
    const flight = sim.world.get(arrow, Projectile);
    expect(flight.passed).toMatchObject({ x: aimX, y: aimY });
    // The shooter stands west on the same row, so the arrow comes down due east, by half cells a point.
    const aim = { x: fx.add(aimX, fx.div(fx.fromInt(PASSED_ARROW_POINTS), fx.fromInt(2))), y: aimY };
    expect({ x: flight.aimX, y: flight.aimY }).toEqual(aim);
    run(flight.landTick - sim.tick);
    expect(shots).toMatchObject([
      {
        kind: 'projectileMissed',
        burning: true,
        missSounds: { 2: WOOD_THUD },
        stuck: { from: { x: aimX, y: aimY }, at: aim },
      },
    ]);
    expect(sim.world.has(arrow, Projectile)).toBe(false);
    expect(wound()).toBeLessThanOrEqual(0);
  });

  it('strikes an enemy who stands where it comes down', () => {
    // Half a cell a point, one and a half cells behind the carrier at 8.
    const { sim, bystander, shots, run } = pass(9.5);
    run(FLIGHT_TICKS);
    expect(shots).toMatchObject([{ kind: 'projectileHit', target: bystander }]);
    expect(sim.world.get(bystander as Entity, Health).hitpoints).toBeLessThan(HITPOINTS);
  });
});

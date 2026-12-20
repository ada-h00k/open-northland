import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { ArrowWard, addPerson, Equipment, Health, Owner, Position } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, Simulation, TICKS_PER_SECOND } from '../../../src/index.js';
import { resolveCombatHit } from '../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const POTION = 90;
const SIPS = 2;
const WARD_SECONDS = 10;
const WARD_TICKS = WARD_SECONDS * TICKS_PER_SECOND;
const CERTAIN_PCT = 100;
const HALF_PCT = 50;
const WOOD_THUD = 80;
const BLOW = 20;
const HITPOINTS = 100_000;
const VOLLEY = 40;
const UNUSED = fx.fromInt(0);
const ONE_SIP = fx.div(fx.fromInt(1), fx.fromInt(SIPS));

function wardContent(chancePct: number, shielded = false): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected a good in testContent');
  const arrowWard = { seconds: WARD_SECONDS, chancePct, soundType: WOOD_THUD };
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
        id: 'potion_bark_skin',
        atomics: {},
        equip: { category: 'misc', wears: true, uses: SIPS, arrowWard },
      },
    ],
  };
}

function person(sim: Simulation, x: number, player: number): Entity {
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
  sim.world.add(e, Health, { hitpoints: HITPOINTS, max: HITPOINTS });
  return e;
}

function setup(chancePct = CERTAIN_PCT, shielded = false) {
  const content = wardContent(chancePct, shielded);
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

/** Land one blow of `source` on `target`: 'blocked', or the hitpoints it took. */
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
  return 'blocked' in wound ? 'blocked' : wound.damage;
}

const degree = (sim: Simulation, e: Entity) => sim.world.get(e, Equipment).misc[0]?.degreeOfUse;

describe('ward draught', () => {
  it('is drunk on the arrow that wounds its bearer, then turns arrows from any side until it ends', () => {
    const { sim, shooter, carrier } = setup();
    expect(land(sim, shooter, carrier, 'projectile')).toBeGreaterThan(0);
    expect(sim.world.has(carrier, ArrowWard)).toBe(true);
    expect(degree(sim, carrier)).toBe(ONE_SIP);

    // The shooter stands behind as well as before the carrier's facing: every arrow is turned.
    const behind = person(sim, 11, 0);
    expect(land(sim, shooter, carrier, 'projectile')).toBe('blocked');
    expect(land(sim, behind, carrier, 'projectile')).toBe('blocked');
    expect(degree(sim, carrier)).toBe(ONE_SIP);

    for (let i = 0; i < WARD_TICKS; i++) sim.step();
    expect(sim.world.has(carrier, ArrowWard)).toBe(false);
    // The next wound drinks the last sip, and the empty bottle is gone.
    expect(land(sim, shooter, carrier, 'projectile')).toBeGreaterThan(0);
    expect(sim.world.has(carrier, ArrowWard)).toBe(true);
    expect(sim.world.get(carrier, Equipment).misc[0]).toBeNull();
  });

  it("leaves the first try to the bearer's weapon: an arrow it blocks drinks no sip", () => {
    const { sim, shooter, carrier } = setup(CERTAIN_PCT, true);
    expect(land(sim, shooter, carrier, 'projectile')).toBe('blocked');
    expect(sim.world.has(carrier, ArrowWard)).toBe(false);
    expect(degree(sim, carrier)).toBe(UNUSED);
  });

  it('is not drunk on a hand-to-hand blow, a siege stone or a thrown javelin, and turns none of them', () => {
    const { sim, shooter, carrier } = setup();
    expect(land(sim, shooter, carrier, 'melee')).toBeGreaterThan(0);
    expect(land(sim, shooter, carrier, 'projectile', 'stone')).toBeGreaterThan(0);
    expect(land(sim, shooter, carrier, 'projectile', 'thrown')).toBeGreaterThan(0);
    expect(sim.world.has(carrier, ArrowWard)).toBe(false);
    expect(degree(sim, carrier)).toBe(UNUSED);

    land(sim, shooter, carrier, 'projectile');
    expect(land(sim, shooter, carrier, 'melee')).toBeGreaterThan(0);
    expect(land(sim, shooter, carrier, 'projectile', 'stone')).toBeGreaterThan(0);
    expect(land(sim, shooter, carrier, 'projectile', 'thrown')).toBeGreaterThan(0);
  });

  it('lets the rest through when its chance is below certain, drawing no roll for an unwarded body', () => {
    const { sim, shooter, carrier } = setup(HALF_PCT);
    const rolls = sim.rng.getState();
    land(sim, carrier, shooter, 'projectile');
    expect(sim.rng.getState()).toBe(rolls);

    land(sim, shooter, carrier, 'projectile');
    const outcomes = Array.from({ length: VOLLEY }, () => land(sim, shooter, carrier, 'projectile'));
    const turned = outcomes.filter((outcome) => outcome === 'blocked').length;
    expect(turned).toBeGreaterThan(0);
    expect(turned).toBeLessThan(VOLLEY);
  });
});

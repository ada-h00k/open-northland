import { describe, expect, it } from 'vitest';
import { Health, Position, Stance } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { setAiControl } from '../../../../src/systems/orders/ai.js';
import { attackUnit, setStance } from '../../../../src/systems/orders/index.js';
import { MILITARY_MODE, type MilitaryMode } from '../../../../src/systems/readviews/index.js';
import { armedContent, armSoldier } from '../../../fixtures/content/armed.js';
import { cell, combatant, ctxOf, grassMap, P0, P1, WOODCUTTER } from './support.js';

const SOLDIER = 31;
/** Long enough for a soldier in reach to strike several times. */
const FIGHT_TICKS = 120;

const world = (): Simulation => new Simulation({ seed: 1, content: armedContent(), map: grassMap(12, 3) });

function soldierAt(sim: Simulation, x: number, owner: number, mode: MilitaryMode): Entity {
  const e = combatant(sim, x, 1, owner, MILITARY_MODE.DEFEND, { jobType: SOLDIER });
  armSoldier(sim.world, e);
  setStance(sim.world, ctxOf(sim), { kind: 'setStance', entity: e, mode });
  return e;
}

const hurt = (sim: Simulation, e: Entity): boolean => {
  const { hitpoints, max } = sim.world.get(e, Health);
  return hitpoints < max;
};
const run = (sim: Simulation): void => {
  for (let i = 0; i < FIGHT_TICKS; i++) sim.step();
};

describe('HOLD_FIRE - a fighter strikes nobody until he is told to', () => {
  it('lets an enemy stand in reach, where one who ignores him strikes', () => {
    const struckBy = (mode: MilitaryMode): boolean => {
      const sim = world();
      soldierAt(sim, 3, P0, mode);
      const enemy = soldierAt(sim, 4, P1, MILITARY_MODE.HOLD_FIRE);
      run(sim);
      return hurt(sim, enemy);
    };
    expect(struckBy(MILITARY_MODE.IGNORE)).toBe(true);
    expect(struckBy(MILITARY_MODE.HOLD_FIRE)).toBe(false);
  });

  it('does not strike back, and stays where he was put', () => {
    const sim = world();
    const held = soldierAt(sim, 3, P0, MILITARY_MODE.HOLD_FIRE);
    const enemy = soldierAt(sim, 6, P1, MILITARY_MODE.ATTACK);
    const place = { ...sim.world.get(held, Position) };
    run(sim);
    expect(hurt(sim, held)).toBe(true);
    expect(hurt(sim, enemy)).toBe(false);
    expect(sim.world.get(held, Position)).toMatchObject({ x: place.x, y: place.y });
  });

  it('fights on an order, and holds again after it', () => {
    const sim = world();
    const held = soldierAt(sim, 3, P0, MILITARY_MODE.HOLD_FIRE);
    const ordered = soldierAt(sim, 4, P1, MILITARY_MODE.HOLD_FIRE);
    const bystander = soldierAt(sim, 2, P1, MILITARY_MODE.HOLD_FIRE);
    sim.world.mut(ordered, Health).hitpoints = 1;
    attackUnit(sim.world, ctxOf(sim), { kind: 'attackUnit', entity: held, target: ordered });
    run(sim);
    expect(sim.world.isAlive(ordered)).toBe(false);
    expect(hurt(sim, bystander)).toBe(false);
  });

  it('is a fighter’s stance: a civilian keeps his own', () => {
    const sim = world();
    const civilian = combatant(sim, 3, 1, P0, MILITARY_MODE.IGNORE, { jobType: WOODCUTTER });
    setStance(sim.world, ctxOf(sim), { kind: 'setStance', entity: civilian, mode: MILITARY_MODE.HOLD_FIRE });
    expect(sim.world.get(civilian, Stance).mode).toBe(MILITARY_MODE.IGNORE);
  });

  it('ends as a computer takes the seat over, which never lifts it itself', () => {
    const sim = world();
    const held = soldierAt(sim, 3, P0, MILITARY_MODE.HOLD_FIRE);
    setAiControl(sim.world, ctxOf(sim), { kind: 'setAiControl', player: P0, enabled: true });
    expect(sim.world.get(held, Stance)).toEqual({ mode: MILITARY_MODE.DEFEND, anchorCell: cell(sim, 3, 1) });
  });
});

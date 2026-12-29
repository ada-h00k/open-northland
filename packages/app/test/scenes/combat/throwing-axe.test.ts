import { components } from '@open-northland/sim';
import { expect, it } from 'vitest';
import { fleeingLanesOf, throwingAxeScene } from '../../../src/scenes/combat/throwing-axe.js';
import { createSceneSim } from '../../../src/scenes/runtime.js';
import { sceneAcceptance } from '../scene-case.js';

sceneAcceptance(throwingAxeScene, import.meta.url);

const { CurrentAtomic, Health } = components;

it('lets every chaser land a blade on a bowman walking away', () => {
  const sim = createSceneSim(throwingAxeScene);
  sim.step();
  const lanes = fleeingLanesOf(sim);
  expect(lanes.length).toBeGreaterThan(0);
  const struck = new Set<number>();
  let hitpoints = lanes.map(({ bowman }) => sim.world.get(bowman, Health).hitpoints);
  for (let t = 1; t < throwingAxeScene.runTicks; t++) {
    sim.step();
    const now = lanes.map(({ bowman }) => sim.world.get(bowman, Health).hitpoints);
    lanes.forEach(({ thrower }, lane) => {
      const swing = sim.world.tryGet(thrower, CurrentAtomic)?.effect;
      const melee = swing?.kind === 'attack' && swing.projectile === undefined;
      if (melee && (now[lane] ?? 0) < (hitpoints[lane] ?? 0)) struck.add(lane);
    });
    hitpoints = now;
  }
  expect(struck.size).toBe(lanes.length);
});

import { components, type Entity } from '@open-northland/sim';
import { expect, it } from 'vitest';
import { crossbowRowsOf, crossbowScene } from '../../../src/scenes/combat/crossbow.js';
import { createSceneSim } from '../../../src/scenes/runtime.js';
import { sceneAcceptance } from '../scene-case.js';

sceneAcceptance(crossbowScene, import.meta.url);

const { Health } = components;

it('lands fewer, harder hits with the crossbow than with the long bow', () => {
  const sim = createSceneSim(crossbowScene);
  sim.step();
  const row = crossbowRowsOf(sim)[0];
  if (row === undefined) throw new Error('setup: a row');
  const hits = (e: Entity) => ({ e, left: sim.world.get(e, Health).hitpoints, dealt: [] as number[] });
  const bolts = hits(row.boltTarget);
  const arrows = hits(row.arrowTarget);
  for (let t = 1; t < crossbowScene.runTicks; t++) {
    sim.step();
    for (const target of [bolts, arrows]) {
      const { hitpoints } = sim.world.get(target.e, Health);
      if (hitpoints < target.left) target.dealt.push(target.left - hitpoints);
      target.left = hitpoints;
    }
  }
  expect(bolts.dealt.length).toBeGreaterThan(0);
  expect(bolts.dealt.length).toBeLessThan(arrows.dealt.length);
  expect(Math.min(...bolts.dealt)).toBeGreaterThan(Math.max(...arrows.dealt));
});

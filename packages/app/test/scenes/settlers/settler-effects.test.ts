import { expect, it } from 'vitest';
import {
  ACTIVE_EFFECT_ORDER,
  activeEffects,
} from '../../../src/hud/details-panel/model/active-effects/index.js';
import { createSceneSim } from '../../../src/scenes/runtime.js';
import { settlerEffectsScene } from '../../../src/scenes/settlers/settler-effects.js';
import { sandboxCtx } from '../../support/sandbox.js';
import { sceneAcceptance } from '../scene-case.js';

sceneAcceptance(settlerEffectsScene, import.meta.url);

it('settler-effects shows every state but hiding, the desert-cloak scene’s, and the blessing of a temple', () => {
  const sim = createSceneSim(settlerEffectsScene);
  sim.run(settlerEffectsScene.runTicks);
  const snapshot = sim.snapshot();
  const ctx = { ...sandboxCtx(), needsReligion: () => true };
  const shown = new Set(
    snapshot.entities
      .filter((ent) => 'Settler' in ent.components)
      .flatMap((ent) => activeEffects(ctx, snapshot, ent, { needs: true, foreign: false }))
      .map((effect) => effect.kind),
  );
  expect(ACTIVE_EFFECT_ORDER.filter((kind) => !shown.has(kind))).toEqual(['hidden', 'ambush', 'blessed']);
});

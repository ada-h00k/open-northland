import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '../../../../../src/components/index.js';
import { TerrainGraph } from '../../../../../src/nav/terrain/index.js';
import { marchOverStartGround } from '../../../../../src/systems/ai-shared/military/approach/start-ground.js';
import { aiSim } from '../../../computer-player/support.js';

describe('the march over the ground as the map was laid', () => {
  it('is held for a spot asked about again and again, however many others are asked about between', () => {
    const { terrain } = aiSim();
    if (!(terrain instanceof TerrainGraph)) throw new Error('setup: the fixture map builds no terrain graph');
    const start = { hx: 2, hy: 2 };
    const held = marchOverStartGround(terrain, start);
    expect(held).not.toBeNull();
    for (let i = 1; i <= 2 * MAX_PLAYERS; i++) {
      marchOverStartGround(terrain, { hx: 2 + (i % 30), hy: 4 + 2 * Math.floor(i / 30) });
      expect(marchOverStartGround(terrain, start)).toBe(held);
    }
  });
});

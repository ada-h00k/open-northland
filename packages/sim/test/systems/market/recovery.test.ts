import { describe, expect, it } from 'vitest';
import { GLUT_PER_UNIT, writeMarketGlut } from '../../../src/components/index.js';
import { WOOD } from '../economy/production/producer-supply/support.js';
import { glutOf, PLAYER, TRADING_TICKS, town } from './support.js';

describe('the price of a good', () => {
  it('is back at rest once a player leaves the market alone', () => {
    const place = town({ merchants: 0 });
    writeMarketGlut(place.sim.world, PLAYER, WOOD, 3 * GLUT_PER_UNIT);
    place.sim.run(TRADING_TICKS);
    const later = glutOf(place, WOOD);
    expect(later).toBeGreaterThan(0);
    expect(later).toBeLessThan(3 * GLUT_PER_UNIT);
  });
});

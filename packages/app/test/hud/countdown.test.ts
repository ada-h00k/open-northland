import { expect, it } from 'vitest';
import { countdownText } from '../../src/hud/countdown.js';

it('writes a countdown in minutes and seconds, a part second counted whole', () => {
  expect([41, 60, 299, 37.2].map(countdownText)).toEqual(['0:41', '1:00', '4:59', '0:38']);
});

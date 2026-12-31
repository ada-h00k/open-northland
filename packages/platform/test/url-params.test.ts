import { expect, it } from 'vitest';
import { menuSearch } from '../src/url-params.js';

it('carries the player settings to the menu, and no world, seat, way back to the editor or diagnostic pin', () => {
  const current = new URLSearchParams(
    'map=twierdza&subMap=s2&player=0&seed=4&lang=pol&editorReturn=twierdza%3Arules&uiscale=2&speed=3',
  );
  expect(menuSearch(current)).toBe('?lang=pol&speed=3');
});

it('leaves the speed and rules of a training match behind with it', () => {
  const training =
    'map=twierdza&duel=on&lang=pol&speed=3&fog=classic-fow&progression=on&needs=on&weathermode=map';
  expect(menuSearch(new URLSearchParams(training))).toBe('?lang=pol');
});

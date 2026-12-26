import { expect, it } from 'vitest';
import {
  assistantSettingsVersion,
  setPlayerPlacementTribes,
  unlockSeatTribe,
} from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import { nationLine } from '../../../src/systems/equipment/nation-line.js';
import { testContent } from '../../fixtures/content.js';

const PLAYER = 1;
const [HOME, MAKERS] = [1, 2] as const;
/** The weapon only the other nation makes, the strongest, one both make and one no job enables. */
const [CROSSBOW, BOW, SLING] = [60, 61, 62] as const;
const BY_STRENGTH = [CROSSBOW, BOW, SLING];

it("puts another nation's weapon last, and first again once the seat has a nation that makes it", () => {
  const base = testContent();
  const [sample] = base.tribes;
  if (sample === undefined) throw new Error('expected a tribe in testContent');
  const enables = (...goods: number[]) =>
    goods.map((targetId) => ({ kind: 'good' as const, jobType: 1, targetId }));
  const tribe = (typeId: number, ...goods: number[]) => ({
    ...sample,
    typeId,
    jobEnables: enables(...goods),
  });
  const content = { ...base, tribes: [tribe(HOME, BOW), tribe(MAKERS, CROSSBOW, BOW)] };
  const { world } = new Simulation({ seed: 1, content });
  expect(nationLine(world, content, PLAYER, BY_STRENGTH)).toEqual(BY_STRENGTH); // no nation declared
  setPlayerPlacementTribes(world, content, PLAYER, [HOME]);
  expect(nationLine(world, content, PLAYER, BY_STRENGTH)).toEqual([BOW, SLING, CROSSBOW]);
  // The assistant's views are read again only when their version moves.
  const version = assistantSettingsVersion(world);
  unlockSeatTribe(world, PLAYER, MAKERS);
  expect(nationLine(world, content, PLAYER, BY_STRENGTH)).toEqual(BY_STRENGTH);
  expect(assistantSettingsVersion(world)).toBeGreaterThan(version);
});

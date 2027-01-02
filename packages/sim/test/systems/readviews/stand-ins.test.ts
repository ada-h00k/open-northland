import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { contentIndex } from '../../../src/core/content-index.js';
import { countsAsType, keptTypeFor, raisedTypeFor } from '../../../src/systems/readviews/stand-ins.js';
import {
  LOWER_TOWER_TYPE,
  SINGLE_TOWER_TYPE,
  singleTowerContent,
  UPPER_TOWER_TYPE,
} from '../../fixtures/single-tower.js';

const VIKING = 1;
const OTHER_NATION = 90;
const TOWERS = [LOWER_TOWER_TYPE, UPPER_TOWER_TYPE, SINGLE_TOWER_TYPE];

/** The tower without levels stands in for the pair, and beside the nation that raises it stands one that
 *  raises the pair. */
function twoNations(): ContentSet {
  const content = singleTowerContent();
  return {
    ...content,
    tribes: content.tribes.flatMap((tribe) =>
      tribe.typeId !== VIKING || tribe.permissions === undefined
        ? [tribe]
        : [
            tribe,
            {
              ...tribe,
              typeId: OTHER_NATION,
              id: 'other_nation',
              permissions: { ...tribe.permissions, house: [LOWER_TOWER_TYPE, UPPER_TOWER_TYPE] },
            },
          ],
    ),
  };
}

describe('a type that stands in for others', () => {
  const content = twoNations();

  it('is raised for each of them, and follows the map lines of the first, in the nation that may raise it', () => {
    const raised = (nation: number) => TOWERS.map((type) => raisedTypeFor(content, nation, type));
    const kept = (nation: number) => TOWERS.map((type) => keptTypeFor(content, nation, type));
    expect(raised(VIKING)).toEqual([SINGLE_TOWER_TYPE, SINGLE_TOWER_TYPE, undefined]);
    expect(kept(VIKING)).toEqual([undefined, undefined, LOWER_TOWER_TYPE]);
    expect([...raised(OTHER_NATION), ...kept(OTHER_NATION)].every((type) => type === undefined)).toBe(true);
  });

  it('counts as each of them, and none of them counts as it or as another', () => {
    const counted = TOWERS.flatMap((named) =>
      TOWERS.filter((standing) => countsAsType(contentIndex(content), standing, named)).map((standing) => [
        named,
        standing,
      ]),
    );
    expect(counted).toEqual([
      [LOWER_TOWER_TYPE, LOWER_TOWER_TYPE],
      [LOWER_TOWER_TYPE, SINGLE_TOWER_TYPE],
      [UPPER_TOWER_TYPE, UPPER_TOWER_TYPE],
      [UPPER_TOWER_TYPE, SINGLE_TOWER_TYPE],
      [SINGLE_TOWER_TYPE, SINGLE_TOWER_TYPE],
    ]);
  });
});

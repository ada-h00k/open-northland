import { expect, it } from 'vitest';
import { withHousePosts } from '../../../src/game/snapshot/house.js';
import { building } from '../../support/snapshot.js';

it('gives a house the posts its own look counts, and else its type', () => {
  const ARCHER = 41;
  const TOWER = { workers: [{ jobType: ARCHER, count: 4 }] };
  const ownPosts = [{ jobType: ARCHER, count: 3 }];
  // The fixture building stands as the first look of the list.
  const house = building(1, 40, 0, 0);
  expect(withHousePosts([{ workers: ownPosts }], house, TOWER).workers).toEqual(ownPosts);
  expect(withHousePosts([{}], house, TOWER)).toBe(TOWER);
});

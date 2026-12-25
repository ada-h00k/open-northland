import { describe, expect, it } from 'vitest';
import { buildTerrainGraph, type NodeId } from '../../src/index.js';
import { type NearestUnblockedOptions, nearestUnblockedNode, UnblockedNodes } from '../../src/nav/nearest.js';
import { testContent } from '../fixtures/content.js';
import { grassNodeMap } from '../fixtures/terrain.js';

const GRID = 15;
const CENTRE = 7;
const CROWD = 60;
/** Places taken by men outside the crowd while it is served. */
const OTHERS = 5;
/** Visits that end the search before the crowd is served. */
const CAP = 60;

describe('UnblockedNodes', () => {
  it('deals a crowd the nodes that one search after another would find it', () => {
    const terrain = buildTerrainGraph(testContent(), grassNodeMap(GRID, GRID));
    const from = terrain.nodeAt(CENTRE, CENTRE);
    // Walls shut two nodes near the centre in on all sides, so they are only a last resort.
    const nook = terrain.nodeAt(CENTRE + 2, CENTRE);
    const otherNook = terrain.nodeAt(CENTRE - 2, CENTRE);
    const walls = new Set<NodeId>();
    const around: NodeId[] = [];
    for (const shut of [nook, otherNook]) {
      const count = terrain.neighboursInto(shut, around);
      for (const node of around.slice(0, count)) walls.add(node);
    }

    const claimed = new Set<NodeId>();
    const options: NearestUnblockedOptions = { claimed, sealedFallback: true, cap: CAP };
    const dealt = new UnblockedNodes(terrain, from, walls, options);
    const answers: (NodeId | null)[] = [];
    for (let i = 0; i < CROWD; i++) {
      const searched = nearestUnblockedNode(terrain, from, walls, options);
      const node = dealt.next();
      expect(node).toBe(searched);
      answers.push(node);
      if (node !== null) claimed.add(node);
      // Somebody else takes a node of the crowd's ground at first, and the second nook.
      const other = i < OTHERS || node === nook ? nearestUnblockedNode(terrain, from, walls, options) : null;
      if (other !== null) claimed.add(other);
    }
    expect(answers[0]).not.toBeNull();
    expect(answers).toContain(nook);
    expect(claimed).toContain(otherNook);
    expect(answers.at(-1)).toBeNull();
  });
});

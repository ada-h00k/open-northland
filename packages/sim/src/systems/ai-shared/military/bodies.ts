import { hexDistanceBetween } from '@open-northland/data';
import type { Entity } from '../../../ecs/world.js';
import type { HalfCellNode } from '../../../nav/halfcell.js';

// Fighters told apart by where they stand: the bodies an enemy walks in, and those the seat's own men form.

/** The edge of a body's squares, in half-cell nodes (authored): men in neighbouring squares belong together,
 *  so a wave strung out over a few steps is one body and two bands a sight apart are two. */
const BODY_SQUARE_NODES = 12;

/** A man as the bodies are told by: who and where. */
export interface Standing {
  readonly entity: Entity;
  readonly x: number;
  readonly y: number;
}

/** One body of men standing together. */
export interface Body<M extends Standing = Standing> {
  /** Ascending entity id. */
  readonly men: readonly M[];
  /** Where the man in its middle stands. */
  readonly centre: HalfCellNode;
}

/** The bodies `all` stand in, the largest first, then by their lowest man. Costs the men. */
export function bodiesOf<M extends Standing>(all: readonly M[]): Body<M>[] {
  const squares = new Map<string, M[]>();
  for (const man of all) {
    const key = squareKey(squareOf(man.x), squareOf(man.y));
    const held = squares.get(key);
    if (held === undefined) squares.set(key, [man]);
    else held.push(man);
  }
  const bodies: Body<M>[] = [];
  const taken = new Set<string>();
  for (const first of squares.keys()) {
    if (taken.has(first)) continue;
    taken.add(first);
    const queue = [first];
    const men: M[] = [];
    for (const key of queue) {
      const held = squares.get(key) ?? [];
      men.push(...held);
      const at = held[0];
      if (at === undefined) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = squareKey(squareOf(at.x) + dx, squareOf(at.y) + dy);
          if (!squares.has(next) || taken.has(next)) continue;
          taken.add(next);
          queue.push(next);
        }
      }
    }
    men.sort((a, b) => a.entity - b.entity);
    bodies.push({ men, centre: middleOf(men) });
  }
  return bodies.sort((a, b) => b.men.length - a.men.length || firstMan(a) - firstMan(b));
}

function squareOf(at: number): number {
  return Math.floor(at / BODY_SQUARE_NODES);
}

function squareKey(sx: number, sy: number): string {
  return `${sx},${sy}`;
}

function firstMan(body: Body): number {
  return body.men[0]?.entity ?? 0;
}

/** The node of the man nearest the mean of `men`, the lowest id on a tie. */
function middleOf(men: readonly Standing[]): HalfCellNode {
  let sx = 0;
  let sy = 0;
  for (const { x, y } of men) {
    sx += x;
    sy += y;
  }
  const mx = Math.floor(sx / Math.max(1, men.length));
  const my = Math.floor(sy / Math.max(1, men.length));
  let best: HalfCellNode = { hx: mx, hy: my };
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const { x, y } of men) {
    const distance = hexDistanceBetween(x, y, mx, my);
    if (distance >= bestDistance) continue;
    best = { hx: x, hy: y };
    bestDistance = distance;
  }
  return best;
}

import { Health } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { armedWith } from '../../../conflict/weapons.js';
import type { SystemContext } from '../../../context.js';
import { bodyRate, unitPoints } from '../points.js';

/** What one body of fighters brings into a fight now, its wounds counted. */
export interface Strength {
  readonly men: number;
  readonly points: number;
  readonly hitpoints: number;
  /** The damage a minute it lands on men. */
  readonly striking: number;
}

export function strengthOf(world: World, ctx: SystemContext, men: readonly Entity[]): Strength {
  let points = 0;
  let hitpoints = 0;
  let striking = 0;
  for (const e of men) {
    points += unitPoints(world, ctx, e);
    hitpoints += world.tryGet(e, Health)?.hitpoints ?? 0;
    const weapon = armedWith(world, ctx, e)?.weapon;
    if (weapon !== undefined) striking += bodyRate(ctx.content, weapon);
  }
  return { men: men.length, points, hitpoints, striking };
}

export function sumOf(bodies: readonly Strength[]): Strength {
  let men = 0;
  let points = 0;
  let hitpoints = 0;
  let striking = 0;
  for (const body of bodies) {
    men += body.men;
    points += body.points;
    hitpoints += body.hitpoints;
    striking += body.striking;
  }
  return { men, points, hitpoints, striking };
}

const PERMILLE = 1000;

/** The ceiling of a ratio: the product of two stays an exact integer. */
const MOST_PERMILLE = 10_000_000;

/**
 * How well `ours` stands against `theirs` where houses shoot `fire` damage a minute into the fight, in permille:
 * from 1000 on he falls first. The square law of two lines: a man's points are his attack times his survival, so a
 * line of them is worth its points times its men, and twice the men at half the points each are twice as strong. A
 * side shot at from cover for as long as the other line holds adds `2 * fire * our hitpoints / (their damage *
 * their hitpoints)`; `theirFire`, what his houses shoot, counts for his line the same way. Approximation: both
 * sides fight whole and every arrow of the houses hits.
 */
export function standing(ours: Strength, theirs: Strength, fire: number, theirFire = 0): number {
  if (theirs.men === 0) return MOST_PERMILLE;
  const match = permilleOf(ours.points * ours.men, theirs.points * theirs.men);
  const cover = 2 * permilleOf(fire, theirs.striking) * permilleOf(ours.hitpoints, theirs.hitpoints);
  const worth = Math.min(MOST_PERMILLE, match + Math.floor(cover / PERMILLE));
  if (theirFire === 0) return worth;
  return Math.floor((worth * PERMILLE) / (PERMILLE + 2 * permilleOf(theirFire, theirs.striking)));
}

/** `part` in permille of `whole`, up to {@link MOST_PERMILLE}: both integers, so the quotient floors alike
 *  everywhere. */
export function permilleOf(part: number, whole: number): number {
  return Math.min(MOST_PERMILLE, Math.floor((PERMILLE * part) / Math.max(1, whole)));
}

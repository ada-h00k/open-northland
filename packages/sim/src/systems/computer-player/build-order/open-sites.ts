import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import type { ComputerProfile } from '../difficulty.js';
import type { OpenLane } from './lanes.js';
import { laneSiteOpen } from './lanes.js';
import type { BuildOrder } from './order/entries.js';
import { seatSitePace } from './order/seat-order.js';
import {
  crewSiteCap,
  earnedSiteOpen,
  homeSiteBudget,
  homesApart,
  ringApart,
  ringTowerSite,
} from './site-budget.js';
import { coverageLaneSites, towerRingSites } from './towers/tower-coverage.js';

/** A decision's open construction sites against the clock's pace, and what may still open. */
export interface OpenSites {
  /** The sites the clock allows (`sitePace`). */
  readonly cap: number;
  /** The open sites that count against `cap`: the home sites past the housing lane's first and a ring's
   *  tower sites stand beyond the clock's, so the lines never count them. */
  readonly paced: number;
  /** Whether the clock's sites are taken, so only an earned workshop, a home site or a ring tower may still
   *  go up. */
  readonly paceTaken: boolean;
  /** Whether the housing lane may open one more home site ({@link homeSiteBudget}). */
  readonly homeOpen: boolean;
  /** Whether a tower ring's sites stand beyond the clock's ({@link ringApart}). */
  readonly ringApart: boolean;
  /** Whether the seat's men can staff one more site. A tower site opens only then: the lines' and the homes'
   *  sites come first on a seat of few men. */
  readonly crewRoom: boolean;
  /** Whether an earned workshop may open a site over the pace ({@link earnedSiteOpen}). */
  readonly earnedOpen: boolean;
  /** Whether nothing at all may open under the pace. */
  readonly full: boolean;
}

/** The {@link OpenSites} of a seat standing on `base` whose open sites are `sites`. */
export function countOpenSites(
  world: World,
  ctx: SystemContext,
  player: number,
  base: Entity,
  owned: readonly Entity[],
  sites: readonly Entity[],
  order: BuildOrder,
  profile: ComputerProfile,
): OpenSites {
  const cap = seatSitePace(world, player, profile, ctx.tick).sites;
  const apart = ringApart(profile);
  const ringTowers = apart ? sites.filter((e) => ringTowerSite(world, ctx, e)) : [];
  // The ring's towers stand beyond the clock's sites, so they never close the housing lane's.
  const clockSites = ringTowers.length === 0 ? sites : sites.filter((e) => !ringTowers.includes(e));
  const allHomesApart = homesApart(profile, ctx.tick);
  const homes = homeSiteBudget(world, ctx, player, owned, order, clockSites, cap, allHomesApart);
  const crewRoom = sites.length < crewSiteCap(world, ctx, player);
  const ringOpen = apart && crewRoom && ringTowers.length < towerRingSites(world, ctx, player);
  const paced = sites.length - homes.beyond - ringTowers.length;
  const paceTaken = paced >= cap;
  const earnedOpen = earnedSiteOpen(base, profile, paced, cap);
  return {
    cap,
    paced,
    paceTaken,
    homeOpen: homes.open,
    ringApart: apart,
    crewRoom,
    earnedOpen,
    full: paceTaken && !homes.open && !ringOpen && !earnedOpen,
  };
}

/** Whether a site is free for one more building of `lane`. */
export function laneHasSite(
  world: World,
  ctx: SystemContext,
  player: number,
  lane: OpenLane,
  open: OpenSites,
): boolean {
  const { entry, sites } = lane;
  if (entry.kind === 'housing') return open.homeOpen;
  if (entry.kind === 'towerCoverage') {
    if (!open.crewRoom) return false;
    if (open.ringApart) return sites < coverageLaneSites(world, ctx, player, entry);
  }
  return !open.paceTaken && laneSiteOpen(world, ctx, player, entry, sites, open.paced, open.cap);
}

/** The clock's sites the coverage lanes leave the lines, `cap` of them and at least one, and how many of
 *  the open ones are the lines' own; the housing lane's first site is one of theirs. A coverage lane keeps
 *  a site only while it has work it may do (`working`), so a held or met ring costs the lines nothing. */
export function lineSites(
  lanes: readonly OpenLane[],
  open: OpenSites,
  working: (lane: OpenLane) => boolean,
): { readonly own: number; readonly cap: number } {
  let own = open.paced;
  let reserved = 0;
  for (const lane of lanes) {
    if (lane.entry.kind === 'housing' || (open.ringApart && lane.entry.kind === 'towerCoverage')) continue;
    own -= lane.sites;
    if (working(lane)) reserved++;
  }
  return { own, cap: Math.max(1, open.cap - reserved) };
}

import { type ContentSet, personJob } from '@open-northland/data';
import {
  AssistantChildOrder,
  ChildOrder,
  consumeAssistantCounter,
  Female,
  MakingLove,
  Marriage,
  needsEnabled,
  ownerOf,
  recordLedgerCount,
  Settler,
  SettlerNeeds,
} from '../../../components/index.js';
import { applyNeedUnits } from '../../../components/need-scale.js';
import { CIVILIST_JOB } from '../../../core/content-index/jobs.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { carriesNeeds, mutNeeds } from '../../lifecycle/needs/index.js';
import {
  atomicDurationForName,
  atomicEventChannelDelta,
  boundAtomicAnimation,
} from '../../readviews/animations.js';
import { ATOMIC_EVENT_CHANNEL, playedIdentity } from '../../readviews/index.js';
import { stepOut } from '../../settlers/indoors.js';
import { spawnNewborn } from '../../spawn/index.js';

/** The make-love atomic id (`logicdefines.inc` `MAKE_LOVE = 78`), used to resolve the hearts phase's
 *  duration from the tribe's bound animation. */
const MAKE_LOVE_ATOMIC_ID = 78;

/** Hearts-phase length (ticks) when no make_love animation resolves from content: the `length` our pack
 *  gives `viking_civilist_make_love` (`atomicanimations.ini`), pinned as the fallback. */
const MAKE_LOVE_DURATION_FALLBACK = 240;

/** The wife and the husband, by sex, whose make_love clips {@link makeLoveDuration} reads. */
const COUPLE_SEXES = [true, false] as const;

/** How many ticks a couple of `tribe` makes love: the longer of the make_love clips the tribe binds to a
 *  grown woman's and a grown man's civilian job, or the pinned fallback when neither resolves. A nation's
 *  own time is the length its clip has. */
export function makeLoveDuration(content: ContentSet, tribe: number): number {
  const durations = COUPLE_SEXES.map((female) => makeLoveClip(content, tribe, female))
    .filter((name): name is string => name !== undefined)
    .map((name) => atomicDurationForName(content, name));
  return durations.length > 0 ? Math.max(...durations) : MAKE_LOVE_DURATION_FALLBACK;
}

/** The make_love clip `tribe` binds to a grown woman's or a grown man's civilian job. */
function makeLoveClip(content: ContentSet, tribe: number, female: boolean): string | undefined {
  const jobType = personJob(content, CIVILIST_JOB, undefined, female);
  return boundAtomicAnimation(content, playedIdentity(tribe, jobType), MAKE_LOVE_ATOMIC_ID);
}

/** The need units of company a child made gives each of the couple, from the make_love clip's events. */
export function makeLoveCompanyUnits(content: ContentSet, tribe: number, female: boolean): number {
  const clip = makeLoveClip(content, tribe, female);
  return clip === undefined ? 0 : atomicEventChannelDelta(content, clip, ATOMIC_EVENT_CHANNEL.LEISURE);
}

/** Pay `e` the company of its make_love clip, as a talk pays its own. Our rule: coming home for anything else
 *  gives none. Approximation: no clip plays on a couple indoors, so its events land together at the birth. */
function payCompany(world: World, ctx: SystemContext, e: Entity): void {
  if (!needsEnabled(world) || !world.has(e, SettlerNeeds) || !carriesNeeds(world, ctx.content, e)) return;
  const units = makeLoveCompanyUnits(ctx.content, world.get(e, Settler).tribe, world.has(e, Female));
  if (units === 0) return;
  const needs = mutNeeds(world, e, ctx.tick);
  needs.enjoyment = applyNeedUnits(needs.enjoyment, units);
}

/** The birth: the newborn joins the family, linked to both parents, and the family steps back outside.
 *  Emits `settlerBorn` (the original's `DM_MUSIC_TYPE_JINGLE_BIRTH` moment). Named approximation: the
 *  give_birth atomic (`logicdefines.inc` 80) is never played, because no birth animation is bound. */
export function birth(
  world: World,
  ctx: SystemContext,
  mother: Entity,
  father: Entity,
  home: Entity,
  sex: 'female' | 'male',
): void {
  const baby = spawnNewborn(world, ctx.content, mother, home, sex, ctx.names, ctx.tick);
  world.mut(mother, Marriage).child = baby;
  world.mut(father, Marriage).child = baby;
  // A counter-funded order pays its assistant counter the moment the child exists.
  if (world.has(mother, AssistantChildOrder)) {
    consumeAssistantCounter(world, ownerOf(world, mother), sex === 'female' ? 'extraWomen' : 'extraMen');
    world.remove(mother, AssistantChildOrder);
  }
  world.remove(mother, ChildOrder);
  world.remove(mother, MakingLove);
  payCompany(world, ctx, mother);
  payCompany(world, ctx, father);
  stepOut(world, mother);
  stepOut(world, father);
  recordLedgerCount(world, ownerOf(world, baby), 'settlersBorn');
  ctx.events.emit({ kind: 'settlerBorn', entity: baby });
}

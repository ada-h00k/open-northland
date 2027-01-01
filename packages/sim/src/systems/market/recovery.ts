import type { ContentSet } from '@open-northland/data';
import { dropRestedGluts, MarketGluts } from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { System } from '../context.js';

/** Seconds between two steps of the prices' return to rest. */
const RECOVERY_STEP_SECONDS = 10;
const RECOVERY_STEP_TICKS = RECOVERY_STEP_SECONDS * TICKS_PER_SECOND;

/** Content-keyed: how long a market takes to forget a trade. The glut is the player's over all its markets,
 *  so every market type reads the first one's figure. */
const recoveryByContent = new WeakMap<ContentSet, number | undefined>();

function recoverySecondsOf(content: ContentSet): number | undefined {
  if (!recoveryByContent.has(content))
    recoveryByContent.set(
      content,
      content.buildings.find((type) => type.market !== undefined)?.market?.recoverySeconds,
    );
  return recoveryByContent.get(content);
}

/** What is left of `glut` after one step. */
function recovered(glut: number, seconds: number): number {
  const step = Math.max(1, Math.floor((Math.abs(glut) * RECOVERY_STEP_SECONDS) / seconds));
  return glut > 0 ? Math.max(0, glut - step) : Math.min(0, glut + step);
}

/**
 * Every {@link RECOVERY_STEP_SECONDS} each good's glut, and the spoils', loses the same share of itself, at
 * least the smallest part it is counted in, so prices drift back to rest: fast far from it, slowly near it.
 */
export const marketRecoverySystem: System = (world, ctx) => {
  if (ctx.tick % RECOVERY_STEP_TICKS !== 0) return;
  const seconds = recoverySecondsOf(ctx.content);
  if (seconds === undefined) return;
  for (const carrier of [...world.canonicalQuery(MarketGluts)]) {
    const held = world.mut(carrier, MarketGluts);
    for (const [good, glut] of [...held.gluts]) {
      const left = recovered(glut, seconds);
      if (left === 0) held.gluts.delete(good);
      else held.gluts.set(good, left);
    }
    held.spoils = recovered(held.spoils, seconds);
    dropRestedGluts(world, carrier);
  }
};

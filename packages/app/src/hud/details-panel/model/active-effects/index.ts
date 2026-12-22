import { hexDistanceBetween, MISSION_BEHAVIOUR } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { entitiesWith, systems, type WorldSnapshot } from '@open-northland/sim';
import {
  hasMissionBehaviour,
  heroOfComponents,
  ownerPlayerOf,
  type SnapshotEntity,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import type { Comp, UnitPanelModelContext } from '../context.js';
import { templeBlessing } from '../temple-fire.js';
import { bodyEffects } from './body.js';
import { ACTIVE_EFFECT_ORDER, type ActiveEffect, type ActiveEffectKind, effect } from './effect.js';
import { needEffects } from './needs.js';
import { nodeOf, walkSpeedChangePct } from './person.js';

export { ACTIVE_EFFECT_ORDER, type ActiveEffect, type ActiveEffectKind } from './effect.js';

const PERCENT = 100;
/** The states of the body that take Health or give it back. */
const HEALTH_MOVERS: readonly ActiveEffectKind[] = ['poisoned', 'burning', 'mending'];

/** The effects acting on a person at the snapshot's tick: what is at work in his body, his needs' effects
 *  when `needs` (the panel shows its need bars), and, unless he is another seat's, a temple's blessing and
 *  what the map set on him. */
export function activeEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  options: { readonly needs: boolean; readonly foreign: boolean },
): readonly ActiveEffect[] {
  const effects: ActiveEffect[] = [...bodyEffects(snapshot, ent)];
  const blessed = !options.foreign && isBlessed(ctx, snapshot, ent);
  if (options.needs) {
    const healthMoves = blessed || effects.some((each) => HEALTH_MOVERS.includes(each.kind));
    effects.push(...needEffects(ctx, snapshot, ent, healthMoves));
  }
  if (blessed) effects.push(blessedEffect(options.needs && needsMove(ent)));
  if (!options.foreign) effects.push(...mapEffects(ent, ent.components as Comp));
  return effects.sort((a, b) => ACTIVE_EFFECT_ORDER.indexOf(a.kind) - ACTIVE_EFFECT_ORDER.indexOf(b.kind));
}

/** Whether a temple of the person's seat or of an ally blesses him where he stands (the sim's
 *  `templeAuraSystem`). Reads the map's temples alone. */
function isBlessed(ctx: UnitPanelModelContext, snapshot: WorldSnapshot, ent: SnapshotEntity): boolean {
  const owner = ownerPlayerOf(ent);
  const at = nodeOf(snapshot, ent);
  if (owner === undefined || at === undefined) return false;
  return entitiesWith(snapshot, 'TempleFire').some((temple) => {
    if (templeBlessing(temple)?.state !== 'on') return false;
    const host = ownerPlayerOf(temple);
    if (host === undefined || (host !== owner && ctx.allied?.(host, owner) !== true)) return false;
    const anchor = nodeOf(snapshot, temple);
    if (anchor === undefined) return false;
    return hexDistanceBetween(anchor.hx, anchor.hy, at.hx, at.hy) <= systems.TEMPLE_AURA_RANGE;
  });
}

/** Whether the person's need bars change at all: a script or a hero's nature holds some still. */
function needsMove(ent: SnapshotEntity): boolean {
  const needs = storedNeedsOf(ent);
  return needs !== undefined && needs.drain !== 'none';
}

/** The blessing, with what it does for Religion when `religion` moves. */
function blessedEffect(religion: boolean): ActiveEffect {
  const copy = messages().hud.effects.blessed;
  const values = {
    hp: systems.TEMPLE_AURA_HITPOINTS,
    max: systems.blessedHitpointCeiling(PERCENT),
    religion: (systems.NEED_SATED_UNITS * PERCENT) / systems.NEED_RESERVE_UNITS,
  };
  return effect(
    'blessed',
    { title: copy.title, text: formatMessage(religion ? copy.textReligion : copy.text, values) },
    { until: copy.until },
  );
}

/** What the map set on the person that changes one of his numbers, an effect each. What every hero is
 *  created with is his nature, not the map's doing, and is left out. */
function mapEffects(ent: SnapshotEntity, comps: Comp): ActiveEffect[] {
  const copy = messages().hud.effects;
  const effects: ActiveEffect[] = [];
  const add = (kind: Extract<ActiveEffectKind, keyof typeof copy.byMap>, pct = 0): void => {
    const { title, text } = copy.byMap[kind];
    effects.push(effect(kind, { title, text: formatMessage(text, { pct }) }, null));
  };
  const innate = heroOfComponents(comps) === undefined ? 0 : systems.HERO_BEHAVIOUR;
  const has = (bit: number): boolean => (innate & bit) === 0 && hasMissionBehaviour(ent, bit);
  if (comps.FrostBlows !== undefined) add('frostBlows');
  if (has(MISSION_BEHAVIOUR.NEEDS_FROZEN)) add('needsNothing');
  if (has(MISSION_BEHAVIOUR.INVULNERABLE)) add('unharmable');
  if (has(MISSION_BEHAVIOUR.WALKS_SLOWLY)) add('slow', -walkSpeedChangePct(comps, { walksSlowly: true }));
  if (has(MISSION_BEHAVIOUR.WALKS_FAST)) add('fast', walkSpeedChangePct(comps, { walksFast: true }));
  if (has(MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE)) add('noExperience');
  if (has(MISSION_BEHAVIOUR.SHOES_DO_NOT_WEAR)) add('shoesLast');
  // Only a child grows up.
  if (has(MISSION_BEHAVIOUR.AGELESS) && comps.Age !== undefined) add('ageless');
  return effects;
}

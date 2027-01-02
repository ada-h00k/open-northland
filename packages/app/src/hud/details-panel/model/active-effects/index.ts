import { hexDistanceBetween, MISSION_BEHAVIOUR } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { entitiesWith, systems, type WorldSnapshot } from '@open-northland/sim';
import { jobDisplayName } from '@open-northland/world/game/names';
import {
  hasMissionBehaviour,
  healthOf,
  heroOfComponents,
  ownerPlayerOf,
  practisedTradesOf,
  type SnapshotEntity,
  settlerSkillOf,
  settlerTribeOf,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import { PRACTISED_LEARNING_TIMES } from '../../../experience-gain.js';
import { type Comp, playedJobIn, type UnitPanelModelContext } from '../context.js';
import { blessesUnfed, kneelsToBless } from '../temple-fire.js';
import { bodyEffects } from './body.js';
import { ACTIVE_EFFECT_ORDER, type ActiveEffect, type ActiveEffectKind, effect } from './effect.js';
import { hidingEffect } from './hiding.js';
import { energySpent, needEffects } from './needs.js';
import { nodeOf, walkSpeedChangePct } from './person.js';

export { ACTIVE_EFFECT_ORDER, type ActiveEffect, type ActiveEffectKind } from './effect.js';

const PERCENT = 100;
/** The states of the body that take Health or give it back. */
const HEALTH_MOVERS: readonly ActiveEffectKind[] = [
  'poisoned',
  'ablaze',
  'burning',
  'potionMending',
  'mending',
];

/** The effects acting on a person at the snapshot's tick: what is at work in his body, his needs' effects
 *  when `needs` (the panel shows its need bars), and, unless he is another seat's, his hiding, a blessing and what the
 *  map set on him. */
export function activeEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  options: { readonly needs: boolean; readonly foreign: boolean },
): readonly ActiveEffect[] {
  const effects: ActiveEffect[] = [...bodyEffects(snapshot, ent)];
  const hiding = options.foreign ? null : hidingEffect(ctx, ent, snapshot.tick);
  if (hiding !== null) effects.push(hiding);
  const surplus = options.foreign ? null : surplusPct(ent);
  const blessed = options.foreign ? null : blesserOf(ctx, snapshot, ent);
  if (options.needs) {
    const healthMoves = blessed !== null || effects.some((each) => HEALTH_MOVERS.includes(each.kind));
    effects.push(...needEffects(ctx, snapshot, ent, healthMoves));
  }
  if (blessed !== null) effects.push(blessedEffect(blessed, options.needs && needsMove(ent)));
  else if (surplus !== null) effects.push(surplusEffect(surplus));
  if (!options.foreign)
    effects.push(...practisedEffects(ctx, ent), ...mapEffects(ent, ent.components as Comp));
  return effects.sort((a, b) => ACTIVE_EFFECT_ORDER.indexOf(a.kind) - ACTIVE_EFFECT_ORDER.indexOf(b.kind));
}

/** What heals a person: a map-scripted temple or a priest, and the hitpoints a second it gives. */
interface Blesser {
  readonly by: 'temple' | 'priest';
  readonly hp: number;
}

/** What of the person's seat or of an ally's heals him where he stands: a map-scripted temple or a priest at
 *  his blessing (the sim's `lifecycle/temple/`), or null. A priest heals nobody whose Energy is spent, a
 *  scripted temple does. */
function blesserOf(ctx: UnitPanelModelContext, snapshot: WorldSnapshot, ent: SnapshotEntity): Blesser | null {
  const owner = ownerPlayerOf(ent);
  const at = nodeOf(snapshot, ent);
  if (owner === undefined || at === undefined) return null;
  const reaches = (source: SnapshotEntity, range: number): boolean => {
    const host = ownerPlayerOf(source);
    if (host === undefined || (host !== owner && ctx.allied?.(host, owner) !== true)) return false;
    const from = nodeOf(snapshot, source);
    return from !== undefined && hexDistanceBetween(from.hx, from.hy, at.hx, at.hy) <= range;
  };
  const byTemple = entitiesWith(snapshot, 'TempleFire').some(
    (temple) => blessesUnfed(temple) && reaches(temple, systems.TEMPLE_AURA_RANGE),
  );
  if (byTemple) return { by: 'temple', hp: systems.TEMPLE_AURA_HITPOINTS };
  const needs = storedNeedsOf(ent);
  if (needs !== undefined && energySpent(needs, snapshot.tick)) return null;
  let hp = 0;
  for (const priest of entitiesWith(snapshot, 'BlessingOil')) {
    if (!kneelsToBless(priest)) continue;
    const skill = priestPercent(ctx, priest);
    if (reaches(priest, systems.blessingRadiusAt(skill))) hp += systems.blessingHitpointsAt(skill);
  }
  return hp > 0 ? { by: 'priest', hp } : null;
}

/** The experience percent `priest` blesses by, off his trade's general track, up to the most his nation
 *  reads. */
function priestPercent(ctx: UnitPanelModelContext, priest: SnapshotEntity): number {
  const jobType = playedJobIn(ctx, priest);
  const track = ctx.jobExperience.find((t) => t.jobType === jobType && t.goodTypes.length === 0);
  if (track === undefined) return 0;
  const nation = ctx.tribes.find((tribe) => tribe.typeId === settlerTribeOf(priest))?.nation;
  return systems.experiencePercent(
    settlerSkillOf(priest.components).get(track.typeId) ?? 0,
    systems.experienceMaxPctIn(nation, track.jobType),
  );
}

/** Whether the person's need bars change at all: a script or a hero's nature holds some still. */
function needsMove(ent: SnapshotEntity): boolean {
  const needs = storedNeedsOf(ent);
  return needs !== undefined && needs.drain !== 'none';
}

/** The percent of his most Health a person has while it stands over the whole, as a blessing leaves it; null at
 *  or under it. Rounded up, so a surplus never reads as the whole. */
function surplusPct(ent: SnapshotEntity): number | null {
  const health = healthOf(ent);
  return health === undefined || health.hitpoints <= health.max
    ? null
    : Math.ceil((health.hitpoints * PERCENT) / health.max);
}

function surplusEffect(pct: number): ActiveEffect {
  const copy = messages().hud.effects.blessed;
  return effect('blessed', { title: copy.title, text: formatMessage(copy.surplus, { pct }) }, null);
}

/** A blessing at work on him, with what it does for Religion when `religion` moves. */
function blessedEffect({ by, hp }: Blesser, religion: boolean): ActiveEffect {
  const copy = messages().hud.effects.blessed;
  const values = {
    hp,
    max: systems.blessedHitpointCeiling(PERCENT),
    religion: (systems.NEED_SATED_UNITS * PERCENT) / systems.NEED_RESERVE_UNITS,
  };
  return effect(
    'blessed',
    { title: copy.title, text: formatMessage(religion ? copy.textReligion : copy.text, values) },
    { until: by === 'temple' ? copy.until : copy.untilPriest },
  );
}

/** The practice course he served in the trade he holds now, which he learns faster for good. */
function practisedEffects(ctx: UnitPanelModelContext, ent: SnapshotEntity): readonly ActiveEffect[] {
  const jobType = playedJobIn(ctx, ent);
  if (jobType === undefined || !practisedTradesOf(ent.components).includes(jobType)) return [];
  const { title, text } = messages().hud.effects.practised;
  const values = { trade: jobDisplayName(ctx, jobType), times: PRACTISED_LEARNING_TIMES };
  return [effect('practised', { title, text: formatMessage(text, values) }, null)];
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

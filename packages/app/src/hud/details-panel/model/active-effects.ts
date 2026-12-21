import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import {
  components,
  DEFAULT_NODE_ROUGHNESS,
  ONE,
  type SettlerNeedsView,
  systems,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import type { EffectIcon } from '@open-northland/ui/parts/effect-icon';
import {
  hasMissionBehaviour,
  heldWeaponGood,
  isInvulnerable,
  num,
  ownerPlayerOf,
  type SnapshotEntity,
  seatInvulnerable,
  settlerExperienceOf,
  settlerJobType,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import type { Comp, UnitPanelModelContext } from './context.js';

/** The modifiers the panel shows acting on a person, in the strip's fixed order: the harmful ones first,
 *  then the map's rules for the person, then the helpful ones. A new effect adds a kind here and its
 *  entry below. */
export const ACTIVE_EFFECT_ORDER = [
  'rooted',
  'frost',
  'starving',
  'tired',
  'mapRules',
  'drainRelief',
] as const;

export type ActiveEffectKind = (typeof ACTIVE_EFFECT_ORDER)[number];

/** Whether an effect hurts the person, helps him, or is a rule the map set, which may do either. */
export type ActiveEffectTone = 'harm' | 'boon' | 'rule';

/** One modifier acting on a person now. */
export interface ActiveEffect {
  readonly kind: ActiveEffectKind;
  readonly icon: EffectIcon;
  readonly tone: ActiveEffectTone;
  readonly title: string;
  /** What it changes, with its size, in one or a few sentences. */
  readonly text: string;
  /** Game seconds it still lasts; null for one that holds as long as its cause. */
  readonly secondsLeft: number | null;
  /** What ends it, for one that holds as long as its cause; null when nothing the player does ends it. */
  readonly until: string | null;
}

const PERCENT = 100;

/** The effects acting on a person at the snapshot's tick, read off its own components only. Its needs'
 *  effects when `needs` (the panel shows its need bars), and the map's rules for it unless it is
 *  another seat's. */
export function activeEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  options: { readonly needs: boolean; readonly foreign: boolean },
): readonly ActiveEffect[] {
  const tick = snapshot.tick;
  const comps = ent.components as Comp;
  const effects: ActiveEffect[] = [];
  const rooted = rootedEffect(comps, tick);
  if (rooted !== null) effects.push(rooted);
  const frost = frostEffect(comps, tick);
  if (frost !== null) effects.push(frost);
  if (options.needs) effects.push(...needEffects(ctx, snapshot, ent, tick));
  if (!options.foreign) {
    const rules = mapRulesEffect(ent, comps);
    if (rules !== null) effects.push(rules);
  }
  return effects.sort((a, b) => ACTIVE_EFFECT_ORDER.indexOf(a.kind) - ACTIVE_EFFECT_ORDER.indexOf(b.kind));
}

/** Starving, tiredness and a running drain relief, off the person's stored needs. */
function needEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  tick: number,
): ActiveEffect[] {
  const needs = storedNeedsOf(ent);
  if (needs === undefined) return [];
  const effects: ActiveEffect[] = [];
  if (starves(snapshot, ent, needs, tick)) effects.push(starvingEffect());
  const tiredness = components.tirednessOfNeeds(needs);
  if (tiredness !== 'rested') effects.push(tiredEffect(ctx, ent.components as Comp, tiredness));
  const reliefPct = systems.drainReliefPctAt(needs, tick);
  if (reliefPct > 0) {
    const copy = messages().hud.effects.relief;
    effects.push({
      kind: 'drainRelief',
      icon: 'relief',
      tone: 'boon',
      title: copy.title,
      text: formatMessage(copy.text, { pct: reliefPct }),
      secondsLeft: systems.drainReliefTicksLeft(needs, tick) / TICKS_PER_SECOND,
      until: null,
    });
  }
  return effects;
}

/** Whether the sim's hitpoint step starves the person: a grown settler with a trade whose Energy has run
 *  out while its needs drain, and no script or seat rule keeps it unharmed. */
function starves(
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  needs: SettlerNeedsView,
  tick: number,
): boolean {
  if (needs.drain === 'none' || systems.needLevel(needs, 'hunger', tick) < ONE) return false;
  if (settlerJobType(ent) === undefined || isInvulnerable(ent)) return false;
  const owner = ownerPlayerOf(ent);
  return owner === undefined || !seatInvulnerable(snapshot, owner);
}

function starvingEffect(): ActiveEffect {
  const copy = messages().hud.effects.starving;
  return {
    kind: 'starving',
    icon: 'starving',
    tone: 'harm',
    title: copy.title,
    text: formatMessage(copy.text, { hp: systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND }),
    secondsLeft: null,
    until: copy.until,
  };
}

/** Tiredness: a slower step and swing, and a bowman's lost accuracy where his tiredness costs him any. */
function tiredEffect(
  ctx: UnitPanelModelContext,
  comps: Comp,
  tiredness: Exclude<components.Tiredness, 'rested'>,
): ActiveEffect {
  const copy = messages().hud.effects.tired;
  const values = {
    walk: -walkSpeedChangePct(comps, { tired: true }),
    attack: components.tiredAttackDragPct(tiredness),
    aim: lostAccuracy(ctx, comps, tiredness),
  };
  return {
    kind: 'tired',
    icon: 'tired',
    tone: 'harm',
    title: copy.title[tiredness],
    text: formatMessage(values.aim > 0 ? copy.textAim : copy.text, values),
    secondsLeft: null,
    until: formatMessage(copy.until, {
      pct: (systems.NEED_DRIVE_UNITS * PERCENT) / systems.NEED_RESERVE_UNITS,
    }),
  };
}

/** The percent `over` changes the person's walking speed by on common land, his shoes as he wears them:
 *  negative for a slower step. */
function walkSpeedChangePct(comps: Comp, over: Partial<typeof systems.UNMODIFIED_STEP>): number {
  const plain = { ...systems.UNMODIFIED_STEP, shoes: wearsLiveBoots(comps) };
  const before = systems.walkStepTicks(DEFAULT_NODE_ROUGHNESS, plain);
  const after = systems.walkStepTicks(DEFAULT_NODE_ROUGHNESS, { ...plain, ...over });
  return Math.round(PERCENT * (before / after - 1));
}

function wearsLiveBoots(comps: Comp): boolean {
  const boots = (comps.Equipment as { boots?: { degreeOfUse?: unknown } | null } | undefined)?.boots;
  const used = boots == null ? undefined : num(boots.degreeOfUse);
  return used !== undefined && used < ONE;
}

/** The points of accuracy `tiredness` takes off the person's shots: none without a bow or the sim's fight
 *  read, and none for a marksman sure enough to shoot true either way. */
function lostAccuracy(ctx: UnitPanelModelContext, comps: Comp, tiredness: components.Tiredness): number {
  const settler = ctx.identityOf(comps);
  if (ctx.fightEffects === undefined || settler === undefined) return 0;
  const held = heldWeaponGood(comps);
  const experience = settlerExperienceOf(comps);
  const rested = ctx.fightEffects(settler, held, experience, 'rested').accuracyPct;
  const tired = ctx.fightEffects(settler, held, experience, tiredness).accuracyPct;
  return rested === null || tired === null ? 0 : rested - tired;
}

/** A thrown good's root: the body takes no step until it lets go, and still strikes, shoots and works. */
function rootedEffect(comps: Comp, tick: number): ActiveEffect | null {
  const until = num((comps.WalkRoot as { until?: unknown } | undefined)?.until);
  if (until === undefined || until <= tick) return null;
  const copy = messages().hud.effects.rooted;
  return {
    kind: 'rooted',
    icon: 'frozen',
    tone: 'harm',
    title: copy.title,
    text: copy.text,
    secondsLeft: (until - tick) / TICKS_PER_SECOND,
    until: null,
  };
}

/** Frost on the body: frozen solid it holds still until the ice lets go, chilled it slows every pace by
 *  what its frost takes off until the frost has melted. */
function frostEffect(comps: Comp, tick: number): ActiveEffect | null {
  const frost = comps.Frost as { amount?: unknown; tick?: unknown } | undefined;
  const amount = num(frost?.amount);
  const since = num(frost?.tick);
  if (amount === undefined || since === undefined) return null;
  const copy = messages().hud.effects.frost;
  if (frozenSolid(comps)) {
    return {
      kind: 'frost',
      icon: 'frozen',
      tone: 'harm',
      title: copy.title.frozen,
      text: copy.frozen,
      secondsLeft: Math.max(0, since - tick) / TICKS_PER_SECOND,
      until: null,
    };
  }
  const left = components.meltedFrost(amount, tick - since);
  const slowerPct = components.frostDragPct(left);
  if (slowerPct <= 0) return null;
  return {
    kind: 'frost',
    icon: 'chill',
    tone: 'harm',
    title: copy.title.chilled,
    text: formatMessage(copy.chilled, { pct: slowerPct }),
    secondsLeft: left / components.FROST_THAW_PER_TICK / TICKS_PER_SECOND,
    until: null,
  };
}

function frozenSolid(comps: Comp): boolean {
  const atomic = comps.CurrentAtomic as { effect?: { kind?: unknown } } | undefined;
  return atomic?.effect?.kind === 'frozen';
}

/** The map's rules that change one of the person's numbers, a line each, in the flags' order. */
function mapRulesEffect(ent: SnapshotEntity, comps: Comp): ActiveEffect | null {
  const copy = messages().hud.effects.mapRules;
  const rules: string[] = [];
  const has = (bit: number): boolean => hasMissionBehaviour(ent, bit);
  if (has(MISSION_BEHAVIOUR.NEEDS_FROZEN)) rules.push(copy.needsHeld);
  if (has(MISSION_BEHAVIOUR.INVULNERABLE)) rules.push(copy.invulnerable);
  if (has(MISSION_BEHAVIOUR.WALKS_SLOWLY)) {
    rules.push(formatMessage(copy.walksSlowly, { pct: -walkSpeedChangePct(comps, { walksSlowly: true }) }));
  }
  if (has(MISSION_BEHAVIOUR.WALKS_FAST)) {
    rules.push(formatMessage(copy.walksFast, { pct: walkSpeedChangePct(comps, { walksFast: true }) }));
  }
  if (has(MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE)) rules.push(copy.noExperience);
  if (has(MISSION_BEHAVIOUR.SHOES_DO_NOT_WEAR)) rules.push(copy.shoesLast);
  // Only a child grows up.
  if (has(MISSION_BEHAVIOUR.AGELESS) && comps.Age !== undefined) rules.push(copy.ageless);
  if (rules.length === 0) return null;
  return {
    kind: 'mapRules',
    icon: 'map',
    tone: 'rule',
    title: copy.title,
    text: rules.join('\n'),
    secondsLeft: null,
    until: null,
  };
}

import { hexDistanceBetween, MISSION_BEHAVIOUR } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import {
  components,
  DEFAULT_NODE_ROUGHNESS,
  entitiesWith,
  nodeHxOfPosition,
  nodeHyOfPosition,
  ONE,
  type SettlerNeedsView,
  systems,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import type { EffectIcon } from '@open-northland/ui/parts/effect-icon';
import {
  hasMissionBehaviour,
  healthOf,
  heldWeaponGood,
  heroOfComponents,
  isInvulnerable,
  num,
  ownerPlayerOf,
  positionOf,
  type SnapshotEntity,
  seatInvulnerable,
  settlerExperienceOf,
  settlerJobType,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import { countdownText } from '../../countdown.js';
import { type Comp, goodDef, type UnitPanelModelContext } from './context.js';
import { templeBlessing } from './temple-fire.js';

/** The states the panel shows acting on a person, in the strip's fixed order: the harmful ones first, the
 *  gravest ahead, then the helpful ones, then what the map set on the person. */
export const ACTIVE_EFFECT_ORDER = [
  'frozen',
  'stunned',
  'starving',
  'spent',
  'tired',
  'chilled',
  'faithless',
  'blessed',
  'relief',
  'frostBlows',
  'needsNothing',
  'unharmable',
  'slow',
  'fast',
  'noExperience',
  'shoesLast',
  'ageless',
] as const satisfies readonly EffectIcon[];

export type ActiveEffectKind = (typeof ACTIVE_EFFECT_ORDER)[number];

/** How an effect reads at a glance: it stops or kills the person, it hinders him, it helps him, or the map
 *  set it. */
export type ActiveEffectTone = 'danger' | 'warn' | 'boon' | 'rule';

const TONE: Readonly<Record<ActiveEffectKind, ActiveEffectTone>> = {
  frozen: 'danger',
  stunned: 'danger',
  starving: 'danger',
  spent: 'danger',
  tired: 'warn',
  chilled: 'warn',
  faithless: 'warn',
  blessed: 'boon',
  relief: 'boon',
  frostBlows: 'rule',
  needsNothing: 'rule',
  unharmable: 'rule',
  slow: 'rule',
  fast: 'rule',
  noExperience: 'rule',
  shoesLast: 'rule',
  ageless: 'rule',
};

/** One state acting on a person now. */
export interface ActiveEffect {
  readonly kind: ActiveEffectKind;
  readonly tone: ActiveEffectTone;
  readonly title: string;
  /** What it changes, with its size, in one or a few sentences. */
  readonly text: string;
  /** Game seconds it still lasts; null for one that holds as long as its cause. */
  readonly secondsLeft: number | null;
  /** What ends it or where it holds, for one that holds as long as its cause; null for a timed one. */
  readonly until: string | null;
}

const PERCENT = 100;

function effect(
  kind: ActiveEffectKind,
  copy: { readonly title: string; readonly text: string },
  ends: { readonly secondsLeft: number } | { readonly until: string },
): ActiveEffect {
  return {
    kind,
    tone: TONE[kind],
    title: copy.title,
    text: copy.text,
    secondsLeft: null,
    until: null,
    ...ends,
  };
}

/** The effects acting on a person at the snapshot's tick: what holds or slows his body, his needs' effects
 *  when `needs` (the panel shows its need bars), and, unless he is another seat's, a temple's blessing and
 *  what the map set on him. */
export function activeEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  options: { readonly needs: boolean; readonly foreign: boolean },
): readonly ActiveEffect[] {
  const tick = snapshot.tick;
  const comps = ent.components as Comp;
  const effects: ActiveEffect[] = [];
  const held = heldEffect(comps, tick);
  if (held !== null) effects.push(held);
  const chilled = held?.kind === 'frozen' ? null : chilledEffect(comps, tick);
  if (chilled !== null) effects.push(chilled);
  const blessed = !options.foreign && isBlessed(ctx, snapshot, ent);
  if (options.needs) effects.push(...needEffects(ctx, snapshot, ent, blessed));
  if (blessed) effects.push(blessedEffect(options.needs && needsMove(ent)));
  if (!options.foreign) effects.push(...mapEffects(ent, comps));
  return effects.sort((a, b) => ACTIVE_EFFECT_ORDER.indexOf(a.kind) - ACTIVE_EFFECT_ORDER.indexOf(b.kind));
}

/** Starving, tiredness, a spent faith and a running drain relief, off the person's stored needs. */
function needEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  blessed: boolean,
): ActiveEffect[] {
  const needs = storedNeedsOf(ent);
  if (needs === undefined) return [];
  const { tick } = snapshot;
  const effects: ActiveEffect[] = [];
  if (starves(snapshot, ent, needs, tick)) effects.push(starvingEffect(ctx, ent, blessed));
  const tiredness = components.tirednessOfNeeds(needs);
  if (tiredness !== 'rested') effects.push(tiredEffect(ctx, ent.components as Comp, tiredness));
  if (lacksFaith(ctx, ent, needs)) {
    const copy = messages().hud.effects.faithless;
    effects.push(effect('faithless', copy, { until: copy.until }));
  }
  const reliefPct = systems.drainReliefPctAt(needs, tick);
  if (reliefPct > 0) {
    const copy = messages().hud.effects.relief;
    effects.push(
      effect(
        'relief',
        { title: copy.title, text: formatMessage(copy.text, { pct: reliefPct }) },
        { secondsLeft: systems.drainReliefTicksLeft(needs, tick) / TICKS_PER_SECOND },
      ),
    );
  }
  return effects;
}

/** Whether an empty Religion bar holds up the person's trade. */
function lacksFaith(ctx: UnitPanelModelContext, ent: SnapshotEntity, needs: SettlerNeedsView): boolean {
  if (needs.drain === 'none' || needs.piety < ONE) return false;
  const job = settlerJobType(ent);
  return job !== undefined && ctx.needsReligion?.(job) === true;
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

/** Starving, with the time his Health lasts, unless a blessing heals him faster than hunger wounds him or
 *  the healing draught he carries will put his death off. */
function starvingEffect(ctx: UnitPanelModelContext, ent: SnapshotEntity, blessed: boolean): ActiveEffect {
  const copy = messages().hud.effects.starving;
  const perSecond = systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND;
  const hitpoints = healthOf(ent)?.hitpoints;
  const until =
    hitpoints === undefined || blessed || carriesHealingDraught(ctx, ent.components as Comp)
      ? copy.until
      : formatMessage(copy.untilDeath, { time: countdownText(hitpoints / perSecond) });
  return effect(
    'starving',
    { title: copy.title, text: formatMessage(copy.text, { hp: perSecond }) },
    { until },
  );
}

/** Whether his bag holds a draught he drinks as his wounds deepen. */
function carriesHealingDraught(ctx: UnitPanelModelContext, comps: Comp): boolean {
  const bag = (comps.Equipment as { misc?: unknown } | undefined)?.misc;
  if (!Array.isArray(bag)) return false;
  return bag.some((held: { goodType?: unknown } | null) => {
    const good = num(held?.goodType);
    const equip = good === undefined ? undefined : goodDef(ctx, good)?.equip;
    return equip?.restorePct?.healthMax !== undefined && equip.stopsToDrink !== true;
  });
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
  return effect(
    tiredness,
    {
      title: copy.title[tiredness],
      text: formatMessage(values.aim > 0 ? copy.textAim : copy.text, values),
    },
    {
      until: formatMessage(copy.until, {
        pct: (systems.NEED_DRIVE_UNITS * PERCENT) / systems.NEED_RESERVE_UNITS,
      }),
    },
  );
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

/** A body that cannot act: frozen solid until the ice lets go, or stunned by a critical hit until the stun
 *  has run. */
function heldEffect(comps: Comp, tick: number): ActiveEffect | null {
  const copy = messages().hud.effects;
  const atomic = comps.CurrentAtomic as { effect?: { kind?: unknown }; duration?: unknown } | undefined;
  switch (atomic?.effect?.kind) {
    case 'frozen': {
      const until = num((comps.Frost as { tick?: unknown } | undefined)?.tick) ?? tick;
      return effect('frozen', copy.frozen, { secondsLeft: Math.max(0, until - tick) / TICKS_PER_SECOND });
    }
    case 'stunned': {
      const clock = comps.AtomicClock as components.AtomicClockState | undefined;
      const elapsed = clock === undefined ? 0 : components.atomicElapsed(clock, tick);
      const left = Math.max(0, (num(atomic?.duration) ?? 0) - elapsed);
      return effect('stunned', copy.stunned, { secondsLeft: left / TICKS_PER_SECOND });
    }
    default:
      return null;
  }
}

/** Frost short of freezing: it slows every pace by what it takes off until it has melted. */
function chilledEffect(comps: Comp, tick: number): ActiveEffect | null {
  const frost = comps.Frost as { amount?: unknown; tick?: unknown } | undefined;
  const amount = num(frost?.amount);
  const since = num(frost?.tick);
  if (amount === undefined || since === undefined) return null;
  const left = components.meltedFrost(amount, tick - since);
  const pct = components.frostDragPct(left);
  if (pct <= 0) return null;
  const copy = messages().hud.effects.chilled;
  return effect(
    'chilled',
    { title: copy.title, text: formatMessage(copy.text, { pct }) },
    { secondsLeft: left / components.FROST_THAW_PER_TICK / TICKS_PER_SECOND },
  );
}

/** Whether a temple of the person's seat or of an ally blesses him where he stands (the sim's
 *  `templeAuraSystem`). Reads the map's temples alone. */
function isBlessed(ctx: UnitPanelModelContext, snapshot: WorldSnapshot, ent: SnapshotEntity): boolean {
  const owner = ownerPlayerOf(ent);
  const at = positionOf(ent, snapshot.tick);
  if (owner === undefined || at === undefined) return false;
  const hx = nodeHxOfPosition(at.x, at.y);
  const hy = nodeHyOfPosition(at.x, at.y);
  return entitiesWith(snapshot, 'TempleFire').some((temple) => {
    if (templeBlessing(temple)?.state !== 'on') return false;
    const host = ownerPlayerOf(temple);
    if (host === undefined || (host !== owner && ctx.allied?.(host, owner) !== true)) return false;
    const anchor = positionOf(temple, snapshot.tick);
    if (anchor === undefined) return false;
    const reach = hexDistanceBetween(
      nodeHxOfPosition(anchor.x, anchor.y),
      nodeHyOfPosition(anchor.x, anchor.y),
      hx,
      hy,
    );
    return reach <= systems.TEMPLE_AURA_RANGE;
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
    effects.push(effect(kind, { title, text: formatMessage(text, { pct }) }, { until: copy.setByMap }));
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

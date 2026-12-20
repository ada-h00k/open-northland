import { formatMessage, messages } from '@open-northland/i18n';
import { components, DEFAULT_NODE_ROUGHNESS, ONE, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import type { EffectIcon } from '@open-northland/ui/parts/effect-icon';
import {
  heldWeaponGood,
  num,
  type SnapshotEntity,
  settlerExperienceOf,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import type { Comp, UnitPanelModelContext } from './context.js';

/** The modifiers the panel shows acting on a person; a new effect adds a kind and its entry below. */
export type ActiveEffectKind = 'tired' | 'drainRelief';

/** Whether an effect hurts the person or helps him. */
export type ActiveEffectTone = 'harm' | 'boon';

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

/** The effects acting on a person at `tick`, read off its own needs record, the harmful ones first:
 *  tiredness, then a running drain relief. */
export function activeEffects(
  ctx: UnitPanelModelContext,
  ent: SnapshotEntity,
  tick: number,
): readonly ActiveEffect[] {
  const needs = storedNeedsOf(ent);
  if (needs === undefined) return [];
  const effects: ActiveEffect[] = [];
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

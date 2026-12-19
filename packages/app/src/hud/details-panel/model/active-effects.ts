import type { ButtonIcon } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { components, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import {
  heldWeaponGood,
  type SnapshotEntity,
  settlerExperienceOf,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import type { Comp, UnitPanelModelContext } from './context.js';
import { MEAD_GOOD_ID } from './group.js';

/** The effects the panel can show acting on a person; a new effect adds a kind and its entry below. */
export type ActiveEffectKind = 'drainRelief' | 'tired';

/** An effect's picture: a good's icon, or a picture of the map buttons' sheet. */
export type ActiveEffectIcon =
  | { readonly kind: 'good'; readonly goodId: string }
  | { readonly kind: 'picture'; readonly name: ButtonIcon };

/** One effect acting on a person now. */
export interface ActiveEffect {
  readonly kind: ActiveEffectKind;
  readonly icon: ActiveEffectIcon;
  /** What the effect does, in one or two sentences. */
  readonly text: string;
  /** Game seconds it still lasts; null for one that holds as long as its cause. */
  readonly secondsLeft: number | null;
}

/** A drain relief shows mead's icon whichever draught started it: a portion of provisions holds a sip of
 *  mead. */
const RELIEF_ICON: ActiveEffectIcon = { kind: 'good', goodId: MEAD_GOOD_ID };
const TIRED_ICON: ActiveEffectIcon = { kind: 'picture', name: 'moon' };
const PERCENT = 100;

/** The effects acting on a person at `tick`, read off its own components: a running drain relief, then
 *  tiredness. */
export function activeEffects(
  ctx: UnitPanelModelContext,
  ent: SnapshotEntity,
  tick: number,
): readonly ActiveEffect[] {
  const needs = storedNeedsOf(ent);
  if (needs === undefined) return [];
  const effects: ActiveEffect[] = [];
  const reliefPct = systems.drainReliefPctAt(needs, tick);
  if (reliefPct > 0) {
    effects.push({
      kind: 'drainRelief',
      icon: RELIEF_ICON,
      text: formatMessage(messages().hud.effects.drainRelief, { pct: reliefPct }),
      secondsLeft: systems.drainReliefTicksLeft(needs, tick) / TICKS_PER_SECOND,
    });
  }
  const tiredness = components.tirednessOfNeeds(needs);
  if (tiredness !== 'rested') effects.push(tiredEffect(ctx, ent.components, tiredness));
  return effects;
}

/** Tiredness: a slower walk and swing, and a bowman's lost accuracy where his tiredness costs him any. */
function tiredEffect(
  ctx: UnitPanelModelContext,
  comps: Comp,
  tiredness: Exclude<components.Tiredness, 'rested'>,
): ActiveEffect {
  const copy = messages().hud.effects;
  const values = {
    state: copy.tiredState[tiredness],
    attack: components.tiredAttackDragPct(tiredness),
    aim: lostAccuracy(ctx, comps, tiredness),
  };
  const does = formatMessage(values.aim > 0 ? copy.tiredAim : copy.tired, values);
  const until = formatMessage(copy.untilRested, {
    pct: (systems.NEED_DRIVE_UNITS * PERCENT) / systems.NEED_RESERVE_UNITS,
  });
  return { kind: 'tired', icon: TIRED_ICON, text: `${does} ${until}`, secondsLeft: null };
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

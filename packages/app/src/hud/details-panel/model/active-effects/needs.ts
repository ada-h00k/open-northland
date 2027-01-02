import { formatMessage, messages } from '@open-northland/i18n';
import {
  components,
  ONE,
  type SettlerNeedsView,
  systems,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import {
  healthOf,
  heldWeaponGood,
  num,
  type SnapshotEntity,
  settlerExperienceOf,
  settlerJobType,
  storedNeedsOf,
} from '@open-northland/world/game/snapshot/index';
import { countdownText } from '../../../countdown.js';
import { type Comp, goodDef, type UnitPanelModelContext } from '../context.js';
import { type ActiveEffect, effect } from './effect.js';
import { isUnharmed, walkSpeedChangePct } from './person.js';

const PERCENT = 100;

/** Starving, tiredness, a spent faith and what a draught holds or eases, off the person's stored needs.
 *  `healthMoves` when something besides hunger changes his Health. */
export function needEffects(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  healthMoves: boolean,
): ActiveEffect[] {
  const needs = storedNeedsOf(ent);
  if (needs === undefined) return [];
  const { tick } = snapshot;
  const effects: ActiveEffect[] = [];
  if (starves(snapshot, ent, needs, tick)) effects.push(starvingEffect(ctx, ent, healthMoves));
  const companyHeldTicks = (needs.companyHeldThrough ?? tick) - tick;
  if (companyHeldTicks > 0 && (needs.drain === 'all' || needs.drain === 'company')) {
    const secondsLeft = companyHeldTicks / TICKS_PER_SECOND;
    effects.push(effect('merry', messages().hud.effects.merry, { secondsLeft }));
  }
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

/** Whether the person's Energy has run out while his needs drain. A priest gives Health to nobody in that
 *  state. */
export function energySpent(needs: SettlerNeedsView, tick: number): boolean {
  return needs.drain !== 'none' && systems.needLevel(needs, 'hunger', tick) >= ONE;
}

/** Whether the sim's hitpoint step starves the person: a grown settler with a trade whose Energy has run
 *  out while its needs drain, and no script or seat rule keeps it unharmed. */
function starves(
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  needs: SettlerNeedsView,
  tick: number,
): boolean {
  return energySpent(needs, tick) && settlerJobType(ent) !== undefined && !isUnharmed(snapshot, ent);
}

/** Starving, with the time his Health lasts, unless something else changes it or a remedy he carries will. */
function starvingEffect(ctx: UnitPanelModelContext, ent: SnapshotEntity, healthMoves: boolean): ActiveEffect {
  const copy = messages().hud.effects.starving;
  const perSecond = systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND;
  const hitpoints = healthOf(ent)?.hitpoints;
  const until =
    hitpoints === undefined || healthMoves || carriesHealing(ctx, ent.components as Comp)
      ? copy.until
      : formatMessage(copy.untilDeath, { time: countdownText(hitpoints / perSecond) });
  return effect(
    'starving',
    { title: copy.title, text: formatMessage(copy.text, { hp: perSecond }) },
    { until },
  );
}

/** Whether his bag holds a draught or a balm he uses as his wounds deepen. */
function carriesHealing(ctx: UnitPanelModelContext, comps: Comp): boolean {
  const bag = (comps.Equipment as { misc?: unknown } | undefined)?.misc;
  if (!Array.isArray(bag)) return false;
  return bag.some((held: { goodType?: unknown } | null) => {
    const good = num(held?.goodType);
    const equip = good === undefined ? undefined : goodDef(ctx, good)?.equip;
    return equip?.mend !== undefined;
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

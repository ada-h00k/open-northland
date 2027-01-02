import { hexDistanceBetween } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { components, entitiesWith, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import {
  mendingOf,
  num,
  ownerPlayerOf,
  type SnapshotEntity,
  seatsAtPeace,
} from '@open-northland/world/game/snapshot/index';
import { countdownText } from '../../../countdown.js';
import type { Comp } from '../context.js';
import { type ActiveEffect, effect } from './effect.js';
import { isUnharmed, nodeOf } from './person.js';

const PERCENT = 100;
/** How far from its centre a ground fire burns, in map points: the one it lies on and the six around. */
const GROUND_FIRE_REACH = 1;

/** What is at work in the person's body, whoever looks: what holds or slows it, wounds it or heals it. */
export function bodyEffects(snapshot: WorldSnapshot, ent: SnapshotEntity): readonly ActiveEffect[] {
  const { tick } = snapshot;
  const comps = ent.components as Comp;
  const effects: ActiveEffect[] = [];
  const held = heldEffect(comps, tick);
  if (held !== null) effects.push(held);
  const chilled = held?.kind === 'frozen' ? null : chilledEffect(comps, tick);
  if (chilled !== null) effects.push(chilled);
  const sand = sandEffect(comps);
  if (sand !== null) effects.push(sand);
  effects.push(...woundEffects(snapshot, ent), ...draughtEffects(ent, tick));
  const care = careEffect(comps, tick);
  if (care !== null) effects.push(care);
  return effects;
}

/** A body that cannot act: frozen solid until the ice lets go, or stunned by a critical hit or shocked by
 *  lightning until that has run. */
function heldEffect(comps: Comp, tick: number): ActiveEffect | null {
  const copy = messages().hud.effects;
  const atomic = comps.CurrentAtomic as { effect?: { kind?: unknown }; duration?: unknown } | undefined;
  switch (atomic?.effect?.kind) {
    case 'frozen': {
      const until = num((comps.Frost as { tick?: unknown } | undefined)?.tick) ?? tick;
      return effect('frozen', copy.frozen, { secondsLeft: Math.max(0, until - tick) / TICKS_PER_SECOND });
    }
    case 'shocked':
    case 'stunned': {
      const clock = comps.AtomicClock as components.AtomicClockState | undefined;
      const elapsed = clock === undefined ? 0 : components.atomicElapsed(clock, tick);
      const left = Math.max(0, (num(atomic?.duration) ?? 0) - elapsed);
      const { kind } = atomic.effect;
      return effect(kind, copy[kind], { secondsLeft: left / TICKS_PER_SECOND });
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

/** A sandstorm around a fighter: it slows him while he stands in it. */
function sandEffect(comps: Comp): ActiveEffect | null {
  const blown = comps.SandBlown as
    | { walkPacePct?: unknown; attackPacePct?: unknown; shotLossPct?: unknown }
    | undefined;
  const walk = num(blown?.walkPacePct);
  const attack = num(blown?.attackPacePct);
  const shots = num(blown?.shotLossPct);
  if (walk === undefined || attack === undefined || shots === undefined) return null;
  const copy = messages().hud.effects.sandBlown;
  return effect(
    'sandBlown',
    {
      title: copy.title,
      text: formatMessage(copy.text, { walk: PERCENT - walk, attack: PERCENT - attack, shots }),
    },
    { until: copy.until },
  );
}

/** What poison, a fire on the body or one under it does: Health lost every second. */
function woundEffects(snapshot: WorldSnapshot, ent: SnapshotEntity): ActiveEffect[] {
  const { tick } = snapshot;
  const copy = messages().hud.effects;
  const comps = ent.components as Comp;
  const effects: ActiveEffect[] = [];
  if (isUnharmed(snapshot, ent)) return effects;
  const poison = comps.Poison as { pending?: unknown; perSecond?: unknown; healingPct?: unknown } | undefined;
  const pending = num(poison?.pending);
  const perSecond = num(poison?.perSecond);
  if (pending !== undefined && perSecond !== undefined && perSecond > 0) {
    effects.push(
      effect(
        'poisoned',
        {
          title: copy.poisoned.title,
          text: formatMessage(copy.poisoned.text, {
            hp: perSecond,
            pct: PERCENT - (num(poison?.healingPct) ?? PERCENT),
          }),
        },
        { secondsLeft: Math.ceil(pending / perSecond) },
      ),
    );
  }
  const fire = comps.Ablaze as { size?: unknown; pending?: unknown; perSecond?: unknown } | undefined;
  const toBurn = num(fire?.pending);
  const burnt = num(fire?.perSecond);
  if (toBurn !== undefined && burnt !== undefined && burnt > 0) {
    const text = formatMessage(copy.ablaze.text, { hp: burnt });
    const title = fire?.size === 'big' ? copy.ablaze.titleBig : copy.ablaze.title;
    effects.push(effect('ablaze', { title, text }, { secondsLeft: Math.ceil(toBurn / burnt) }));
  }
  const outTick = groundFireOutTick(snapshot, ent);
  if (outTick > tick) {
    const time = countdownText((outTick - tick) / TICKS_PER_SECOND);
    effects.push(effect('burning', copy.burning, { until: formatMessage(copy.burning.until, { time }) }));
  }
  return effects;
}

/** The tick the last ground fire burning the person goes out, 0 outside every fire. It spares whoever is
 *  indoors, a child, and a seat at peace with the one that lit it. */
function groundFireOutTick(snapshot: WorldSnapshot, ent: SnapshotEntity): number {
  if ('Resting' in ent.components || 'Age' in ent.components) return 0;
  const at = nodeOf(snapshot, ent);
  if (at === undefined) return 0;
  const owner = ownerPlayerOf(ent);
  let last = 0;
  for (const { components: comps } of entitiesWith(snapshot, 'GroundFire')) {
    const fire = comps.GroundFire as
      | { hx?: unknown; hy?: unknown; outTick?: unknown; player?: unknown }
      | undefined;
    const hx = num(fire?.hx);
    const hy = num(fire?.hy);
    if (hx === undefined || hy === undefined) continue;
    const lit = num(fire?.player);
    if (lit !== undefined && owner !== undefined && seatsAtPeace(snapshot, lit, owner)) continue;
    if (hexDistanceBetween(hx, hy, at.hx, at.hy) <= GROUND_FIRE_REACH) {
      last = Math.max(last, num(fire?.outTick) ?? 0);
    }
  }
  return last;
}

/** The Divine Care that still saves a soldier from one deadly blow. */
function careEffect(comps: Comp, tick: number): ActiveEffect | null {
  const care = comps.DivineCare as { until?: unknown; leftPct?: unknown } | undefined;
  const until = num(care?.until) ?? tick;
  if (until <= tick) return null;
  const copy = messages().hud.effects.cared;
  return effect(
    'cared',
    { title: copy.title, text: formatMessage(copy.text, { pct: num(care?.leftPct) ?? 0 }) },
    { secondsLeft: (until - tick) / TICKS_PER_SECOND },
  );
}

/** What a draught or a balm does in the body: a rage and the weakness after it, agility and its
 *  haste, healing. */
function draughtEffects(ent: SnapshotEntity, tick: number): ActiveEffect[] {
  const copy = messages().hud.effects;
  const comps = ent.components as Comp;
  const effects: ActiveEffect[] = [];
  const rage = comps.Rage as
    | Partial<Record<'phase' | 'until' | 'attackPacePct' | 'walkPacePct' | 'damageTakenPct', unknown>>
    | undefined;
  const rageUntil = num(rage?.until) ?? tick;
  if (rageUntil > tick) {
    const raging = rage?.phase === 'raging';
    const kind = raging ? 'raging' : 'weakened';
    const attack = Math.abs((num(rage?.attackPacePct) ?? PERCENT) - PERCENT);
    const walk = Math.abs((num(rage?.walkPacePct) ?? PERCENT) - PERCENT);
    const taken = PERCENT - (num(rage?.damageTakenPct) ?? PERCENT);
    const { title, text } = copy[kind];
    effects.push(
      effect(
        kind,
        { title, text: formatMessage(text, { attack, walk, taken }) },
        { secondsLeft: (rageUntil - tick) / TICKS_PER_SECOND },
      ),
    );
  }
  const agility = comps.Agility as
    | Partial<Record<'until' | 'dodgeChancePct' | 'hasteUntil' | 'walkPacePct', unknown>>
    | undefined;
  const agileUntil = num(agility?.until) ?? tick;
  if (agileUntil > tick) {
    const { title, text } = copy.agile;
    effects.push(
      effect(
        'agile',
        { title, text: formatMessage(text, { pct: num(agility?.dodgeChancePct) ?? 0 }) },
        { secondsLeft: (agileUntil - tick) / TICKS_PER_SECOND },
      ),
    );
  }
  const hasteUntil = num(agility?.hasteUntil) ?? tick;
  if (hasteUntil > tick) {
    const { title, text } = copy.hastened;
    effects.push(
      effect(
        'hastened',
        { title, text: formatMessage(text, { pct: (num(agility?.walkPacePct) ?? PERCENT) - PERCENT }) },
        { secondsLeft: (hasteUntil - tick) / TICKS_PER_SECOND },
      ),
    );
  }
  for (const { kind, perSecond, until } of mendingOf(ent)) {
    const shown = kind === 'potion' ? 'potionMending' : 'mending';
    const { title, text } = copy[shown];
    const secondsLeft = Math.max(0, until - tick) / TICKS_PER_SECOND;
    effects.push(effect(shown, { title, text: formatMessage(text, { hp: perSecond }) }, { secondsLeft }));
  }
  return effects;
}

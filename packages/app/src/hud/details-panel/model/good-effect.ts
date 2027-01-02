import type {
  EquipAgility,
  EquipClass,
  EquipFire,
  EquipRage,
  EquipShock,
  WeaponType,
} from '@open-northland/data';
import { currentLocale, formatMessage, formatNumber, type Locale, messages } from '@open-northland/i18n';
import { components, systems, TICKS_PER_MINUTE, TICKS_PER_SECOND } from '@open-northland/sim';

const WHOLE_PCT = 100;
const SINGLE_USE = 1;
/** Between the clauses of one line. */
const CLAUSE_SEPARATOR = ' · ';
/** Decimals a relief's minutes show at most. */
const MINUTE_DIGITS = 1;
/** Decimals a part of a piece or a pace shows at most. */
const PIECE_DIGITS = 1;
const SECONDS_PER_MINUTE = 60;

interface EffectLines {
  readonly locale: Locale;
  readonly counted: string;
  readonly uncounted: string;
}

/** Content goods are stable for a session, so a line is built once per good and locale. */
const shown = new WeakMap<EquipClass, EffectLines>();

/** What a carried draught, ration or amulet does, in one short line ("Heals 50% health over 4 s · 3 sips"); empty
 *  for any other good. `counted` false leaves out the rated sips or portions, for a line that says the
 *  uses left. The full numbers belong to a knowledge page, not a tooltip. */
export function goodEffectText(equip: EquipClass | undefined, counted = true): string {
  if (equip?.category !== 'misc') return '';
  const locale = currentLocale();
  let lines = shown.get(equip);
  if (lines?.locale !== locale) {
    lines = { locale, counted: effectLine(equip, true), uncounted: effectLine(equip, false) };
    shown.set(equip, lines);
  }
  return counted ? lines.counted : lines.uncounted;
}

/** The weapons that do more than their blow, by the good each is, per weapon table. */
const effectWeapons = new WeakMap<readonly WeaponType[], ReadonlyMap<number, WeaponType>>();

/** What the weapon good `goodType` does beyond its blow, in one short line; empty for any other good. */
export function weaponEffectText(weapons: readonly WeaponType[] | undefined, goodType: number): string {
  if (weapons === undefined) return '';
  let byGood = effectWeapons.get(weapons);
  if (byGood === undefined) {
    byGood = new Map(
      weapons.flatMap((weapon) =>
        weapon.goodType === undefined || weaponEffectClauses(weapon).length === 0
          ? []
          : [[weapon.goodType, weapon] as const],
      ),
    );
    effectWeapons.set(weapons, byGood);
  }
  const weapon = byGood.get(goodType);
  return weapon === undefined ? '' : weaponEffectClauses(weapon).join(CLAUSE_SEPARATOR);
}

/** What a weapon does beyond its blow, one clause each: how much surer it aims than a bow. */
export function weaponEffectClauses(weapon: {
  readonly aimBonusPct?: number | null | undefined;
}): readonly string[] {
  const { aimBonusPct } = weapon;
  return aimBonusPct == null ? [] : [formatMessage(messages().hud.goodEffect.aim, { points: aimBonusPct })];
}

/** The rated uses the HUD counts for a good; an experience raise's are raw experience points, which its
 *  condition shows instead. */
export function countedUsesOf(equip: EquipClass | undefined): number | undefined {
  return equip?.experienceGainPct === undefined ? equip?.uses : undefined;
}

/** Whether a carried good is eaten on a stop, so its uses are portions rather than sips. */
export function eatenInPortions(equip: EquipClass): boolean {
  return equip.stopsToDrink === true && equip.restorePct?.hunger !== undefined;
}

/** What a rage draught does, one clause each: the rage, the spent spell after it and who drinks it. */
export function rageEffectClauses(rage: EquipRage): readonly string[] {
  const copy = messages().hud.goodEffect;
  return [
    formatMessage(copy.rage, {
      seconds: rage.seconds,
      attack: rage.attackPacePct - WHOLE_PCT,
      walk: rage.walkPacePct - WHOLE_PCT,
      taken: WHOLE_PCT - rage.damageTakenPct,
    }),
    ...(rage.spentSeconds > 0 ? [formatMessage(copy.rageSpent, { seconds: rage.spentSeconds })] : []),
    copy.rageMelee,
  ];
}

/** What an agility draught does, one clause each: the dodged arrows, the haste and who never drinks it. */
export function agilityEffectClauses(agility: EquipAgility): readonly string[] {
  const copy = messages().hud.goodEffect;
  return [
    formatMessage(copy.agility, { seconds: agility.seconds, chance: agility.dodgeChancePct }),
    formatMessage(copy.agilityHaste, {
      seconds: agility.hasteSeconds,
      walk: agility.walkPacePct - WHOLE_PCT,
    }),
    copy.agilityRanged,
  ];
}

/** What the arrows a burning-shots good sets alight add to their damage, by what they hit. */
export function burningShotsClause(): string {
  return formatMessage(messages().hud.goodEffect.burning, {
    body: components.BURNING_ARROW_VS_BODY_PCT - WHOLE_PCT,
    structure: components.BURNING_ARROW_VS_STRUCTURE_PCT - WHOLE_PCT,
  });
}

/** What the frost of a bearer's blows does to the one they hit: the slowest pace, then the freeze. */
export function frostClause(): string {
  return formatMessage(messages().hud.goodEffect.frost, {
    slow: components.FROST_DRAG_PCT,
    seconds: components.FROZEN_TICKS / TICKS_PER_SECOND,
  });
}

/** What the fire of a bearer's blows takes at once and by burning, from a man in metal armor, then from
 *  everyone else. */
export function fireClauses(fire: EquipFire): string[] {
  const copy = messages().hud.goodEffect;
  const { hit, small, big } = systems.fireVs(fire, systems.ARMOR_MATERIAL.PLATE);
  const burning = { small, smallSeconds: fire.small.seconds, big, bigSeconds: fire.big.seconds };
  return [
    formatMessage(copy.fire, { hit }),
    formatMessage(copy.fireIgnites, burning),
    formatMessage(copy.fireUnmailed, { ...systems.fireVs(fire, systems.ARMOR_MATERIAL.NONE) }),
  ];
}

/** What the electricity of a bearer's blows adds, then what its lightning does. */
export function shockClauses(shock: EquipShock): readonly string[] {
  const copy = messages().hud.goodEffect;
  const { damagePct, metalFactor, bolt } = shock;
  return [
    formatMessage(copy.shock, { pct: damagePct, metal: damagePct * metalFactor }),
    formatMessage(copy.lightning, {
      chance: bolt.chancePctPerTenth,
      pct: bolt.damagePct,
      metal: bolt.damagePct * metalFactor,
      seconds: bolt.holdSeconds,
    }),
  ];
}

function effectLine(equip: EquipClass, counted: boolean): string {
  const copy = messages().hud.goodEffect;
  const parts: string[] = [];
  const restore = equip.restorePct;
  if (restore?.hunger !== undefined) parts.push(formatMessage(copy.hunger, { pct: restore.hunger }));
  if (restore?.fatigue !== undefined) parts.push(formatMessage(copy.fatigue, { pct: restore.fatigue }));
  const relief = equip.needDrainRelief;
  if (relief !== undefined) {
    const minutes = formatNumber(relief.ticks / TICKS_PER_MINUTE, MINUTE_DIGITS);
    parts.push(formatMessage(copy.drainRelief, { pct: relief.pct, minutes }));
  }
  const meal = equip.mealBonusPct;
  if (meal !== undefined)
    parts.push(formatMessage(copy.mealBonus, { hunger: meal.hunger, fatigue: meal.fatigue }));
  if (equip.holdsBodyNeeds === true) parts.push(copy.holdsNeeds);
  if (equip.hidesAfterSeconds !== undefined) {
    parts.push(formatMessage(copy.hides, { seconds: equip.hidesAfterSeconds }));
  }
  if (equip.ambush !== undefined) {
    const { damagePct, rushPacePct, meleeSeconds } = equip.ambush;
    parts.push(formatMessage(copy.ambush, { factor: formatNumber(damagePct / WHOLE_PCT, PIECE_DIGITS) }));
    if (rushPacePct > WHOLE_PCT)
      parts.push(formatMessage(copy.ambushRush, { walk: rushPacePct - WHOLE_PCT, seconds: meleeSeconds }));
  }
  if (equip.damageDealtPct !== undefined) {
    parts.push(formatMessage(copy.damageDealt, { pct: equip.damageDealtPct - WHOLE_PCT }));
  }
  if (equip.criticalHit !== undefined) {
    parts.push(
      formatMessage(copy.criticalHit, {
        chance: equip.criticalHit.chancePct,
        times: equip.criticalHit.damagePct / WHOLE_PCT,
        seconds: systems.CRITICAL_STUN_TICKS / TICKS_PER_SECOND,
      }),
    );
  }
  if (equip.damageTakenPct !== undefined) {
    parts.push(formatMessage(copy.damageTaken, { pct: WHOLE_PCT - equip.damageTakenPct }));
  }
  if (equip.walkStepTicksSaved !== undefined) parts.push(copy.walk);
  if (equip.frostOnHitPct !== undefined) parts.push(frostClause());
  if (equip.fireOnHit !== undefined) parts.push(...fireClauses(equip.fireOnHit));
  if (equip.shockOnHit !== undefined) parts.push(...shockClauses(equip.shockOnHit));
  if (equip.burningShots === true) parts.push(burningShotsClause());
  if (equip.rage !== undefined) parts.push(...rageEffectClauses(equip.rage));
  if (equip.agility !== undefined) parts.push(...agilityEffectClauses(equip.agility));
  if (equip.thrown !== undefined) parts.push(copy.thrown);
  if (equip.thrown?.stunSeconds !== undefined) {
    parts.push(formatMessage(copy.stun, { seconds: equip.thrown.stunSeconds }));
  }
  const poison = equip.poisonOnHit;
  if (poison !== undefined) {
    parts.push(formatMessage(copy.poison, { pct: poison.damagePct, seconds: poison.seconds }));
    parts.push(formatMessage(copy.poisonHealing, { pct: WHOLE_PCT - poison.healingPct }));
  }
  if (equip.companyHoldSeconds !== undefined) {
    const minutes = formatNumber(equip.companyHoldSeconds / SECONDS_PER_MINUTE, MINUTE_DIGITS);
    parts.push(formatMessage(copy.companyHold, { minutes }));
  }
  const mend = equip.mend;
  if (mend !== undefined) {
    parts.push(
      mend.kind === 'potion'
        ? formatMessage(copy.mend, { pct: mend.healthMaxPct, seconds: mend.seconds })
        : formatMessage(copy.mendSteady, { hp: mend.hitpointsPerSecond, seconds: mend.seconds }),
    );
  }
  if (equip.experienceGainPct !== undefined) {
    parts.push(formatMessage(copy.experienceGain, { times: equip.experienceGainPct / WHOLE_PCT }));
  }
  if (equip.fullExperienceBonusPct !== undefined) {
    const share = equip.fullExperienceBonusPct / WHOLE_PCT;
    parts.push(
      formatMessage(copy.fullExperienceBonus, {
        factor: formatNumber(1 + share, PIECE_DIGITS),
        amount: formatNumber(share, PIECE_DIGITS),
      }),
    );
  }
  if (parts.length === 0) return '';
  const uses = countedUsesOf(equip);
  if (!equip.wears) parts.push(copy.lasting);
  else if (counted && uses !== undefined) {
    // A burning-shots good wears one use per shot, a seasoning one per pinch; a good eaten on a stop comes
    // in portions, and a single one needs no count.
    const usesCopy = equip.mend?.kind === 'balm' ? copy.applications : copy.uses;
    if (equip.thrown !== undefined) parts.push(formatMessage(copy.throws, { count: uses }));
    else if (meal !== undefined) parts.push(formatMessage(copy.pinches, { count: uses }));
    else if (poison !== undefined) parts.push(formatMessage(copy.doses, { count: uses }));
    else if (equip.burningShots === true) parts.push(formatMessage(copy.shots, { count: uses }));
    else if (!eatenInPortions(equip)) parts.push(formatMessage(usesCopy, { count: uses }));
    else if (uses > SINGLE_USE) parts.push(formatMessage(copy.portions, { count: uses }));
  }
  const effect = parts.join(CLAUSE_SEPARATOR);
  return equip.soldierOnly === true ? formatMessage(copy.soldierOnly, { effect }) : effect;
}

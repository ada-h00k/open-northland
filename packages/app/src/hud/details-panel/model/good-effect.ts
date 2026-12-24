import type { EquipArrowWard, EquipClass, EquipRage, WeaponType } from '@open-northland/data';
import { currentLocale, formatMessage, formatNumber, type Locale, messages } from '@open-northland/i18n';
import { TICKS_PER_MINUTE } from '@open-northland/sim';

const WHOLE_PCT = 100;
const SINGLE_USE = 1;
/** Between the clauses of one line. */
const CLAUSE_SEPARATOR = ' · ';
/** Decimals a relief's minutes show at most. */
const MINUTE_DIGITS = 1;
const SECONDS_PER_MINUTE = 60;

interface EffectLines {
  readonly locale: Locale;
  readonly counted: string;
  readonly uncounted: string;
}

/** Content goods are stable for a session, so a line is built once per good and locale. */
const shown = new WeakMap<EquipClass, EffectLines>();

/** What a carried draught, ration or amulet does, in one short line ("Heals 30% health · 2 sips"); empty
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

/** What a weapon does beyond its blow, one clause each: how its shot slows whom it hits, and how much
 *  surer it aims than a bow. */
export function weaponEffectClauses(weapon: {
  readonly slowOnHit?: WeaponType['slowOnHit'] | null;
  readonly aimBonusPct?: number | null | undefined;
}): readonly string[] {
  const copy = messages().hud.goodEffect;
  const { slowOnHit, aimBonusPct } = weapon;
  return [
    ...(slowOnHit == null
      ? []
      : [
          formatMessage(copy.slow, {
            pct: WHOLE_PCT - slowOnHit.walkPacePct,
            seconds: slowOnHit.seconds,
          }),
        ]),
    ...(aimBonusPct == null ? [] : [formatMessage(copy.aim, { points: aimBonusPct })]),
  ];
}

/** The rated uses the HUD counts for a good; an experience raise's are raw experience points, which its
 *  condition shows instead. */
export function countedUsesOf(equip: EquipClass | undefined): number | undefined {
  return equip?.workExperiencePct === undefined ? equip?.uses : undefined;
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

/** What a ward draught does, in one clause. */
export function arrowWardEffectClause(ward: EquipArrowWard): string {
  return formatMessage(messages().hud.goodEffect.arrowWard, {
    seconds: ward.seconds,
    chance: ward.chancePct,
  });
}

function effectLine(equip: EquipClass, counted: boolean): string {
  const copy = messages().hud.goodEffect;
  const parts: string[] = [];
  const restore = equip.restorePct;
  if (restore?.healthMax !== undefined) parts.push(formatMessage(copy.heal, { pct: restore.healthMax }));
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
  if (equip.damageDealtPct !== undefined) {
    parts.push(formatMessage(copy.damageDealt, { pct: equip.damageDealtPct - WHOLE_PCT }));
  }
  if (equip.criticalHit !== undefined) {
    parts.push(
      formatMessage(copy.criticalHit, {
        chance: equip.criticalHit.chancePct,
        times: equip.criticalHit.damagePct / WHOLE_PCT,
      }),
    );
  }
  if (equip.damageTakenPct !== undefined) {
    parts.push(formatMessage(copy.damageTaken, { pct: WHOLE_PCT - equip.damageTakenPct }));
  }
  if (equip.walkStepTicksSaved !== undefined) parts.push(copy.walk);
  if (equip.frostOnHitPct !== undefined) parts.push(copy.frost);
  if (equip.burningShots === true) parts.push(copy.burning);
  if (equip.rage !== undefined) parts.push(...rageEffectClauses(equip.rage));
  if (equip.arrowWard !== undefined) parts.push(arrowWardEffectClause(equip.arrowWard));
  if (equip.thrown !== undefined) parts.push(copy.thrown);
  if (equip.thrown?.stunSeconds !== undefined) {
    parts.push(formatMessage(copy.stun, { seconds: equip.thrown.stunSeconds }));
  }
  if (equip.thrown?.rootSeconds !== undefined) {
    parts.push(formatMessage(copy.root, { seconds: equip.thrown.rootSeconds }));
  }
  const poison = equip.poisonOnHit;
  if (poison !== undefined) {
    parts.push(formatMessage(copy.poison, { pct: poison.damagePct, seconds: poison.seconds }));
  }
  if (equip.companyHoldSeconds !== undefined) {
    const minutes = formatNumber(equip.companyHoldSeconds / SECONDS_PER_MINUTE, MINUTE_DIGITS);
    parts.push(formatMessage(copy.companyHold, { minutes }));
  }
  const mend = equip.mend;
  if (mend !== undefined) {
    parts.push(formatMessage(copy.mend, { pct: mend.healthMaxPct, seconds: mend.seconds }));
  }
  if (equip.workExperiencePct !== undefined) {
    parts.push(formatMessage(copy.workExperience, { times: equip.workExperiencePct / WHOLE_PCT }));
  }
  if (parts.length === 0) return '';
  const uses = countedUsesOf(equip);
  if (!equip.wears) parts.push(copy.lasting);
  else if (counted && uses !== undefined) {
    // A burning-shots good wears one use per shot, a seasoning one per pinch; a good eaten on a stop comes
    // in portions, and a single one needs no count.
    const usesCopy = equip.mend !== undefined ? copy.applications : copy.uses;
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

import type { EquipClass, EquipFire, WeaponType } from '@open-northland/data';
import {
  countText,
  currentLocale,
  formatMessage,
  formatNumber,
  type Locale,
  messages,
} from '@open-northland/i18n';
import { components, systems, TICKS_PER_MINUTE, TICKS_PER_SECOND } from '@open-northland/sim';

const WHOLE_PCT = 100;
/** Between the clauses of one line. */
const CLAUSE_SEPARATOR = ' · ';
/** Decimals a relief's minutes show at most. */
const MINUTE_DIGITS = 1;
/** Decimals a factor or a part of a piece shows at most. */
const FACTOR_DIGITS = 2;
/** Decimals the time saved on a step always shows. */
const STEP_DIGITS = 2;
const SECONDS_PER_MINUTE = 60;

interface EffectLines {
  readonly locale: Locale;
  readonly counted: string;
  readonly uncounted: string;
}

/** Content goods are stable for a session, so a line is built once per good and locale. */
const shown = new WeakMap<EquipClass, EffectLines>();

/** What a carried draught, ration or amulet does, in one short line ("Heals 50% health over 4 s · 3 sips");
 *  empty for any other good. `counted` false leaves out the uses, for a line that says what is left. */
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

/** An {@link EquipClass} field that does something for the bearer or says who carries the good. */
type EffectField = Exclude<keyof EquipClass, 'category' | 'wears' | 'uses'>;

const factorNumber = (factor: number): string => formatNumber(factor, FACTOR_DIGITS);
const copyOf = () => messages().hud.goodEffect;

/** The time a good or a pair of boots takes off each step. */
export const stepSavedClause = (seconds: number): string =>
  formatMessage(copyOf().walk, { seconds: formatNumber(seconds, STEP_DIGITS, STEP_DIGITS) });

/** What a building and a vehicle lose to each size of fire. */
const fireStructuresClause = ({ house, vehicle }: EquipFire): string =>
  formatMessage(copyOf().fireStructures, {
    houseSmall: house.small.burn,
    houseBig: house.big.burn,
    houseSeconds: house.small.seconds,
    vehicleSmall: vehicle.small.burn,
    vehicleBig: vehicle.big.burn,
    vehicleSeconds: vehicle.small.seconds,
  });

/** What each field of a good says to the player, one clause a fact, in the order they are shown. The item
 *  tooltip and the Knowledge card both read it. */
const EFFECT_CLAUSES: {
  readonly [Field in EffectField]: (value: NonNullable<EquipClass[Field]>) => readonly string[];
} = {
  workFactorPct: (pct) => [formatMessage(copyOf().work, { factor: factorNumber(pct / WHOLE_PCT) })],
  productionBonusPct: (pct) => [
    formatMessage(copyOf().production, { amount: factorNumber(pct / WHOLE_PCT) }),
  ],
  restorePct: ({ hunger, fatigue }) => [
    ...(hunger === undefined ? [] : [formatMessage(copyOf().hunger, { pct: hunger })]),
    ...(fatigue === undefined ? [] : [formatMessage(copyOf().fatigue, { pct: fatigue })]),
  ],
  mealBonusPct: ({ hunger, fatigue }) => [formatMessage(copyOf().mealBonus, { hunger, fatigue })],
  needDrainRelief: ({ pct, ticks }) => [
    formatMessage(copyOf().drainRelief, {
      pct,
      minutes: formatNumber(ticks / TICKS_PER_MINUTE, MINUTE_DIGITS),
    }),
  ],
  companyHoldSeconds: (seconds) => [
    formatMessage(copyOf().companyHold, {
      minutes: formatNumber(seconds / SECONDS_PER_MINUTE, MINUTE_DIGITS),
    }),
  ],
  holdsBodyNeeds: (holds) => (holds ? [copyOf().holdsNeeds] : []),
  mend: (mend) => [
    mend.kind === 'potion'
      ? formatMessage(copyOf().mend, { pct: mend.healthMaxPct, seconds: mend.seconds })
      : formatMessage(copyOf().mendSteady, { hp: mend.hitpointsPerSecond, seconds: mend.seconds }),
  ],
  experienceGainPct: (pct) => [
    formatMessage(copyOf().experienceGain, { times: factorNumber(pct / WHOLE_PCT) }),
  ],
  fullExperienceBonusPct: (pct) => [
    formatMessage(copyOf().fullExperienceBonus, {
      factor: factorNumber(1 + pct / WHOLE_PCT),
      amount: factorNumber(pct / WHOLE_PCT),
    }),
  ],
  hidesAfterSeconds: (seconds) => [formatMessage(copyOf().hides, { seconds })],
  ambush: ({ damagePct, rushPacePct, meleeSeconds }) => [
    formatMessage(copyOf().ambush, { factor: factorNumber(damagePct / WHOLE_PCT) }),
    ...(rushPacePct > WHOLE_PCT
      ? [formatMessage(copyOf().ambushRush, { walk: rushPacePct - WHOLE_PCT, seconds: meleeSeconds })]
      : []),
  ],
  damageDealtPct: (pct) => [formatMessage(copyOf().damageDealt, { pct: pct - WHOLE_PCT })],
  criticalHit: ({ chancePct, damagePct }) => [
    formatMessage(copyOf().criticalHit, {
      chance: chancePct,
      times: factorNumber(damagePct / WHOLE_PCT),
      seconds: systems.CRITICAL_STUN_TICKS / TICKS_PER_SECOND,
    }),
  ],
  damageTakenPct: (pct) => [formatMessage(copyOf().damageTaken, { pct: WHOLE_PCT - pct })],
  walkStepTicksSaved: (ticks) => [stepSavedClause(ticks / TICKS_PER_SECOND)],
  walkStepPenaltyPct: (pct) => [formatMessage(copyOf().walkPenalty, { pct: WHOLE_PCT - pct })],
  frostOnHitPct: () => [
    formatMessage(copyOf().frost, {
      slow: components.FROST_DRAG_PCT,
      seconds: components.FROZEN_TICKS / TICKS_PER_SECOND,
    }),
  ],
  // The amounts against a man in metal armour, then those against everyone else.
  fireOnHit: (fire) => {
    const { hit, small, big } = systems.fireVs(fire, systems.ARMOR_MATERIAL.PLATE);
    const burning = { small, smallSeconds: fire.small.seconds, big, bigSeconds: fire.big.seconds };
    return [
      formatMessage(copyOf().fire, { hit }),
      copyOf().fireIgnites,
      formatMessage(copyOf().fireBurns, burning),
      formatMessage(copyOf().fireUnmailed, { ...systems.fireVs(fire, systems.ARMOR_MATERIAL.NONE) }),
      fireStructuresClause(fire),
    ];
  },
  shockOnHit: ({ damagePct, metalFactor, bolt }) => [
    formatMessage(copyOf().shock, { pct: damagePct, metal: damagePct * metalFactor }),
    formatMessage(copyOf().lightning, { chance: bolt.chancePctPerTenth }),
    formatMessage(copyOf().bolt, { pct: bolt.damagePct, metal: bolt.damagePct * metalFactor }),
    formatMessage(copyOf().boltHold, { seconds: bolt.holdSeconds }),
  ],
  burningShots: () => [
    formatMessage(copyOf().burning, {
      body: components.BURNING_ARROW_VS_BODY_PCT - WHOLE_PCT,
      structure: components.BURNING_ARROW_VS_STRUCTURE_PCT - WHOLE_PCT,
    }),
  ],
  // As with the fire amulet's: a man in metal armour first.
  shotFire: ({ fire }) => {
    const mailed = systems.fireVs(fire, systems.ARMOR_MATERIAL.PLATE);
    const unmailed = systems.fireVs(fire, systems.ARMOR_MATERIAL.NONE);
    return [
      formatMessage(copyOf().shotFire, {
        small: mailed.small,
        big: mailed.big,
        seconds: fire.small.seconds,
        unmailedSmall: unmailed.small,
        unmailedBig: unmailed.big,
      }),
      fireStructuresClause(fire),
    ];
  },
  thrown: ({ stunSeconds }) => [
    copyOf().thrown,
    ...(stunSeconds === undefined ? [] : [formatMessage(copyOf().stun, { seconds: stunSeconds })]),
  ],
  poisonOnHit: ({ damagePct, seconds, healingPct }) => [
    formatMessage(copyOf().poison, { pct: damagePct, seconds }),
    formatMessage(copyOf().poisonHealing, { pct: WHOLE_PCT - healingPct }),
  ],
  rage: (rage) => [
    formatMessage(copyOf().rage, {
      seconds: rage.seconds,
      attack: rage.attackPacePct - WHOLE_PCT,
      walk: rage.walkPacePct - WHOLE_PCT,
      taken: WHOLE_PCT - rage.damageTakenPct,
    }),
    ...(rage.spentSeconds > 0 ? [formatMessage(copyOf().rageSpent, { seconds: rage.spentSeconds })] : []),
    copyOf().rageMelee,
  ],
  agility: (agility) => [
    formatMessage(copyOf().agility, { seconds: agility.seconds, chance: agility.dodgeChancePct }),
    formatMessage(copyOf().agilityHaste, {
      seconds: agility.hasteSeconds,
      walk: agility.walkPacePct - WHOLE_PCT,
    }),
    copyOf().agilityRanged,
  ],
  soldierOnly: (only) => (only ? [copyOf().soldierOnly] : []),
  // How the bearer takes it, and what a bundle packs, which both places list good by good.
  stopsToDrink: () => [],
  bundle: () => [],
};

const EFFECT_FIELDS = Object.keys(EFFECT_CLAUSES) as readonly EffectField[];

function fieldClauses<Field extends EffectField>(equip: EquipClass, field: Field): readonly string[] {
  const value = equip[field];
  return value === undefined || value === null ? [] : EFFECT_CLAUSES[field](value);
}

/** What a good does for its bearer, one clause each. */
export function goodEffectClauses(equip: EquipClass): readonly string[] {
  return EFFECT_FIELDS.flatMap((field) => fieldClauses(equip, field));
}

/** What one use of a carried good is: a sip of a draught, an eaten portion, a throw, a poisoned blow, a
 *  burning shot, a pinch of seasoning or a use of the balm. */
export type UseUnit = 'sips' | 'portions' | 'throws' | 'blows' | 'shots' | 'pinches' | 'balms';

export function useUnitOf(equip: EquipClass): UseUnit {
  if (equip.thrown !== undefined) return 'throws';
  if (equip.poisonOnHit !== undefined) return 'blows';
  if (equip.burningShots === true) return 'shots';
  if (equip.mealBonusPct !== undefined) return 'pinches';
  if (equip.mend?.kind === 'balm') return 'balms';
  return systems.isCarriedMeal(equip) ? 'portions' : 'sips';
}

/** `count` uses of a good in the unit it is counted in: "4 sips", "60 shots". */
export function useCountText(equip: EquipClass, count: number): string {
  const text = messages().knowledge.entry.equip;
  const counted = {
    sips: text.usesSip,
    portions: text.usesPortion,
    throws: text.usesThrow,
    blows: text.usesBlow,
    shots: text.usesShot,
    pinches: text.usesPinch,
    balms: text.usesBalm,
  }[useUnitOf(equip)];
  return countText(counted, count);
}

/** How long a piece lasts, in the unit its use is counted in; null for a good that does not say: a weapon, a
 *  piece of armour, a bundle. */
export function equipDurability(equip: EquipClass): string | null {
  const text = messages().knowledge.entry.equip;
  if (!equip.wears) return equip.category === 'misc' ? copyOf().lasting : null;
  if (equip.uses === undefined) return null;
  if (equip.category === 'boots') return formatMessage(text.usesBoots, { count: formatNumber(equip.uses) });
  if (equip.category === 'tool') return formatMessage(text.usesTool, { count: equip.uses });
  // Its uses are the raw experience it adds; the experience article counts them in works.
  if (equip.experienceGainPct !== undefined) return text.usesExperience;
  return useCountText(equip, equip.uses);
}

function effectLine(equip: EquipClass, counted: boolean): string {
  const clauses = goodEffectClauses(equip);
  if (clauses.length === 0) return '';
  // A meal is one portion, which needs no count.
  const lasts = (counted || !equip.wears) && !systems.isCarriedMeal(equip) ? equipDurability(equip) : null;
  return [...clauses, ...(lasts === null ? [] : [lasts])].join(CLAUSE_SEPARATOR);
}

import type { EquipClass } from '@open-northland/data';
import { MUNITION_JAVELIN, MUNITION_THROWING_AXE } from '../weapons.js';

/** The gathered goods and coin carry their real `goodtypes.ini` typeIds, so a placed wood or stone
 *  resolves against either content base. The rest ride 100 above theirs, with synthetic
 *  goods in a band above. */

export const GOOD_NONE = 0;
export const GOOD_MUD = 2;
export const GOOD_STONE = 3;
export const GOOD_WOOD = 5;
export const GOOD_IRON = 6;
export const GOOD_GOLD = 7;
export const GOOD_COIN = 8;
export const GOOD_MUSHROOM = 14;

/** Synthetic sandbox-only goods have no ir.json counterpart, so they sit above the real and the
 *  extended id ranges and never collide with a real good. */
const SYNTHETIC_GOOD_BASE = 200;
export const GOOD_PLANK = SYNTHETIC_GOOD_BASE;

// The ids below are the raw `goodtypes.ini` id plus 100, the same ids the
// global goods catalog declares, so an equipped good is the same good as the one stored in a warehouse.
export const GOOD_WATER = 101;
export const GOOD_WHEAT = 104;
export const GOOD_FLOUR = 111;
export const GOOD_HERB = 113;
export const GOOD_HOLY_OIL = 115;
export const GOOD_BREAD = 119;
export const GOOD_BRICK = 124;
export const GOOD_TILE = 125;
export const GOOD_CROCKERY = 128;
export const GOOD_FURNITURE = 129;
/** The `food_` slug prefix is what the sim's `isFood` recognizes as edible. */
export const GOOD_FOOD_SIMPLE = 116;
export const GOOD_FOOD_EXTRA = 117;
// Sheep and cattle are the fed-animal tokens the animal farm stocks in-house, not storable wares.
export const GOOD_LEATHER = 109;
export const GOOD_WOOL = 110;
export const GOOD_MEAT = 121;
export const GOOD_SHEEP = 157;
export const GOOD_CATTLE = 158;
export const GOOD_SHOES = 130;
export const GOOD_TOOL_WOODEN = 131;
export const GOOD_TOOL_IRON = 132;
export const GOOD_ARMOR_WOOL = 133;
export const GOOD_ARMOR_LEATHER = 134;
export const GOOD_ARMOR_CHAIN = 135;
export const GOOD_ARMOR_PLATE = 136;
// A settler carrying one of these in its `Equipment.weapon` slot draws that weapon's warrior body.
export const GOOD_BOW_SHORT = 137;
export const GOOD_BOW_LONG = 138;
export const GOOD_SPEAR_WOODEN = 139;
export const GOOD_SPEAR_IRON = 140;
export const GOOD_SWORD_SHORT = 141;
export const GOOD_SWORD_LONG = 142;
export const GOOD_MEAD = 143;
export const GOOD_POTION_FOOD_SMALL = 144;
export const GOOD_POTION_FOOD_BIG = 145;
export const GOOD_POTION_STAMINA_SMALL = 146;
export const GOOD_POTION_STAMINA_BIG = 147;
export const GOOD_POTION_HEAL_SMALL = 148;
export const GOOD_POTION_HEAL_BIG = 149;
export const GOOD_AMULET_FOOD = 150;
export const GOOD_AMULET_STAMINA = 151;
export const GOOD_AMULET_STRENGTH = 152;
export const GOOD_AMULET_DEFENSE = 153;
export const GOOD_AMULET_CRITICAL_HIT = 154;
export const GOOD_AMULET_SPEED = 155;
export const GOOD_AMULET_FROST = 166;
export const GOOD_AMULET_THUNDER = 191;
export const GOOD_PROVISIONS = 167;
export const GOOD_AMULET_WANDERER = 168;
export const GOOD_DESERT_CLOAK = 192;
export const GOOD_POTION_BERSERKER = 169;
export const GOOD_POTION_AGILITY = 170;
export const GOOD_JAVELIN = 171;
export const GOOD_POISON = 172;
export const GOOD_BEER = 174;
export const GOOD_GREEK_FIRE = 175;
export const GOOD_BALM_HEAL = 176;
export const GOOD_PARCHMENT = 177;
export const GOOD_SPICE = 178;
/** What the priests stir up in the Egyptian pyramid; it charges the house and lies on no shelf. */
export const GOOD_WRATH_OF_SET = 182;
export const GOOD_THROWING_AXE = 179;
export const GOOD_CROSSBOW = 183;
/** The carts, small ship and catapult (`goodtypes.ini` 59/60/61/63): yard-built vehicle goods, never
 *  stocked. */
export const GOOD_HANDCART = 159;
export const GOOD_OXCART = 160;
export const GOOD_SHIP_SMALL = 161;
export const GOOD_CATAPULT = 163;
/** The catapult Byzantines build in its place, which the pipeline adds after the shipped goods. */
export const GOOD_CATAPULT_BYZANTINE = 184;
export const GOOD_AMULET_FIRE = 190;

/** The classification only; the good itself, with its name and icon, lives once in the global catalog. */
export type EquipGoodSpec = EquipClass & {
  readonly typeId: number;
  readonly id: string;
};

// The balance magnitudes below are authored, not extracted, except where marked manual-pinned: the
// original fixes its own values and no readable source carries them.

/** A pair of shoes' condition points in the original:
 *  every node walked off spends its roughness, doubled while hauling. */
const SHOE_USES = 10000;
/** Rated uses for a tool: production cycles, gathering strokes, casts and build swings alike. */
const TOOL_USES = 100;
/** Original behavior, as the manual says: "Small potions can be used twice, large ones can be used five
 *  times". */
const SMALL_BOTTLE_USES = 2;
const BIG_BOTTLE_USES = 5;
/** The healing potion, the one potion still brewed: three sips. Our balance. */
const HEALING_POTION_USES = 3;
/** The sim's tick rate, in ticks per minute of game time. */
const TICKS_PER_MINUTE = 60 * 12;
/** Mead's sips. Our balance, departing from the original's two of a small bottle. */
const MEAD_SIPS = 4;
/** What a sip of mead starts: hunger and fatigue falling this many percent slower
 *  for this many minutes. Our balance, departing from the original's half of each bar restored. Measured
 *  headless on farmers never short of it, 4 seeds of 4 game hours: a bottle lasts 32 to 35 minutes and
 *  spares about 12500 Energy and 9200 Stamina of a bar's 10000, and they eat and sleep 35% to 40% less
 *  often than without. */
const MEAD_RELIEF_PCT = 40;
const MEAD_RELIEF_MINUTES = 8;
const MEAD_DRAIN_RELIEF = { pct: MEAD_RELIEF_PCT, ticks: MEAD_RELIEF_MINUTES * TICKS_PER_MINUTE } as const;
/** What a unit of carried food restores: the plain meal eaten away from home, the 4000 of a bar's 10000
 *  units the eat clip pays (`atomicanimations.ini`). */
const CARRIED_FOOD_RESTORE_PCT = 40;
const CARRIED_FOOD_USES = 1;
/** Meals of food one bundle of provisions packs beside its spices and its mead. Our balance. */
const PROVISIONS_MEALS = 2;
/** Pinches of a unit of spices, and the percent of each bar one adds to the meal it seasons on top of the
 *  meal's own. Our balance: a unit gives about a fifth less than a bottle of mead, and a drying house,
 *  needing no water, makes about a quarter more units than a brewery. */
const SPICE_PINCHES = 5;
const SPICE_MEAL_BONUS_PCT = { hunger: 20, fatigue: 15 } as const;
/** One sip's restore in percent of a need bar. The original's value for a food or
 *  stamina potion: a whole bar. */
const NEED_POTION_RESTORE_PCT = 100;
/** What a sip of a healing potion starts. Our balance, departing from the original's 40 percent at once, which
 *  kept a man alive under any blow. Over seconds it is worth most in armor that answers the enemy's weapon and
 *  little under heavy blows or several enemies, and a man killed in the middle of it leaves the rest of his
 *  bottle. The pace decides a battle: measured in even fights of 30 with 20 carriers, a potion stands in for
 *  0.42 of a man, under the defense amulet's 0.52, and a fighter drinks 1.8 sips. */
const HEALING_POTION_MEND = { kind: 'potion', healthMaxPct: 50, seconds: 4, belowPct: 50 } as const;
/** Percent of the recipe outputs a worn tool adds per cycle, summed with the experience bonus rather
 *  than multiplied with it. Our balance, departing from the original's 20 and 70 so the wooden tool
 *  stays worth making beside iron. */
const WOODEN_TOOL_BONUS_PCT = 30;
const IRON_TOOL_BONUS_PCT = 60;
/** A tool's work factor for strokes and build swings, percent of bare hands. The wooden one is the original's.
 *  The iron one is the original's 175 as its truncated strokes played it: twice bare hands on a ten-stroke
 *  unit and on a building. */
const WOODEN_TOOL_WORK_FACTOR_PCT = 125;
const IRON_TOOL_WORK_FACTOR_PCT = 200;

/** The amulets' magnitudes, the original's values except where marked. The food and stamina amulets top
 *  up their need by 4000 of its 10000 units whenever it falls to the drive level, and never wear. */
const AMULET_RESTORE_PCT = 40;
/** Our balance, departing from the original's 150. */
const AMULET_STRENGTH_DAMAGE_PCT = 140;
/** Percent of full frost applied per 100% of target max hit points dealt (frost amulet, approximation). */
const AMULET_FROST_ON_HIT_PCT = 150;
/** The thunder amulet, our item and our balance: the amulet against metal. In even fights of five in chain or
 *  plate it wins 47 to 60 of 100 against the strength amulet, by the weapon, in any other armor 18 to 34. */
const AMULET_SHOCK_ON_HIT = {
  damagePct: 19,
  metalFactor: 2,
  bolt: { chancePctPerTenth: 4, damagePct: 30, holdSeconds: 1 },
} as const;
/**
 * The fire amulet, our item and our balance. Its set amounts tell most with the many light hits of a bow, and
 * its big fire with a heavy blow; it ignites from the same base chance as a critical hit stuns. Measured in
 * fights of eight a side with five weapons against the strength amulet: in no armor, a tunic and leather it
 * wins about 65% with bows and 20% with hand weapons, in chain and plate about 40% and nearly none. The frost amulet stands the other way round: strong with hand weapons, nearly
 * nothing with bows.
 */
const AMULET_FIRE_ON_HIT = {
  damage: 15,
  ignitePct: 30,
  small: { burn: 150, seconds: 4 },
  big: { burn: 1500, seconds: 4 },
  unmailedPct: 200,
} as const;
/**
 * The poison vial, our item and our balance: a blow's poison adds a little damage late, and halves what the
 * victim's potions and balms give while it works. A survivor of an even field battle strikes 2 to 7 blows with
 * a long sword or a spear, up to 19 with a short sword, and looses 20 to 40 arrows from a long bow and
 * 35 to 105 from a short one, so a vial outlasts many melees but only a few battles of a bowman.
 */
const POISON_VIAL_USES = 100;
const POISON_ON_HIT = { damagePct: 35, seconds: 4, healingPct: 50 } as const;

/**
 * The healing balm, our item and our balance: cheap to make and steady, so it heals most between fights that
 * follow each other. Measured as the potion: 0.07 of a man in one battle, three times that in Egypt's
 * sandstorm, which slows the blows, and thirty men with it beat 6 waves of fifteen a minute apart instead of 4.
 * Started early, as one blow is usually followed by more.
 */
const HEALING_BALM_USES = 2;
const HEALING_BALM_MEND = { kind: 'balm', hitpointsPerSecond: 100, seconds: 60, belowPct: 80 } as const;

/** The parchment, our item and our balance: it doubles job and fight experience until it has added 5000 raw XP,
 *  half the work to full experience in a trade, or some 17 fight points, for one leather, so one teaches a
 *  whole trade. In matches between computer seats one lasted 49 minutes on average and 30 to 80 in most trades, less
 *  than a pair of shoes. At full experience it is a tool weaker than the wooden one: a tenth of a piece to each
 *  a workshop makes, and a tenth of the bare-handed pace to strokes. */
const PARCHMENT_EXPERIENCE_GAIN_PCT = 200;
const PARCHMENT_EXPERIENCE_USES = 5000;
const PARCHMENT_FULL_EXPERIENCE_BONUS_PCT = 10;
/** Our balance, departing from the original's 20% for 200%. */
const AMULET_CRITICAL_HIT = { chancePct: 35, damagePct: 150 } as const;
/** Our balance, departing from the original's 50. */
const AMULET_DEFENSE_DAMAGE_TAKEN_PCT = 60;
const AMULET_SPEED_STEP_TICKS_SAVED = 2;
/** Our balance: the original's speed amulet only saves its ticks. */
const AMULET_SPEED_STEP_PENALTY_PCT = 50;
/** The desert cloak, our item and our balance: long enough that no fighter slips out of a running fight, short
 *  enough to lay an ambush with. */
const DESERT_CLOAK_HIDES_AFTER_SECONDS = 15;
/** The cloak's first blow, our balance: as strong as the precision amulet's critical hit, which stuns besides. */
const DESERT_CLOAK_AMBUSH = { damagePct: 150, meleeSeconds: 3, rushPacePct: 150, springsWithin: 6 } as const;
/** The berserker's brew, our balance. Measured at half this length, at 130 percent paces and 75 percent damage,
 *  in even and outnumbered fights of chain-clad long swords, a rage is worth about one strength or defence
 *  amulet while it lasts, and the spent spell after it leaves the drinker weaker than an undrugged one. */
const BERSERKER_RAGE = {
  seconds: 60,
  attackPacePct: 125,
  walkPacePct: 125,
  damageTakenPct: 80,
  spentSeconds: 15,
  spentAttackPacePct: 75,
  spentWalkPacePct: 75,
} as const;
/** The blur potion's sips. Our balance. */
const AGILITY_SIPS = 4;
/** Our balance. The dodge chance was measured at 60 and 75 percent with unarmoured long swords charging long
 *  bows, when the arrow that starts the draught still landed: twenty swords under it lose to forty bowmen at
 *  60 and beat them at 75. A step takes whole ticks, rounded up, so 130 percent would leave the four-tick
 *  step of a shod soldier as it is. */
const AGILITY_EFFECT = { seconds: 30, dodgeChancePct: 70, hasteSeconds: 10, walkPacePct: 135 } as const;
/** Beer, our balance: sips to a mug and the seconds one sip keeps the company bar from falling. A mug lasts an
 *  hour, about as long as a working man's shoes. Measured headless, 6 pairs of 3 game hours: it takes some 1.5
 *  minutes of work to make and one to fetch, so one of half an hour gave back no more than it cost. */
const BEER_SIPS = 5;
const BEER_COMPANY_HOLD_SECONDS = 720;

/** The shots a jar of Greek fire lights, one use each; our balance. A long bowman looses
 *  20 to 40 in an even battle, so a jar lasts him about two. */
const GREEK_FIRE_SHOTS = 60;

/**
 * The throwing javelin, our item and our balance. A soldier who carries it throws at an enemy 3 to 9 map
 * points off, outside his own weapon's reach, then waits before the next throw. One javelin in a slot is
 * three throws. Its blow sits between the wooden and the iron spear on cloth, leather and plate and above
 * both on chain, though one javelin does not kill a man in metal alone; the sounds are the spear's on a body
 * and an arrow's on the ground.
 */
const JAVELIN_THROWS = 3;
const JAVELIN_THROWN = {
  clip: 'spear',
  minRange: 3,
  maxRange: 9,
  speed: 6,
  munitionType: MUNITION_JAVELIN,
  cooldownSeconds: 10,
  damage: { 0: 3300, 1: 1650, 2: 2100, 3: 1500, 4: 1500, 6: 125, 7: 400, 8: 2475, 9: 3300 },
  hitSounds: { 0: 68, 1: 68, 2: 68, 3: 68, 4: 68, 6: 70, 7: 72 },
  missSounds: { 1: 78, 2: 79, 3: 77, 4: 79, 5: 77, 6: 79, 7: 79, 8: 79, 9: 77, 10: 77 },
} as const;

/**
 * The throwing axe, our item and our balance: a lighter throw than the javelin, meant to open a fight and
 * to catch whoever flees. A soldier who carries it throws at an enemy 2 to 6 map points off, outside his own
 * weapon's reach, and one axe in a slot is six throws. Its blow is about a third of the javelin's, a little less
 * on metal; its sounds are the javelin's.
 *
 * Every hit on a survivor stuns him for {@link THROWING_AXE_STUN_SECONDS}, while the thrower closes in. Measured
 * headless on real content from 4 map points behind a bowman walking away: the first blow of a short sword or
 * a spear lands within a second after the stun ends, a long sword's only after a second throw. The wait
 * between two throws is longer than the stun, so one man never holds another without end.
 */
const THROWING_AXE_THROWS = 6;
const THROWING_AXE_STUN_SECONDS = 4;
const THROWING_AXE_THROWN = {
  clip: 'axe',
  minRange: 2,
  maxRange: 6,
  speed: 6,
  munitionType: MUNITION_THROWING_AXE,
  cooldownSeconds: 6,
  stunSeconds: THROWING_AXE_STUN_SECONDS,
  damage: { 0: 1100, 1: 560, 2: 700, 3: 380, 4: 380, 6: 30, 7: 100, 8: 825, 9: 1100 },
  hitSounds: JAVELIN_THROWN.hitSounds,
  missSounds: JAVELIN_THROWN.missSounds,
} as const;

/**
 * Set membership is pinned to `tribetypes.ini` `allowequip`, plain food added as our rule. The slot category
 * is derived from the `goodtypes.ini` names and the manual's Equipment section, and `wears` from the
 * manual's split between items "slowly used up" and "unused items such as weapons, armour and amulets".
 */
export const EQUIP_GOODS: readonly EquipGoodSpec[] = [
  {
    typeId: GOOD_SHOES,
    id: 'shoes',
    category: 'boots',
    wears: true,
    uses: SHOE_USES,
  },
  {
    typeId: GOOD_TOOL_WOODEN,
    id: 'tool_wooden',
    category: 'tool',
    wears: true,
    productionBonusPct: WOODEN_TOOL_BONUS_PCT,
    workFactorPct: WOODEN_TOOL_WORK_FACTOR_PCT,
    uses: TOOL_USES,
  },
  {
    typeId: GOOD_TOOL_IRON,
    id: 'tool_iron',
    category: 'tool',
    wears: true,
    productionBonusPct: IRON_TOOL_BONUS_PCT,
    workFactorPct: IRON_TOOL_WORK_FACTOR_PCT,
    uses: TOOL_USES,
  },
  {
    typeId: GOOD_ARMOR_WOOL,
    id: 'armor_wool',
    category: 'armor',
    wears: false,
  },
  {
    typeId: GOOD_ARMOR_LEATHER,
    id: 'armor_leather',
    category: 'armor',
    wears: false,
  },
  {
    typeId: GOOD_ARMOR_CHAIN,
    id: 'armor_chain',
    category: 'armor',
    wears: false,
  },
  {
    typeId: GOOD_ARMOR_PLATE,
    id: 'armor_plate',
    category: 'armor',
    wears: false,
  },
  { typeId: GOOD_BOW_SHORT, id: 'bow_short', category: 'weapon', wears: false },
  { typeId: GOOD_BOW_LONG, id: 'bow_long', category: 'weapon', wears: false },
  { typeId: GOOD_CROSSBOW, id: 'crossbow', category: 'weapon', wears: false },
  {
    typeId: GOOD_SPEAR_WOODEN,
    id: 'spear_wooden',
    category: 'weapon',
    wears: false,
  },
  {
    typeId: GOOD_SPEAR_IRON,
    id: 'spear_iron',
    category: 'weapon',
    wears: false,
  },
  {
    typeId: GOOD_SWORD_SHORT,
    id: 'sword_short',
    category: 'weapon',
    wears: false,
  },
  {
    typeId: GOOD_SWORD_LONG,
    id: 'sword_long',
    category: 'weapon',
    wears: false,
  },
  {
    typeId: GOOD_MEAD,
    id: 'mead',
    category: 'misc',
    wears: true,
    uses: MEAD_SIPS,
    needDrainRelief: MEAD_DRAIN_RELIEF,
    stopsToDrink: true,
  },
  {
    typeId: GOOD_FOOD_SIMPLE,
    id: 'food_simple',
    category: 'misc',
    wears: true,
    uses: CARRIED_FOOD_USES,
    restorePct: { hunger: CARRIED_FOOD_RESTORE_PCT },
    stopsToDrink: true,
    soldierOnly: true,
  },
  {
    typeId: GOOD_PROVISIONS,
    id: 'provisions',
    category: 'misc',
    wears: true,
    soldierOnly: true,
    bundle: {
      base: 'food_simple',
      holds: [
        { good: 'food_simple', units: PROVISIONS_MEALS },
        { good: 'mead', units: 1 },
        { good: 'spice', units: 1 },
      ],
    },
  },
  {
    typeId: GOOD_POTION_FOOD_SMALL,
    id: 'potion_food_small',
    category: 'misc',
    wears: true,
    uses: SMALL_BOTTLE_USES,
    restorePct: { hunger: NEED_POTION_RESTORE_PCT },
  },
  {
    typeId: GOOD_POTION_FOOD_BIG,
    id: 'potion_food_big',
    category: 'misc',
    wears: true,
    uses: BIG_BOTTLE_USES,
    restorePct: { hunger: NEED_POTION_RESTORE_PCT },
  },
  {
    typeId: GOOD_POTION_STAMINA_SMALL,
    id: 'potion_stamina_small',
    category: 'misc',
    wears: true,
    uses: SMALL_BOTTLE_USES,
    restorePct: { fatigue: NEED_POTION_RESTORE_PCT },
  },
  {
    typeId: GOOD_POTION_STAMINA_BIG,
    id: 'potion_stamina_big',
    category: 'misc',
    wears: true,
    uses: BIG_BOTTLE_USES,
    restorePct: { fatigue: NEED_POTION_RESTORE_PCT },
  },
  {
    typeId: GOOD_POTION_HEAL_SMALL,
    id: 'potion_heal_small',
    category: 'misc',
    wears: true,
    uses: SMALL_BOTTLE_USES,
    mend: HEALING_POTION_MEND,
  },
  {
    typeId: GOOD_POTION_HEAL_BIG,
    id: 'potion_heal_big',
    category: 'misc',
    wears: true,
    uses: HEALING_POTION_USES,
    mend: HEALING_POTION_MEND,
  },
  {
    typeId: GOOD_AMULET_FOOD,
    id: 'amulet_food',
    category: 'misc',
    wears: false,
    restorePct: { hunger: AMULET_RESTORE_PCT },
  },
  {
    typeId: GOOD_AMULET_STAMINA,
    id: 'amulet_stamina',
    category: 'misc',
    wears: false,
    restorePct: { fatigue: AMULET_RESTORE_PCT },
  },
  {
    typeId: GOOD_AMULET_STRENGTH,
    id: 'amulet_strength',
    category: 'misc',
    wears: false,
    damageDealtPct: AMULET_STRENGTH_DAMAGE_PCT,
  },
  {
    typeId: GOOD_AMULET_DEFENSE,
    id: 'amulet_defense',
    category: 'misc',
    wears: false,
    damageTakenPct: AMULET_DEFENSE_DAMAGE_TAKEN_PCT,
  },
  {
    typeId: GOOD_AMULET_CRITICAL_HIT,
    id: 'amulet_crithit',
    category: 'misc',
    wears: false,
    criticalHit: AMULET_CRITICAL_HIT,
  },
  {
    typeId: GOOD_AMULET_SPEED,
    id: 'amulet_speed',
    category: 'misc',
    wears: false,
    walkStepTicksSaved: AMULET_SPEED_STEP_TICKS_SAVED,
    walkStepPenaltyPct: AMULET_SPEED_STEP_PENALTY_PCT,
  },
  {
    typeId: GOOD_AMULET_FROST,
    id: 'amulet_frost',
    category: 'misc',
    wears: false,
    frostOnHitPct: AMULET_FROST_ON_HIT_PCT,
  },
  {
    typeId: GOOD_AMULET_FIRE,
    id: 'amulet_fire',
    category: 'misc',
    wears: false,
    fireOnHit: AMULET_FIRE_ON_HIT,
  },
  {
    typeId: GOOD_AMULET_THUNDER,
    id: 'amulet_thunder',
    category: 'misc',
    wears: false,
    shockOnHit: AMULET_SHOCK_ON_HIT,
  },
  {
    typeId: GOOD_AMULET_WANDERER,
    id: 'amulet_wanderer',
    category: 'misc',
    wears: false,
    holdsBodyNeeds: true,
  },
  {
    typeId: GOOD_DESERT_CLOAK,
    id: 'desert_cloak',
    category: 'misc',
    wears: false,
    hidesAfterSeconds: DESERT_CLOAK_HIDES_AFTER_SECONDS,
    ambush: DESERT_CLOAK_AMBUSH,
  },
  {
    typeId: GOOD_BALM_HEAL,
    id: 'balm_heal',
    category: 'misc',
    wears: true,
    uses: HEALING_BALM_USES,
    mend: HEALING_BALM_MEND,
  },
  {
    typeId: GOOD_PARCHMENT,
    id: 'parchment',
    category: 'misc',
    wears: true,
    uses: PARCHMENT_EXPERIENCE_USES,
    experienceGainPct: PARCHMENT_EXPERIENCE_GAIN_PCT,
    fullExperienceBonusPct: PARCHMENT_FULL_EXPERIENCE_BONUS_PCT,
  },
  {
    typeId: GOOD_POTION_BERSERKER,
    id: 'potion_berserker',
    category: 'misc',
    wears: true,
    uses: SMALL_BOTTLE_USES,
    soldierOnly: true,
    rage: BERSERKER_RAGE,
  },
  {
    typeId: GOOD_POTION_AGILITY,
    id: 'potion_agility',
    category: 'misc',
    wears: true,
    uses: AGILITY_SIPS,
    soldierOnly: true,
    agility: AGILITY_EFFECT,
  },
  {
    typeId: GOOD_JAVELIN,
    id: 'javelin',
    category: 'misc',
    wears: true,
    uses: JAVELIN_THROWS,
    thrown: JAVELIN_THROWN,
  },
  {
    typeId: GOOD_THROWING_AXE,
    id: 'throwing_axe',
    category: 'misc',
    wears: true,
    uses: THROWING_AXE_THROWS,
    thrown: THROWING_AXE_THROWN,
  },
  {
    typeId: GOOD_POISON,
    id: 'poison',
    category: 'misc',
    wears: true,
    uses: POISON_VIAL_USES,
    poisonOnHit: POISON_ON_HIT,
  },
  {
    typeId: GOOD_GREEK_FIRE,
    id: 'greek_fire',
    category: 'misc',
    wears: true,
    uses: GREEK_FIRE_SHOTS,
    burningShots: true,
  },
  {
    typeId: GOOD_BEER,
    id: 'beer',
    category: 'misc',
    wears: true,
    uses: BEER_SIPS,
    stopsToDrink: true,
    companyHoldSeconds: BEER_COMPANY_HOLD_SECONDS,
  },
  {
    typeId: GOOD_SPICE,
    id: 'spice',
    category: 'misc',
    wears: true,
    uses: SPICE_PINCHES,
    mealBonusPct: SPICE_MEAL_BONUS_PCT,
  },
];

/** Each equipment good's class by its type id. */
export const EQUIP_CLASS_BY_TYPE: ReadonlyMap<number, EquipClass> = new Map(
  EQUIP_GOODS.map(({ typeId, id: _id, ...equip }) => [typeId, equip]),
);

/** The same axis keyed by slug, because typeIds differ across id spaces (`shoes` is 130 here, 30 in
 *  real content). */
export const EQUIP_CLASS_BY_SLUG: ReadonlyMap<string, EquipClass> = new Map(
  EQUIP_GOODS.map(({ typeId: _typeId, id, ...equip }) => [id, equip]),
);

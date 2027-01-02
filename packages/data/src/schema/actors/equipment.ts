import { z } from 'zod';
import { ContentName } from '../maps/values.js';
import { ClassId, Provenance, TypeId } from '../record.js';

/**
 * The slot kind a good occupies when a Viking carries it. The original's equippable goods are
 * `goodtypes.ini` ids 30-55, the set each tribe's `allowequip` list in `tribetypes.ini` names.
 */
export const EQUIP_CATEGORIES = ['boots', 'tool', 'weapon', 'armor', 'misc'] as const;
export const EquipCategory = z.enum(EQUIP_CATEGORIES);
export type EquipCategory = z.infer<typeof EquipCategory>;

/**
 * How many "misc" consumable places (mead, potions, amulets) a character carries. Approximation: the
 * categories are source-pinned, but no readable data carries the place counts.
 */
export const EQUIP_MISC_PLACES = 4;

/** The slots of a placed person's equipment that hold one good each. A soldier's weapon is his job's
 *  class weapon, so no slot names it. */
export const PERSON_EQUIPMENT_SLOTS = ['armor', 'boots', 'tool'] as const;
export type PersonEquipmentSlot = (typeof PERSON_EQUIPMENT_SLOTS)[number];

/** What a placed person holds from the start: a good per slot and up to the game's carried goods in
 *  `misc`, each named as goods are elsewhere. Left out when it holds nothing. */
export const PersonEquipment = z
  .strictObject({
    armor: ContentName.optional(),
    boots: ContentName.optional(),
    tool: ContentName.optional(),
    misc: z.array(ContentName).min(1).max(EQUIP_MISC_PLACES).optional(),
  })
  .refine((equipment) => Object.values(equipment).some((held) => held !== undefined), 'holds nothing');
export type PersonEquipment = z.infer<typeof PersonEquipment>;

/** What one sip of a drinkable equipment good restores, in whole percent of each bar. */
export const EquipRestorePct = z.strictObject({
  hunger: z.number().int().min(1).max(100).optional(),
  fatigue: z.number().int().min(1).max(100).optional(),
});
export type EquipRestorePct = z.infer<typeof EquipRestorePct>;

/** What a meal gains from one use of a seasoning good, in whole percent of each bar on top of the meal's
 *  own. Our rule. */
export const EquipMealBonusPct = z.strictObject({
  hunger: z.number().int().min(1).max(100),
  fatigue: z.number().int().min(1).max(100),
});
export type EquipMealBonusPct = z.infer<typeof EquipMealBonusPct>;

/** What one use of a drinkable equipment good starts: for `ticks` the bearer's hunger and fatigue fall
 *  `pct` percent slower, to the drain of time and to the events of the clips it plays. A use while it
 *  runs starts it afresh. Our rule. */
export const EquipNeedDrainRelief = z.strictObject({
  pct: z.number().int().min(1).max(100),
  ticks: z.number().int().positive(),
});
export type EquipNeedDrainRelief = z.infer<typeof EquipNeedDrainRelief>;

/**
 * The carried goods a bundle packs into one place of the bag, by id, with the units of each it has room for.
 * A bearer carries one at most; each unit in it is used and wears as if it lay loose, and no store keeps a
 * bundle. Our rule. `base` is the good its socket shows apart from the others.
 */
export const EquipBundle = z
  .strictObject({
    base: z.string(),
    holds: z.array(z.strictObject({ good: z.string(), units: z.number().int().positive() })).min(1),
  })
  .refine((b) => b.holds.some(({ good }) => good === b.base), { message: 'a bundle holds its base good' });
export type EquipBundle = z.infer<typeof EquipBundle>;

/** A carried item's chance to multiply a landed blow's damage. Such a blow can also break the swing its
 *  victim has in flight and stun the victim. */
export const EquipCriticalHit = z.strictObject({
  chancePct: z.number().int().min(1).max(100),
  damagePct: z.number().int().positive(),
});
export type EquipCriticalHit = z.infer<typeof EquipCriticalHit>;

/**
 * The electricity in a bearer's landed blows and shots at people, animals and monsters, our rule. A victim in
 * metal armour (`ArmorType.mainType` heavy) takes `metalFactor` times each share.
 */
export const EquipShock = z.strictObject({
  /** Percent of its damage a blow deals on top as electricity, summed with the bearer's other raises. */
  damagePct: z.number().int().positive(),
  metalFactor: z.number().int().positive(),
  /** Lightning that strikes the victim with the blow: its chance in percent for a blow that takes a tenth of
   *  the victim's full hitpoints, rising and falling with that share, so that a quick weak weapon calls no
   *  more of it than a slow strong one; what it deals on top in percent of the blow's damage; and how long
   *  it holds a survivor in the pose it caught him in, his own blow lost. */
  bolt: z.strictObject({
    chancePctPerTenth: z.number().int().positive(),
    damagePct: z.number().int().positive(),
    holdSeconds: z.number().int().positive(),
  }),
});
export type EquipShock = z.infer<typeof EquipShock>;

/**
 * A draught its bearer drinks by himself in hand-to-hand combat: a rage for `seconds`, then `spentSeconds` of
 * weakness. Keep `seconds` above the sim's `RAGE_RENEWAL_SECONDS`, or every blow drinks a sip. Paces are
 * percent of the full pace. Our rule.
 */
export const EquipRage = z.strictObject({
  seconds: z.number().int().positive(),
  attackPacePct: z.number().int().positive(),
  walkPacePct: z.number().int().positive(),
  /** Percent of an incoming blow's damage the raging bearer takes, multiplying with `damageTakenPct`. */
  damageTakenPct: z.number().int().min(0).max(100),
  spentSeconds: z.number().int().nonnegative(),
  spentAttackPacePct: z.number().int().positive(),
  spentWalkPacePct: z.number().int().positive(),
});
export type EquipRage = z.infer<typeof EquipRage>;

/**
 * A draught its bearer drinks by itself as an arrow is about to wound him: for `seconds` every arrow about
 * to strike him, that one included, goes into the ground at his feet with `dodgeChancePct`, whatever side it
 * comes from, and for the first `hasteSeconds` he walks at `walkPacePct` percent of his pace. Our rule.
 */
export const EquipAgility = z.strictObject({
  seconds: z.number().int().positive(),
  dodgeChancePct: z.number().int().min(1).max(100),
  hasteSeconds: z.number().int().positive(),
  walkPacePct: z.number().int().positive(),
});
export type EquipAgility = z.infer<typeof EquipAgility>;

/**
 * The clips a thrown good can play, our addition: the atomic slot the sim plays the throw in and the soldier
 * body's sequence the pipeline binds to that slot. Neither slot binds a clip in the original.
 */
export const THROW_CLIPS = {
  spear: { atomicId: 83, sequence: 'human_man_Warrior_spear_throw' },
  axe: { atomicId: 96, sequence: 'human_man_Warrior_axe_throw' },
} as const;
export const ThrowClipId = z.enum(['spear', 'axe']);
export type ThrowClipId = z.infer<typeof ThrowClipId>;

/**
 * A carried good its bearer throws at an enemy that comes inside its band before the two meet. Each throw
 * spends one of the good's rated `uses`. Our item and our balance.
 */
export const EquipThrown = z
  .strictObject({
    /** The {@link THROW_CLIPS} row the throw plays. */
    clip: ThrowClipId,
    /** The reach band in map points, read like a weapon's. */
    minRange: z.number().int().positive(),
    maxRange: z.number().int().positive(),
    /** The missile's travel speed, in a ranged weapon's `speed` unit. */
    speed: z.number().int().positive(),
    /** The ammunition class the missile is drawn as. */
    munitionType: ClassId,
    /** Seconds a bearer waits after one throw of this good before its next, whichever of his copies it
     *  comes from. Another thrown good keeps its own wait. */
    cooldownSeconds: z.number().int().nonnegative(),
    /** Seconds a person or an animal the missile strikes and leaves alive stands stunned, as after a
     *  critical hit; absent, it stuns no one. */
    stunSeconds: z.number().int().positive().optional(),
    /** Keyed like `WeaponType.damage`, `hitSounds` and `missSounds`. */
    damage: z.record(z.string(), z.number().int()),
    hitSounds: z.record(z.string(), z.number().int()).default({}),
    missSounds: z.record(z.string(), z.number().int()).default({}),
  })
  .refine((t) => t.minRange <= t.maxRange, { message: 'a thrown band runs from near to far' });
export type EquipThrown = z.infer<typeof EquipThrown>;

/**
 * The poison a bearer's blow or shot leaves in a living victim, our rule: `damagePct` percent of the
 * hitpoints the blow took are taken again, spread over the `seconds` after the latest poisoned blow.
 * While it works, a potion or a balm gives the victim only `healingPct` percent of what it holds.
 */
export const EquipPoison = z.strictObject({
  damagePct: z.number().int().positive(),
  seconds: z.number().int().positive(),
  healingPct: z.number().int().min(0).max(100),
});
export type EquipPoison = z.infer<typeof EquipPoison>;

/** What one size of fire takes from a body alight: `burn` hitpoints over `seconds`. */
const EquipBlaze = z.strictObject({
  burn: z.number().int().positive(),
  seconds: z.number().int().positive(),
});

/** The sizes of fire a fiery blow can light on a body. */
export const BLAZE_SIZES = ['small', 'big'] as const;
export type BlazeSize = (typeof BLAZE_SIZES)[number];

const EquipBlazes = z.strictObject({ small: EquipBlaze, big: EquipBlaze });

/**
 * The fire of a bearer's blow or shot, our rule: `damage` at once on a blow that wounds a living victim, and
 * `ignitePct` percent plus the share of his full hitpoints the blow took to set him alight. The same share is
 * the chance of the `big` fire over the `small`. Anyone without mail or plate takes `unmailedPct` percent.
 * A building and a vehicle catch fire by the same chance and burn for amounts of their own; there the share
 * of its health already gone is the chance of the big fire.
 */
export const EquipFire = z.strictObject({
  damage: z.number().int().nonnegative(),
  ignitePct: z.number().int().min(0).max(100),
  small: EquipBlaze,
  big: EquipBlaze,
  unmailedPct: z.number().int().min(100),
  house: EquipBlazes,
  vehicle: EquipBlazes,
});
export type EquipFire = z.infer<typeof EquipFire>;

/** The fire some of a bearer's burning shots carry, our rule: `chancePct` percent of them strike with `fire`,
 *  which still draws its own chances on the body it wounds. */
export const EquipShotFire = z.strictObject({
  chancePct: z.number().int().min(1).max(100),
  fire: EquipFire,
});
export type EquipShotFire = z.infer<typeof EquipShotFire>;

/** The kinds of healing a carried good starts. A body runs one use of each kind at a time, both kinds at once. */
export const MEND_KINDS = ['potion', 'balm'] as const;
export type MendKind = (typeof MEND_KINDS)[number];

const mendTiming = {
  seconds: z.number().int().positive(),
  /** The bearer starts a use once he lives under this percent of his max hitpoints. */
  belowPct: z.number().int().min(1).max(100),
};

/**
 * The healing over time one use of a carried good starts in its bearer, our rule: a potion gives
 * `healthMaxPct` percent of his max hitpoints evenly over `seconds`, a balm the same `hitpointsPerSecond` to
 * everybody.
 */
export const EquipMend = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('potion'),
    healthMaxPct: z.number().int().min(1).max(100),
    ...mendTiming,
  }),
  z.strictObject({
    kind: z.literal('balm'),
    hitpointsPerSecond: z.number().int().positive(),
    ...mendTiming,
  }),
]);
export type EquipMend = z.infer<typeof EquipMend>;

/** The first blow, shot or throw of a man a good hid (`hidesAfterSeconds`), one each time he hides. Our rule. */
const EquipAmbush = z.strictObject({
  /** Percent of its damage that blow deals, in the place of a critical hit, never on top of one. */
  damagePct: z.number().int().min(101),
  /** Seconds after he comes out of hiding in which a hand-to-hand blow or a throw begun still is that first
   *  one. A bow or a crossbow has to be drawn in hiding. */
  meleeSeconds: z.number().int().positive(),
  /** Percent of his walking pace a fighter with a hand-to-hand weapon comes out of hiding at, for as long as
   *  that blow waits for him. */
  rushPacePct: z.number().int().min(100),
  /** Map points a hidden man with a hand-to-hand weapon lets an enemy come within before he starts the fight
   *  himself, near enough to reach him in `meleeSeconds`; one with a bow starts at his weapon's reach. */
  springsWithin: z.number().int().positive(),
});

/** The {@link EquipClass} fields a good of any slot may set; the rest belong to carried (`misc`) goods. */
const ANY_SLOT_FIELDS = [
  'category',
  'wears',
  'uses',
  'productionBonusPct',
  'workFactorPct',
  'restorePct',
] as const;
const ANY_SLOT: ReadonlySet<string> = new Set(ANY_SLOT_FIELDS);

/**
 * A good's equipment classification. The manual pins the wear split ("Partly used items (potions,
 * shoes, ...) you drop are lost", while weapons, armour and amulets "can be used again") and potion
 * `uses` ("Small potions can be used twice, large ones can be used five times"); the boots' rating is
 * the original's shoe condition. No readable `.ini` carries the other magnitudes: they are the original's
 * fixed values where known and authored balance otherwise. What boots do for the walk is not a field: the
 * original's step cost drops by a fixed two ticks while a live pair is worn (`sim` `walkStepTicks`).
 *
 * Every field but {@link ANY_SLOT_FIELDS} acts while the good sits live in a misc slot. A second copy adds
 * nothing: the original asks only whether one is carried. A second `poisonOnHit` good is opened once the first
 * is spent.
 */
export const EquipClass = z
  .strictObject({
    category: EquipCategory,
    /** True when the item is consumed with use (potions/shoes/tools); false for permanent gear
     *  (weapons/armour/amulets). */
    wears: z.boolean().default(false),
    /** Additive per-cycle production credit, whole percent of the recipe outputs. It adds to the
     *  operator's experience bonus, never multiplies it. */
    productionBonusPct: z.number().int().positive().optional(),
    /** A tool's work factor in percent (wooden 125, the original's value, and iron 200, our own): a gatherer's or
     *  fisher's strokes per unit divide by it and a builder's steps per swing multiply by it. */
    workFactorPct: z.number().int().positive().optional(),
    /** Rated uses before a wearing item breaks: one roughness point of a node walked off (boots, whose
     *  10000 is the original's shoe condition), one work event (tools: a production cycle, a gathering
     *  stroke, a cast, a build swing or a watering), one sip (consumables), or one raw point of job
     *  experience its `experienceGainPct` adds, or would add below full experience, or a fight unit's worth
     *  of them. */
    uses: z.number().int().positive().optional(),
    /** What one use restores: a sip of a potion, a portion of carried food, or an amulet's top-up of its
     *  need. */
    restorePct: EquipRestorePct.optional(),
    /** What one use starts: a spell of slower hunger and fatigue (mead). */
    needDrainRelief: EquipNeedDrainRelief.optional(),
    /**
     * The bearer stops and plays the eat clip for each use, where every other draught acts on the spot;
     * whatever the good restores lands as the clip ends. One with a drain relief is taken for it (mead), one
     * that restores hunger when that bar is at the drive level (carried food). Our rule.
     */
    stopsToDrink: z.boolean().optional(),
    /** Only a soldier carries and uses it, and a man leaving the soldier's trade sets it down (carried food,
     *  provisions). Our rule. */
    soldierOnly: z.boolean().optional(),
    /** The carried goods this one packs into a single place (provisions). Our rule. */
    bundle: EquipBundle.optional(),
    /** Percent of its damage a landed blow of the bearer deals (the strength amulet). */
    damageDealtPct: z.number().int().positive().optional(),
    /** Rolled per landed blow of the bearer, after `damageDealtPct` (the critical-hit amulet). */
    criticalHit: EquipCriticalHit.optional(),
    /** Percent of an incoming blow's damage the bearer takes, truncated (the defense amulet). */
    damageTakenPct: z.number().int().min(0).max(100).optional(),
    /** Ticks taken off every step of the bearer's walk, before the age and weight terms (speed amulet 2). */
    walkStepTicksSaved: z.number().int().positive().optional(),
    /** Percent of a step's penalties the bearer pays, their sum rounded up: rougher ground than a road, bare
     *  feet, a load, fatigue, childhood and gear weight. Our rule (wind amulet 50). */
    walkStepPenaltyPct: z.number().int().min(0).max(100).optional(),
    /** Percent of full frost applied to a surviving target per 100% of its max hit points dealt (frost amulet). */
    frostOnHitPct: z.number().int().positive().optional(),
    /** The fire a landed blow or shot of the bearer adds (the fire amulet). */
    fireOnHit: EquipFire.optional(),
    /** The electricity in the bearer's blows and shots (the thunder amulet). */
    shockOnHit: EquipShock.optional(),
    /** The bearer's hunger and fatigue stand still: time, work and a barefoot step add nothing to them, while
     *  a meal, sleep or a draught still eases them (the wanderer's amulet). Our rule. */
    holdsBodyNeeds: z.boolean().optional(),
    /** Seconds the bearer keeps still, neither walking, working nor fighting, before he is hidden from everybody
     *  but his own side and whoever stands beside him (the desert cloak). Our rule. */
    hidesAfterSeconds: z.number().int().positive().optional(),
    /** What the first blow out of that hiding gains (the desert cloak). */
    ambush: EquipAmbush.optional(),
    /** The rage one sip sends a hand-to-hand fighter into (the berserker's brew). */
    rage: EquipRage.optional(),
    /** The agility one sip gives its bearer as an arrow is about to wound him (the blur potion). */
    agility: EquipAgility.optional(),
    /** The bearer throws it at an enemy closing in (the javelin, the throwing axe). */
    thrown: EquipThrown.optional(),
    /** The poison a blow or shot of the bearer leaves; each poisoned blow is one rated use of a wearing good. */
    poisonOnHit: EquipPoison.optional(),
    /** The bearer's shots fly alight, each one a use of the good. Our addition. */
    burningShots: z.literal(true).optional(),
    /** The chance that a shot the good sets alight sets its victim alight too (Greek fire). Our rule. */
    shotFire: EquipShotFire.optional(),
    /** Seconds one sip keeps the bearer's company bar from falling (beer). Our rule. */
    companyHoldSeconds: z.number().int().positive().optional(),
    /** What a meal the bearer eats gains from one use of it (spices). */
    mealBonusPct: EquipMealBonusPct.optional(),
    /** The healing over time a wounded bearer starts with one rated use (the healing potions, the balm). */
    mend: EquipMend.optional(),
    /** Percent of the experience each work and each blow earns its bearer, but not of a coin drill or a lesson
     *  (the parchment). What it adds above the whole gain spends the good's rated uses. Our item. */
    experienceGainPct: z.number().int().min(101).optional(),
    /** Whole percent the good gives as a tool to a bearer whose trade already reads full experience, beside the
     *  tool he holds: of a piece to each a workshop makes, by half to a quick field, and of the bare-handed
     *  pace to strokes and build swings. Such work wears the good as if it still taught. Our rule. */
    fullExperienceBonusPct: z.number().int().positive().optional(),
  })
  // Wear steps are ONE/uses, so a wearing item with no rated uses would never break.
  .refine((e) => !e.wears || e.uses !== undefined || e.bundle !== undefined, {
    message: 'a wearing equip good must rate its uses',
  })
  // The sim reads every other field off the misc row alone; on another slot it would do nothing.
  .refine(
    (e) =>
      e.category === 'misc' ||
      Object.entries(e).every(([field, value]) => value === undefined || ANY_SLOT.has(field)),
    { message: 'only a misc good has the fields of carried goods' },
  )
  .refine((e) => e.shotFire === undefined || e.burningShots === true, {
    message: 'only a good that sets shots alight gives them fire',
  })
  .refine((e) => (e.rage === undefined && e.agility === undefined) || e.wears, {
    message: 'a rage or agility draught must wear down',
  })
  // A throw spends a use, so a thrown good without rated uses would never run out.
  .refine((e) => e.thrown === undefined || e.wears, { message: 'a thrown equip good must wear down' })
  // A wounded bearer would start a permanent one again forever.
  .refine((e) => e.mend === undefined || e.wears, { message: 'a mending equip good must wear down' })
  // What a raise adds is what it spends, so a permanent one would raise forever.
  .refine((e) => e.experienceGainPct === undefined || e.wears, {
    message: 'an equip good that raises experience must wear down',
  })
  .refine((e) => e.fullExperienceBonusPct === undefined || e.experienceGainPct !== undefined, {
    message: 'a full experience bonus belongs on an equip good that raises experience',
  })
  .refine((e) => e.mealBonusPct === undefined || e.wears, { message: 'a meal bonus good must wear down' })
  // The sim starts a drain relief only as a clip ends, so a relief on the spot would never start; and a
  // good its bearer stops for must ease hunger or fatigue, since nothing else is waited on with a clip.
  .refine((e) => e.needDrainRelief === undefined || e.stopsToDrink === true, {
    message: 'a draught that slows hunger and fatigue stops its bearer to drink',
  })
  .refine(
    (e) =>
      e.stopsToDrink !== true ||
      e.needDrainRelief !== undefined ||
      e.companyHoldSeconds !== undefined ||
      e.restorePct?.hunger !== undefined ||
      e.restorePct?.fatigue !== undefined,
    { message: 'a good its bearer stops for slows or restores hunger or fatigue, or holds company' },
  )
  // The sim drinks a company draught on the eat clip alone, and a permanent one would be drunk forever.
  .refine((e) => e.companyHoldSeconds === undefined || e.stopsToDrink === true, {
    message: 'a company draught stops its bearer to drink',
  })
  // A permanent good would be eaten or drunk forever on a stop.
  .refine((e) => e.stopsToDrink !== true || e.wears, {
    message: 'a good its bearer stops for must wear down',
  })
  // What a bundle holds wears and acts by itself, so a figure of the bundle's own would do nothing.
  .refine((e) => e.bundle === undefined || (e.wears && e.uses === undefined && e.restorePct === undefined), {
    message: 'a bundle is used up by what it holds, with no uses or restore of its own',
  });
export type EquipClass = z.infer<typeof EquipClass>;

/** An {@link EquipClass} field that only a carried (`misc`) good may set. */
export type CarriedField = Exclude<keyof EquipClass, (typeof ANY_SLOT_FIELDS)[number]>;

/** The fighters a good's weapon line can list: those armed hand to hand, those armed at range, or both. */
export type LineArms = 'melee' | 'ranged' | 'any';

export interface CarriedEffect {
  /** What the effect works on; null for a field that only shapes how the good is carried and used, or another
   *  field's effect. */
  readonly serves: 'fight' | 'health' | 'walk' | 'needs' | 'work' | null;
  /** Set on a good that goes to fighters alone, by a weapon line: whom it works for. */
  readonly line?: LineArms;
}

/** What each field of a carried good is. Of several with a line on one good, the first here decides it. */
export const CARRIED_EFFECTS: Readonly<Record<CarriedField, CarriedEffect>> = {
  rage: { serves: 'fight', line: 'melee' },
  agility: { serves: 'fight', line: 'melee' },
  burningShots: { serves: 'fight', line: 'ranged' },
  shotFire: { serves: null },
  poisonOnHit: { serves: 'fight', line: 'any' },
  thrown: { serves: 'fight', line: 'any' },
  hidesAfterSeconds: { serves: 'fight', line: 'any' },
  ambush: { serves: null },
  damageDealtPct: { serves: 'fight' },
  criticalHit: { serves: 'fight' },
  damageTakenPct: { serves: 'fight' },
  frostOnHitPct: { serves: 'fight' },
  fireOnHit: { serves: 'fight' },
  shockOnHit: { serves: 'fight' },
  mend: { serves: 'health' },
  walkStepTicksSaved: { serves: 'walk' },
  walkStepPenaltyPct: { serves: 'walk' },
  needDrainRelief: { serves: 'needs' },
  holdsBodyNeeds: { serves: 'needs' },
  companyHoldSeconds: { serves: 'needs' },
  mealBonusPct: { serves: 'needs' },
  experienceGainPct: { serves: 'work' },
  fullExperienceBonusPct: { serves: null },
  stopsToDrink: { serves: null },
  soldierOnly: { serves: null },
  bundle: { serves: null },
};

/** The fields of {@link CARRIED_EFFECTS} that `pick` takes, in its order. */
export function carriedFieldsWhere(pick: (effect: CarriedEffect) => boolean): readonly CarriedField[] {
  return (Object.keys(CARRIED_EFFECTS) as CarriedField[]).filter((field) => pick(CARRIED_EFFECTS[field]));
}

/** A weapon's chance to block an arrow that comes at its bearer (`arrowblockchance`), and the logic sound
 *  type the block plays (`soundtype_ArrowBlock`, an id like those of `soundtype_Hit`). Our rule. */
export const WeaponArrowBlock = z.strictObject({
  chancePct: z.number().int().min(1).max(100),
  soundType: z.number().int(),
});
export type WeaponArrowBlock = z.infer<typeof WeaponArrowBlock>;

export const WeaponType = z.strictObject({
  /** The weapon's `type` id. Not globally unique: the original keys a weapon by `(tribeType, typeId)`,
   *  so the same id (e.g. 2 = "fist") recurs once per tribe. */
  typeId: TypeId,
  id: z.string(),
  name: z.string().optional(),
  /** Owning tribe (`weapontype` `tribetype`). The other half of the composite key. */
  tribeType: TypeId.optional(),
  /** `mainType` - the coarse weapon class (1 fist, 2 spear, 3 sword, 4 saber, 5 axe, 6 bow, 7 catapult). */
  mainType: ClassId.optional(),
  /** `weight` - the encumbrance the weapon adds (0..2 in the base data). */
  weight: z.number().int().nonnegative().default(0),
  /** `munitiontype` - the ammunition class a ranged weapon fires (1 = arrow, 2 = catapult projectile).
   *  Absent on melee weapons, so it doubles as the data-pinned "is this weapon ranged" marker. */
  munitionType: ClassId.optional(),
  /**
   * `speed` - a ranged weapon's projectile travel speed (short/long bow 8, house bow 7, catapult 3);
   * absent on melee weapons. A shot over `d` map points flies `d * 8 / speed` ticks.
   */
  speed: z.number().int().nonnegative().optional(),
  /** `damagetype` - the damage class a weapon deals. Only the catapults carry it (value 2): their shot
   *  strikes everything on the landing point and its six neighbours. */
  damageType: ClassId.optional(),
  /** `hitself` - the weapon's shot also strikes its own side's units and buildings (the catapults). */
  hitSelf: z.boolean().default(false),
  minRange: z.number().int().nonnegative().default(1),
  maxRange: z.number().int().nonnegative().default(1),
  /** `damageValue[targetArmorClass] -> value`, as in the original weapontypes. Keyed by the numeric
   *  armor {@link ClassId} in string form, since JSON object keys are strings on disk. Values are whole
   *  hit-points. */
  damage: z.record(z.string(), z.number().int()).default({}),
  /**
   * `soundtype_Hit[targetMaterial] -> LogicSoundType`: the sound-bank group id a landed blow plays,
   * keyed like {@link damage} by the victim's armor material (a house is column 7, a vehicle 6). A
   * material with no entry lands silently.
   */
  hitSounds: z.record(z.string(), z.number().int()).default({}),
  /**
   * `soundtype_NoHit[groundLogicType] -> LogicSoundType`: the group id a shot that struck nothing plays
   * where it lands, keyed by the ground's `trianglepatterntypes` logic type (1 water, 2 land, ...).
   * Only ranged rows carry it. A ground type with no entry lands silently.
   */
  missSounds: z.record(z.string(), z.number().int()).default({}),
  /** `createsmoke 1` with `smokelifetime`: the ticks the smoke a landed shot raises where it comes down
   *  lingers at most. Absent when the weapon raises none (only the catapults do). */
  impactSmokeTicks: z.number().int().positive().optional(),
  /** Absent on a row that blocks nothing. */
  arrowBlock: WeaponArrowBlock.optional(),
  /** `damagetakenpct`: the share of a blow from the front or a side its bearer takes, the cut his shield
   *  gives; absent, he takes it whole. Never against a war vehicle's stone. Our rule. */
  damageTakenPct: z.number().int().min(1).max(100).optional(),
  /** `attackpacepct`: the pace in percent a blow of the row is struck at; absent, its clip's. Our rule. */
  attackPacePct: z.number().int().positive().optional(),
  /** `reloadaftershot 1`: its bearer carries it loaded, so his attack clip opens with the shot, and he loads
   *  it in what is left of the clip before he can shoot again. Our rule. */
  reloadsAfterShot: z.literal(true).optional(),
  /** `aimbonuspct`: percentage points of true shots its bearer gains over a bow's. Our rule. */
  aimBonusPct: z.number().int().min(1).max(100).optional(),
  jobType: TypeId.optional(),
  /** `goodtype` - the good that is this weapon; resolves into the good table. Source `goodtype 0` is the
   *  natural-weapon sentinel (a fist or claw, backed by no craftable good) and is captured as
   *  `undefined`, since good ids start at 1. */
  goodType: TypeId.optional(),
  source: Provenance.optional(),
});
export type WeaponType = z.infer<typeof WeaponType>;

export const ArmorType = z.strictObject({
  /**
   * The armor's `type` id - the armor class a {@link WeaponType.damage} record keys against
   * (`damagevalue <armorClass> <value>`). Globally unique: `armortypes.ini` ships one flat 1..N table,
   * not a per-tribe one. Class 0 ("unarmored") has no record, so `damage["0"]` is damage against a bare
   * target.
   */
  typeId: TypeId,
  id: z.string(),
  name: z.string().optional(),
  /** `mainType` - coarse class (1 = light/cloth+leather, 2 = heavy/chain+plate in the base data). */
  mainType: ClassId.optional(),
  /** `goodtype` - the good that is this armor (worn/carried); resolves into the good table. */
  goodType: TypeId.optional(),
  /** `materialType` - the material tier the armor is made of (cloth/leather/chain/plate = 1..4). */
  materialType: ClassId.optional(),
  /** `weight` - encumbrance the armor adds (0 = leather, up to 3 = chain/plate). */
  weight: z.number().int().nonnegative().default(0),
  source: Provenance.optional(),
});
export type ArmorType = z.infer<typeof ArmorType>;

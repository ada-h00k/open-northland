/** The assistant's switch rows: the "give …" grants (gear, supplies and charms), one that swaps held tools
 *  for better granted ones, one that sends school graduates straight to a free workplace, one that lets
 *  gatherers move their flags after the resources and one that houses and weds the women. */
export type AssistantGrantId =
  GiveSwitchId | 'upgradeTools' | 'postGraduates' | 'moveFlags' | 'foundFamilies';

export type GiveSwitchId =
  | 'giveBoots'
  | 'giveWoodenTools'
  | 'giveIronTools'
  | 'giveFood'
  | 'giveMead'
  | 'giveFoodPotions'
  | 'giveStaminaPotions'
  | 'giveHealingPotions'
  | 'giveBerserkerBrew'
  | 'giveFoodAmulet'
  | 'giveStaminaAmulet'
  | 'giveStrengthAmulet'
  | 'giveDefenseAmulet'
  | 'giveCriticalHitAmulet'
  | 'giveSpeedAmulet'
  | 'giveWandererAmulet';

export const GRANT_IDS: readonly AssistantGrantId[] = [
  'giveBoots',
  'giveWoodenTools',
  'giveIronTools',
  'giveFood',
  'giveMead',
  'giveFoodPotions',
  'giveStaminaPotions',
  'giveHealingPotions',
  'giveBerserkerBrew',
  'giveFoodAmulet',
  'giveStaminaAmulet',
  'giveStrengthAmulet',
  'giveDefenseAmulet',
  'giveCriticalHitAmulet',
  'giveSpeedAmulet',
  'giveWandererAmulet',
  'upgradeTools',
  'postGraduates',
  'moveFlags',
  'foundFamilies',
];

/** The goods each give switch grants, by catalog slug, because the sandbox catalog and real content number
 *  the same goods differently. A potion switch grants both bottle sizes, the big one first: the sim hands
 *  out the big one while it lasts and treats either as the same drink. */
export const GIVE_SWITCH_GOODS: Readonly<Record<GiveSwitchId, readonly [string, ...string[]]>> = {
  giveBoots: ['shoes'],
  giveWoodenTools: ['tool_wooden'],
  giveIronTools: ['tool_iron'],
  giveFood: ['food_simple'],
  giveMead: ['mead'],
  giveFoodPotions: ['potion_food_big', 'potion_food_small'],
  giveStaminaPotions: ['potion_stamina_big', 'potion_stamina_small'],
  giveHealingPotions: ['potion_heal_big', 'potion_heal_small'],
  giveBerserkerBrew: ['potion_berserker'],
  giveFoodAmulet: ['amulet_food'],
  giveStaminaAmulet: ['amulet_stamina'],
  giveStrengthAmulet: ['amulet_strength'],
  giveDefenseAmulet: ['amulet_defense'],
  giveCriticalHitAmulet: ['amulet_crithit'],
  giveSpeedAmulet: ['amulet_speed'],
  giveWandererAmulet: ['amulet_wanderer'],
};
/** The give switches in {@link GRANT_IDS} order. */
export const GIVE_SWITCH_IDS: readonly GiveSwitchId[] = GRANT_IDS.filter(
  (id): id is GiveSwitchId => id in GIVE_SWITCH_GOODS,
);
/** The give switches that choose their audience as well: any set of the three groups, none being off.
 *  Gear has no audience, since tools already go only to the trades that work with them, and nor has food,
 *  which only a soldier carries, or a rage draught, which only a soldier who fights hand to hand takes. */
export const AUDIENCE_SWITCH_IDS: readonly GiveSwitchId[] = [
  'giveMead',
  'giveFoodPotions',
  'giveStaminaPotions',
  'giveHealingPotions',
  'giveFoodAmulet',
  'giveStaminaAmulet',
  'giveStrengthAmulet',
  'giveDefenseAmulet',
  'giveCriticalHitAmulet',
  'giveSpeedAmulet',
  'giveWandererAmulet',
];

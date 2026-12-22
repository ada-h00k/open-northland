import { systems } from '@open-northland/sim';

/** The assistant's switch rows: the "give …" grants (gear, supplies and charms), one that swaps held tools
 *  for better granted ones, one that sends school graduates straight to a free workplace, one that lets
 *  gatherers move their flags after the resources, one that houses and weds the women and one that sends
 *  idle workers to practise their trade, offered only to a nation with a practice house. */
export type AssistantGrantId =
  | GiveSwitchId
  | 'upgradeTools'
  | 'postGraduates'
  | 'moveFlags'
  | 'foundFamilies'
  | 'practiseTrades';

export type GiveSwitchId =
  | 'giveBoots'
  | 'giveWoodenTools'
  | 'giveIronTools'
  | 'giveParchment'
  | 'giveFood'
  | 'giveMead'
  | 'giveBeer'
  | 'giveSpice'
  | 'giveHealingPotions'
  | 'giveBerserkerBrew'
  | 'giveBarkSkin'
  | 'giveGreekFire'
  | 'giveHealingBalm'
  | 'giveStrengthAmulet'
  | 'giveDefenseAmulet'
  | 'giveCriticalHitAmulet'
  | 'giveSpeedAmulet'
  | 'giveWandererAmulet'
  | 'giveJavelins'
  | 'giveThrowingAxes'
  | 'givePoison';

export const GRANT_IDS: readonly AssistantGrantId[] = [
  'giveBoots',
  'giveWoodenTools',
  'giveIronTools',
  'giveParchment',
  'giveFood',
  'giveMead',
  'giveBeer',
  'giveSpice',
  'giveHealingPotions',
  'giveBerserkerBrew',
  'giveBarkSkin',
  'giveGreekFire',
  'giveHealingBalm',
  'giveStrengthAmulet',
  'giveDefenseAmulet',
  'giveCriticalHitAmulet',
  'giveSpeedAmulet',
  'giveWandererAmulet',
  'giveJavelins',
  'giveThrowingAxes',
  'givePoison',
  'upgradeTools',
  'postGraduates',
  'moveFlags',
  'foundFamilies',
  'practiseTrades',
];

/** The goods each give switch grants, by catalog slug, because the sandbox catalog and real content number
 *  the same goods differently. A potion switch grants both bottle sizes, the big one first: the sim hands
 *  out the big one while it lasts and treats either as the same drink. */
export const GIVE_SWITCH_GOODS: Readonly<Record<GiveSwitchId, readonly [string, ...string[]]>> = {
  giveBoots: ['shoes'],
  giveWoodenTools: ['tool_wooden'],
  giveIronTools: ['tool_iron'],
  giveParchment: ['parchment'],
  giveFood: ['food_simple'],
  giveMead: ['mead'],
  giveBeer: ['beer'],
  giveSpice: ['spice'],
  giveHealingPotions: ['potion_heal_big', 'potion_heal_small'],
  giveBerserkerBrew: ['potion_berserker'],
  giveBarkSkin: ['potion_bark_skin'],
  giveGreekFire: ['greek_fire'],
  giveHealingBalm: ['balm_heal'],
  giveStrengthAmulet: ['amulet_strength'],
  giveDefenseAmulet: ['amulet_defense'],
  giveCriticalHitAmulet: ['amulet_crithit'],
  giveSpeedAmulet: ['amulet_speed'],
  giveWandererAmulet: ['amulet_wanderer'],
  giveJavelins: ['javelin'],
  giveThrowingAxes: ['throwing_axe'],
  givePoison: ['poison'],
};
/** The units a give switch can hand out: those `stockOf` counts of each of its goods and of the dishes that
 *  become one once lifted, as bread and meat become food. */
export function giveSwitchStock(id: GiveSwitchId, stockOf: (goodId: string) => number): number {
  const goods = GIVE_SWITCH_GOODS[id];
  let units = 0;
  for (const goodId of goods) units += stockOf(goodId);
  for (const [dish, edible] of systems.EDIBLE_FORM_BY_DISH)
    if (goods.includes(edible)) units += stockOf(dish);
  return units;
}
/** The give switches in {@link GRANT_IDS} order. */
export const GIVE_SWITCH_IDS: readonly GiveSwitchId[] = GRANT_IDS.filter(
  (id): id is GiveSwitchId => id in GIVE_SWITCH_GOODS,
);
/** The give switches of the battle draughts, which go to soldiers alone, by a weapon line of their own. */
export const DRAUGHT_LINE_SWITCH_IDS: readonly GiveSwitchId[] = [
  'giveBerserkerBrew',
  'giveBarkSkin',
  'giveGreekFire',
];
/** The give switches that choose their audience as well: any set of the three groups, none being off.
 *  Gear has no audience, since tools and the parchment already go only to the trades they help, and nor has food,
 *  which only a soldier carries, or a battle draught, which only a soldier takes. */
export const AUDIENCE_SWITCH_IDS: readonly GiveSwitchId[] = [
  'giveMead',
  'giveBeer',
  'giveSpice',
  'giveHealingPotions',
  'giveHealingBalm',
  'giveStrengthAmulet',
  'giveDefenseAmulet',
  'giveCriticalHitAmulet',
  'giveSpeedAmulet',
  'giveWandererAmulet',
  'givePoison',
];

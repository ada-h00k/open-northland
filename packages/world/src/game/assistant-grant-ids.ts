import { systems } from '@open-northland/sim';

/** The give switches in the order the assistant lists them. */
const GIVE_SWITCHES = {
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
  giveAgility: ['potion_agility'],
  giveGreekFire: ['greek_fire'],
  giveHealingBalm: ['balm_heal'],
  giveStrengthAmulet: ['amulet_strength'],
  giveDefenseAmulet: ['amulet_defense'],
  giveCriticalHitAmulet: ['amulet_crithit'],
  giveSpeedAmulet: ['amulet_speed'],
  giveWandererAmulet: ['amulet_wanderer'],
  giveDesertCloak: ['desert_cloak'],
  giveJavelins: ['javelin'],
  giveThrowingAxes: ['throwing_axe'],
  givePoison: ['poison'],
} satisfies Record<string, [string, ...string[]]>;

export type GiveSwitchId = keyof typeof GIVE_SWITCHES;

/** The goods each give switch grants, by catalog slug, because the sandbox catalog and real content number
 *  the same goods differently. A potion switch grants both bottle sizes, the big one first: the sim hands
 *  out the big one while it lasts and treats either as the same drink. */
export const GIVE_SWITCH_GOODS: Readonly<Record<GiveSwitchId, readonly [string, ...string[]]>> =
  GIVE_SWITCHES;

export const GIVE_SWITCH_IDS = Object.keys(GIVE_SWITCHES) as readonly GiveSwitchId[];

export const isGiveSwitch = (id: AssistantGrantId): id is GiveSwitchId => id in GIVE_SWITCHES;

/** The switches that map to no good: each flips one sim assistant switch. */
export const SIM_SWITCH_IDS = [
  'upgradeTools',
  'postGraduates',
  'moveFlags',
  'foundFamilies',
  'practiseTrades',
] as const;
export type SimSwitchId = (typeof SIM_SWITCH_IDS)[number];

/** The switches a playable map starts on (`startAssistantSwitches`); every other one starts off. */
export const SWITCHES_ON_AT_START: readonly AssistantGrantId[] = ['upgradeTools'];

/** The assistant's switch rows: the "give …" grants (gear, supplies and charms), one that swaps held tools
 *  for better granted ones, one that sends school graduates straight to a free workplace, one that lets
 *  gatherers move their flags after the resources, one that houses and weds the women and one that sends
 *  workers of little experience to practise their trade, offered only to a nation with a practice house. */
export type AssistantGrantId = GiveSwitchId | SimSwitchId;

export const GRANT_IDS: readonly AssistantGrantId[] = [...GIVE_SWITCH_IDS, ...SIM_SWITCH_IDS];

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

/** The give switches of the battle draughts, the poison, the thrown goods and the cloak, which go to soldiers
 *  alone, by a weapon line of their own. */
export const WEAPON_LINE_SWITCH_IDS: readonly GiveSwitchId[] = [
  'giveBerserkerBrew',
  'giveAgility',
  'giveGreekFire',
  'givePoison',
  'giveJavelins',
  'giveThrowingAxes',
  'giveDesertCloak',
];

/** The give switches that choose their audience as well: any set of the three groups, none being off.
 *  Gear has no audience, since a tool already goes only to the trades it helps, and nor has
 *  food, which only a soldier carries, or a battle draught, which only a soldier takes. */
export const AUDIENCE_SWITCH_IDS: readonly GiveSwitchId[] = [
  'giveMead',
  'giveBeer',
  'giveSpice',
  'giveHealingPotions',
  'giveHealingBalm',
  'giveParchment',
  'giveStrengthAmulet',
  'giveDefenseAmulet',
  'giveCriticalHitAmulet',
  'giveSpeedAmulet',
  'giveWandererAmulet',
];

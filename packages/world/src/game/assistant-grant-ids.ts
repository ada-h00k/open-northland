import { systems } from '@open-northland/sim';

/** The parts of the assistant window a give switch's row can stand in. */
type GiveSection = 'gear' | 'supply' | 'charm';

interface GiveSwitch {
  /** The goods it grants, by catalog slug, because the sandbox catalog and real content number the same goods
   *  differently. A potion switch grants both bottle sizes, the big one first: the sim hands out the big one
   *  while it lasts and treats either as the same drink. */
  readonly goods: readonly [string, ...string[]];
  readonly section: GiveSection;
  /** Where its row stands in the section, lowest first: iron tools before wooden ones, as the assistant hands
   *  them out. */
  readonly place: number;
  /** What the player chooses beside on and off: the audience, as any set of the three groups, or the weapon
   *  line of a good that goes to soldiers alone. Null for boots and tools, as a tool already goes only to the
   *  trades it helps, and for food, which only a soldier carries. */
  readonly choice: 'audience' | 'line' | null;
}

/** The give switches in the order messages and lists name them. */
const SWITCHES = {
  giveBoots: { goods: ['shoes'], section: 'gear', place: 1, choice: null },
  giveWoodenTools: { goods: ['tool_wooden'], section: 'gear', place: 3, choice: null },
  giveIronTools: { goods: ['tool_iron'], section: 'gear', place: 2, choice: null },
  giveParchment: { goods: ['parchment'], section: 'supply', place: 7, choice: 'audience' },
  giveFood: { goods: ['food_simple'], section: 'supply', place: 1, choice: null },
  giveMead: { goods: ['mead'], section: 'supply', place: 2, choice: 'audience' },
  giveBeer: { goods: ['beer'], section: 'supply', place: 3, choice: 'audience' },
  giveSpice: { goods: ['spice'], section: 'supply', place: 4, choice: 'audience' },
  giveHealingPotions: {
    goods: ['potion_heal_big', 'potion_heal_small'],
    section: 'supply',
    place: 5,
    choice: 'audience',
  },
  giveBerserkerBrew: { goods: ['potion_berserker'], section: 'supply', place: 8, choice: 'line' },
  giveAgility: { goods: ['potion_agility'], section: 'supply', place: 9, choice: 'line' },
  giveGreekFire: { goods: ['greek_fire'], section: 'supply', place: 10, choice: 'line' },
  giveHealingBalm: { goods: ['balm_heal'], section: 'supply', place: 6, choice: 'audience' },
  giveStrengthAmulet: { goods: ['amulet_strength'], section: 'charm', place: 2, choice: 'audience' },
  giveDefenseAmulet: { goods: ['amulet_defense'], section: 'charm', place: 3, choice: 'audience' },
  giveCriticalHitAmulet: { goods: ['amulet_crithit'], section: 'charm', place: 4, choice: 'audience' },
  giveSpeedAmulet: { goods: ['amulet_speed'], section: 'charm', place: 5, choice: 'audience' },
  giveWandererAmulet: { goods: ['amulet_wanderer'], section: 'charm', place: 1, choice: 'audience' },
  giveDesertCloak: { goods: ['desert_cloak'], section: 'supply', place: 12, choice: 'line' },
  giveJavelins: { goods: ['javelin'], section: 'gear', place: 4, choice: 'line' },
  giveThrowingAxes: { goods: ['throwing_axe'], section: 'gear', place: 5, choice: 'line' },
  givePoison: { goods: ['poison'], section: 'supply', place: 11, choice: 'line' },
} satisfies Record<string, GiveSwitch>;

export type GiveSwitchId = keyof typeof SWITCHES;
const GIVE_SWITCHES: Readonly<Record<GiveSwitchId, GiveSwitch>> = SWITCHES;

export const GIVE_SWITCH_IDS = Object.keys(GIVE_SWITCHES) as readonly GiveSwitchId[];

/** The goods each give switch grants ({@link GiveSwitch.goods}). */
export const GIVE_SWITCH_GOODS = Object.fromEntries(
  GIVE_SWITCH_IDS.map((id) => [id, GIVE_SWITCHES[id].goods]),
) as Readonly<Record<GiveSwitchId, GiveSwitch['goods']>>;

/** The give switches of one section of the assistant window, as their rows stand. */
export function giveSwitchesIn(section: GiveSection): readonly GiveSwitchId[] {
  return GIVE_SWITCH_IDS.filter((id) => GIVE_SWITCHES[id].section === section).sort(
    (a, b) => GIVE_SWITCHES[a].place - GIVE_SWITCHES[b].place,
  );
}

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
export const WEAPON_LINE_SWITCH_IDS: readonly GiveSwitchId[] = GIVE_SWITCH_IDS.filter(
  (id) => GIVE_SWITCHES[id].choice === 'line',
);

/** The give switches that choose their audience as well: any set of the three groups, none being off. */
export const AUDIENCE_SWITCH_IDS: readonly GiveSwitchId[] = GIVE_SWITCH_IDS.filter(
  (id) => GIVE_SWITCHES[id].choice === 'audience',
);

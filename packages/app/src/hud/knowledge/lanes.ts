import { formatMessage, type Messages, messages } from '@open-northland/i18n';
import type { EntryRef, KnowledgeBase, KnowledgeTree } from '@open-northland/world-view/knowledge/model';
import { nationMakes } from './base.js';
import { nationHas } from './nations.js';

export type LaneId = keyof Messages['knowledge']['lanes'];

/** One card of an authored tree: `id` is the good's or building's content id. */
export interface LaneNode {
  readonly id: string;
  readonly kids: readonly LaneNode[];
}

export interface Lane {
  readonly id: LaneId;
  readonly roots: readonly LaneNode[];
  /** The job whose discovery opens the lane's buildings. */
  readonly unlockedBy?: string;
}

const t = (id: string, ...kids: readonly LaneNode[]): LaneNode => ({ id, kids });

/** Where each good sits. Lines stay inside a lane, so this table only says which input is the parent. */
export const GOOD_LANES: readonly Lane[] = [
  {
    id: 'food',
    roots: [t('wheat', t('flour', t('bread'), t('candy')), t('beer')), t('honey', t('mead')), t('water')],
  },
  {
    id: 'animals',
    roots: [
      t('cattle', t('leather', t('shoes'), t('armor_leather'), t('parchment'))),
      t('sheep', t('wool', t('armor_wool'))),
      t('goats'),
      t('camels'),
      t('prey', t('meat')),
    ],
  },
  {
    id: 'wood',
    roots: [
      t(
        'wood',
        t('tool_wooden'),
        t('furniture'),
        t('bow_short'),
        t('bow_long'),
        t('spear_wooden', t('spear_iron')),
        t('handcart'),
        t('oxcart'),
        t('caravan'),
        t('ship_small'),
        t('ship_big'),
        t('catapult'),
        t('catapult_byzantine'),
      ),
    ],
  },
  { id: 'clay', roots: [t('mud', t('brick'), t('tile'), t('crockery'))] },
  { id: 'stone', roots: [t('stone', t('pillar'), t('ornament'))] },
  {
    id: 'iron',
    roots: [
      t(
        'iron',
        t('tool_iron'),
        t('sword_short'),
        t('sword_long'),
        t('armor_chain'),
        t('armor_plate'),
        t('javelin'),
        t('throwing_axe'),
        t('crossbow'),
      ),
    ],
  },
  {
    id: 'goldAmulets',
    roots: [
      t(
        'gold',
        t('coin'),
        t('amulet_wanderer'),
        t('amulet_strength'),
        t('amulet_defense'),
        t('amulet_crithit'),
        t('amulet_speed'),
      ),
    ],
  },
  {
    id: 'herbs',
    roots: [
      t('herb', t('potion_heal_big'), t('balm_heal'), t('potion_berserker'), t('potion_agility'), t('spice')),
      t('mushroom', t('holy_oil', t('wrath_of_set')), t('poison'), t('greek_fire')),
    ],
  },
];

/** The buildings' lanes: a line is the step that opens the next building. Roots that share a caption
 *  open the same way, so they stand side by side. */
export const BUILDING_LANES: readonly Lane[] = [
  {
    id: 'homes',
    roots: [
      t('home_level_00', t('home_level_01', t('home_level_02', t('home_level_03', t('home_level_04'))))),
    ],
  },
  { id: 'stores', roots: [t('stock_00', t('stock_01', t('stock_02'))), t('headquarters'), t('work_bazaar')] },
  {
    id: 'animalsLeather',
    unlockedBy: 'breeder',
    roots: [
      t('work_tailor_00', t('work_tailor_01', t('work_tailor_02'))),
      t('work_animal_farm'),
      t('work_hunter_hut'),
    ],
  },
  {
    id: 'food',
    roots: [
      t(
        'work_farm_00',
        t(
          'work_mill_00',
          t(
            'work_bakery_00',
            t('work_bakery_01'),
            t('work_brewery', t('work_brewery_01')),
            t('work_hive_00'),
          ),
        ),
      ),
      t('work_well_00'),
    ],
  },
  {
    id: 'wood',
    unlockedBy: 'joiner',
    roots: [
      t(
        'work_joinery_00',
        t(
          'work_joinery_01',
          t(
            'work_joinery_02',
            t('work_joinery_03', t('ship_small'), t('ship_big'), t('catapult'), t('catapult_byzantine')),
            t('handcart'),
            t('oxcart'),
            t('caravan'),
          ),
        ),
      ),
      t('work_armory_00', t('work_armory_01')),
    ],
  },
  {
    id: 'herbsFaithGold',
    unlockedBy: 'herb_mush_guy',
    roots: [
      t(
        'work_herb_hut',
        t('work_druid_00', t('work_druid_01', t('work_druid_02'), t('work_pyramid'))),
        t('work_temple'),
        t('work_drying_house'),
      ),
      t('work_coin_mint', t('work_coin_mint_01')),
    ],
  },
  {
    id: 'clay',
    unlockedBy: 'potter',
    roots: [t('work_pottery_00', t('work_pottery_01', t('work_pottery_02')))],
  },
  { id: 'stone', unlockedBy: 'mason', roots: [t('work_mason_hut_00', t('work_mason_hut_01'))] },
  { id: 'iron', unlockedBy: 'smith', roots: [t('work_smithy_00', t('work_smithy_01', t('work_smithy_02')))] },
  {
    id: 'militaryLearning',
    roots: [t('barracks'), t('school'), t('tower_00', t('tower_01', t('tower_02'))), t('tower')],
  },
];

export function laneName(lane: Lane): string {
  return messages().knowledge.lanes[lane.id];
}

/** What opens a lane's buildings; undefined for a lane open from the start. */
export function laneCaption(base: KnowledgeBase, lane: Lane): string | undefined {
  const job = lane.unlockedBy === undefined ? undefined : base.jobById.get(lane.unlockedBy);
  if (job === undefined) return undefined;
  const { byExperience, byJob } = messages().knowledge.laneUnlock;
  const need = job.requirements.find((r) => r.route === 'need');
  return need === undefined
    ? formatMessage(byJob, { job: job.name })
    : formatMessage(byExperience, { amount: need.amount, experience: need.experience.join(' + ') });
}

function walkNodes(lanes: readonly Lane[], visit: (node: LaneNode) => void): void {
  const descend = (node: LaneNode): void => {
    visit(node);
    node.kids.forEach(descend);
  };
  for (const lane of lanes) lane.roots.forEach(descend);
}

function laneIds(lanes: readonly Lane[]): ReadonlySet<string> {
  const ids = new Set<string>();
  walkNodes(lanes, (node) => ids.add(node.id));
  return ids;
}

const GOOD_IDS = laneIds(GOOD_LANES);
const BUILDING_IDS = laneIds(BUILDING_LANES);

/** Whether `tree` shows a card for `ref` while `tribe` is picked, mounted or not: what only other nations
 *  make or build has no place in this nation's tree. */
export function treeHolds(base: KnowledgeBase, tree: KnowledgeTree, ref: EntryRef, tribe: number): boolean {
  if (tree === 'goods') {
    const good = ref.kind === 'good' && GOOD_IDS.has(ref.id) ? base.goodById.get(ref.id) : undefined;
    return good !== undefined && nationMakes(base, tribe, good.typeId);
  }
  return (
    ref.kind === 'building' &&
    BUILDING_IDS.has(ref.id) &&
    base.buildingById.has(ref.id) &&
    nationHas(base, ref, tribe)
  );
}

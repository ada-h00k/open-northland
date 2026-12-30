import { JOB_SOLDIER_UNARMED } from '@open-northland/content/catalog/jobs';
import { PRAYER_SITE } from '@open-northland/data';
import { countText, formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { button } from '@open-northland/ui/parts/dom';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeBuilding, KnowledgeTech } from '@open-northland/world-view/knowledge/model';
import { houseBonusText } from '../../../house-bonus-words.js';
import {
  buildingCost,
  buildingHitpoints,
  buildingTech,
  buildingWorkers,
  nationMakes,
} from '../../../knowledge/base.js';
import { materialBuildings, totalCost } from '../../../knowledge/build-cost.js';
import {
  type BuildingBlock,
  buildingBlocks,
  buildingCapacity,
  capacityShows,
  levelChain,
  missingTech,
  previousLevel,
  schoolCourses,
  techSize,
} from '../../../knowledge/entry-blocks.js';
import { practiceText, stepsText, wholeText } from '../../../knowledge/entry-format.js';
import { houseMechanic } from '../../../knowledge/nation-mechanics.js';
import { builderOf, nationHas, nationHasGood } from '../../../knowledge/nations.js';
import { recipeTable } from './good.js';
import {
  articleLinks,
  buildingLink,
  buildingPicture,
  type Child,
  chipBlock,
  type EntryBlock,
  entryPage,
  factList,
  filledFacts,
  fold,
  foot,
  goodLink,
  goodLinks,
  jobLink,
  links,
  nationChip,
  node,
  originBlock,
  paragraph,
  section,
  statusChip,
  textLink,
} from './parts.js';

/** Discoveries shown open with no settlement to compare against; a longer list folds. */
const OPEN_TECH_LIMIT = 6;
const LEVEL_THUMB_PX = 56;

const copy = () => messages().knowledge.entry;

function statusBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock | null {
  const { base, settlement } = context;
  const ref = { kind: 'building', id: building.id } as const;
  // Of a house the seat's people never build, the nations that do say all.
  const status =
    settlement !== null && nationHas(base, ref, settlement.tribe)
      ? settlement.status('building', building.typeId)
      : undefined;
  return chipBlock(status === undefined ? null : statusChip(status, true), nationChip(context, ref));
}

/** The recipes whose goods the picked nation may have; none leaves no block. */
function outputBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock | null {
  const { base } = context;
  const made = building.recipes.filter(
    (recipe) =>
      recipe.outputs.every((output) => nationHasGood(base, output.goodType, context.tribe())) &&
      (recipe.madeGood === null || nationMakes(base, context.tribe(), recipe.madeGood)),
  );
  if (made.length === 0) return null;
  const bonus = houseBonusText(building.row, (type) => base.goodByType.get(type)?.name ?? `#${type}`);
  return {
    node: section(
      copy().building.output,
      recipeTable(
        context,
        made.map((recipe) => ({ building, recipe })),
      ),
      bonus === '' ? null : foot(bonus),
    ),
  };
}

function capacityBlock(building: KnowledgeBuilding): EntryBlock {
  const text = copy().building;
  const { store, larder, families, furnishedFamilies, pupils } = buildingCapacity(building);
  const familyCount =
    furnishedFamilies > 0
      ? formatMessage(text.familiesFurnished, { count: families, extra: furnishedFamilies })
      : String(families);
  const rows: (readonly [string, string])[] = [
    ...(store === null
      ? []
      : ([
          [text.store, formatMessage(text.perGood, { amount: store.perGood, count: store.goods })],
        ] as const)),
    ...(larder === null ? [] : ([[text.larder, String(larder)]] as const)),
    ...(families > 0 ? ([[text.families, familyCount]] as const) : []),
    ...(pupils > 0 ? ([[text.pupils, String(pupils)]] as const) : []),
  ];
  return { node: section(text.capacity, factList(rows)) };
}

function teachesBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock {
  const text = copy().building;
  if (systems.isBarracksType(building.row)) {
    const soldier = context.base.jobs.find((job) => job.typeId === JOB_SOLDIER_UNARMED);
    return {
      node: section(
        text.teaches,
        soldier === undefined
          ? null
          : paragraph(text.drills, ' ', textLink(`job:${soldier.id}`, soldier.name)),
        paragraph(filledFacts(context, text.enlist)),
      ),
    };
  }
  const { jobs, goods } = schoolCourses(context.base);
  return {
    node: section(
      text.teaches,
      fold(
        formatMessage(text.teachesTrades, { count: jobs.length }),
        links(jobs.map((job) => textLink(`job:${job.id}`, job.name))),
      ),
      fold(
        formatMessage(text.teachesGoods, { count: goods.length }),
        links(goods.map((good) => goodLink(context, good))),
      ),
    ),
  };
}

function workersBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock {
  const text = copy().building;
  return {
    node: section(
      text.workers,
      node(
        'ul',
        'kn-workers',
        ...buildingWorkers(building, builderOf(context.base, building, context.tribe())).map((worker) =>
          node(
            'li',
            '',
            node(
              'span',
              '',
              ...worker.takers.flatMap((taker, i) => [
                ...(i > 0 ? [', '] : []),
                jobLink(context, taker.jobType, taker.name),
              ]),
            ),
            node('span', '', countText(text.seats, worker.count)),
          ),
        ),
      ),
    ),
    side: true,
  };
}

/** A level's own cost; an upgrade adds what the whole line costs up to it. */
function buildBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock {
  const text = copy().building;
  const previous = previousLevel(context.base, building);
  const tribe = builderOf(context.base, building, context.tribe());
  const cost = goodLinks(context, buildingCost(building, tribe));
  if (previous === undefined) {
    return {
      node: section(text.build, cost.length === 0 ? paragraph(text.noBuild) : links(cost)),
      side: true,
    };
  }
  return {
    node: section(
      formatMessage(text.upgrade, { name: previous.name }),
      links(cost),
      node(
        'div',
        'kn-tech',
        node('span', 'kn-tech__label', text.totalCost),
        links(goodLinks(context, totalCost(context.base, building, tribe))),
      ),
    ),
    side: true,
  };
}

function materialsBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock | null {
  const text = copy().building;
  const tribe = builderOf(context.base, building, context.tribe());
  const houses = materialBuildings(context.base, building, tribe);
  if (houses.length === 0) return null;
  return {
    node: section(text.materials, links(houses.map(buildingLink)), foot(text.materialsNote)),
    side: true,
  };
}

/** The rows of a discovery list, naming a good the house makes itself as experience, not stock, and the
 *  nations a building opens it for. */
function techRows(
  context: KnowledgeContext,
  building: KnowledgeBuilding,
  rows: KnowledgeTech,
): readonly Child[] {
  const text = copy().building;
  const goods = rows.goods.flatMap((row): readonly Child[] => {
    const good = context.base.goodByType.get(row.id);
    if (good === undefined) return [node('span', '', row.name)];
    const own = building.recipes.some((r) => r.outputs.some((o) => o.goodType === good.typeId));
    return own
      ? [goodLink(context, good), node('span', 'kn-foot', text.ownGoodNote)]
      : [goodLink(context, good)];
  });
  const houses = rows.houses.flatMap(({ house, tribes }): readonly Child[] => {
    const opener = context.base.buildingByType.get(house);
    if (opener === undefined) return [];
    return [buildingLink(opener), node('span', 'kn-foot', `(${tribes.map(({ name }) => name).join(', ')})`)];
  });
  return [
    rows.jobs.length === 0
      ? null
      : node(
          'div',
          'kn-tech',
          node('span', 'kn-tech__label', text.discoverJobs),
          links(rows.jobs.map((job) => jobLink(context, job.id, job.name))),
        ),
    rows.goods.length === 0
      ? null
      : node('div', 'kn-tech', node('span', 'kn-tech__label', text.discoverGoods), links(goods)),
    ...rows.works.map((row) =>
      node(
        'div',
        'kn-tech',
        node('span', 'kn-tech__label', text.discoverWorks),
        node(
          'span',
          '',
          practiceText(row, (job) => context.base.jobByType.get(job)?.name ?? null),
        ),
      ),
    ),
    houses.length === 0
      ? null
      : node('div', 'kn-tech', node('span', 'kn-tech__label', text.discoverHouses), links(houses)),
  ];
}

function discoverBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock | null {
  const text = copy().building;
  const tech = buildingTech(building, builderOf(context.base, building, context.tribe()));
  if (tech === null || techSize(tech) === 0) return null;
  const all = techRows(context, building, tech);
  const summary = formatMessage(text.discoverAll, { count: techSize(tech) });
  const settlement = context.settlement;
  if (settlement === null) {
    const open = techSize(tech) <= OPEN_TECH_LIMIT;
    return { node: section(text.discover, ...(open ? all : [fold(summary, ...all)])), side: true };
  }
  const status = settlement.status('building', building.typeId);
  const missing = missingTech(context.base, tech, status);
  return {
    node: section(text.discover, ...techRows(context, building, missing), fold(summary, ...all)),
    side: true,
  };
}

/** The upgrade line as thumbnails, the house on this page lit; a level the picked nation lacks shows on its own
 *  page alone. */
function levelsBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock {
  const row = node('div', 'kn-levels');
  for (const level of levelChain(context.base, building)) {
    const own = nationHas(context.base, { kind: 'building', id: level.id }, context.tribe());
    if (!own && level.typeId !== building.typeId) continue;
    const item = button('kn-level');
    item.dataset.go = `building:${level.id}`;
    if (level.typeId === building.typeId) item.setAttribute('aria-current', 'true');
    item.append(
      ...[buildingPicture(context, level, LEVEL_THUMB_PX), node('span', '', level.name)].filter(
        (n) => n !== null,
      ),
    );
    row.append(item);
  }
  return { node: section(copy().building.levels, row), side: true };
}

/** The width and height in steps of the footprint `tribe`'s look stands on; null for a look with none. */
function footprintSize(building: KnowledgeBuilding, tribe: number): string | null {
  const blocked = building.houses.get(tribe)?.footprint?.blocked ?? [];
  if (blocked.length === 0) return null;
  const across = blocked.map((cell) => cell.dx);
  const down = blocked.map((cell) => cell.dy);
  const width = Math.max(...across) - Math.min(...across) + 1;
  const height = Math.max(...down) - Math.min(...down) + 1;
  return stepsText(height, `${width} × ${height}`);
}

function healthBlock(context: KnowledgeContext, building: KnowledgeBuilding): EntryBlock {
  const text = copy().building;
  const tribe = builderOf(context.base, building, context.tribe());
  const health = buildingHitpoints(building, tribe);
  const footprint = footprintSize(building, tribe);
  return {
    node: section(
      null,
      factList([
        ...(health === null ? [] : ([[text.health, wholeText(health)]] as const)),
        ...(footprint === null ? [] : ([[text.footprint, footprint]] as const)),
      ]),
    ),
    side: true,
  };
}

/** What a barracks does for soldiers who pay it a coin: who drills, how to order it, what a term costs
 *  and lasts, how many drill at once, what a term gives, and the limit. */
function coinDrillBlock(context: KnowledgeContext): EntryBlock {
  const text = copy().building.coinDrill;
  const filled = (template: string): string => filledFacts(context, template);
  return {
    node: section(
      text.title,
      paragraph(text.lead),
      factList([
        [text.who, text.whoValue],
        [text.order, text.orderValue],
        [text.cost, filled(text.costValue)],
        [text.term, filled(text.termValue)],
        [text.seats, filled(text.seatsValue)],
        [text.points, filled(text.pointsValue)],
        [text.limit, filled(text.limitValue)],
        [text.cut, text.cutValue],
      ]),
    ),
  };
}

/** What a temple's priests do for the soldiers around it. */
function blessingBlock(context: KnowledgeContext): EntryBlock {
  const text = copy().building.blessing;
  const filled = (template: string): string => filledFacts(context, template);
  return {
    node: section(
      text.title,
      paragraph(text.lead),
      factList([
        [text.range, filled(text.rangeValue)],
        [text.health, filled(text.healthValue)],
        [text.piety, filled(text.pietyValue)],
        [text.oil, filled(text.oilValue)],
      ]),
    ),
  };
}

function kindName(building: KnowledgeBuilding): string {
  const kinds: Readonly<Record<string, string | undefined>> = copy().kinds;
  return kinds[building.kind] ?? copy().kinds.other;
}

export function renderBuilding(context: KnowledgeContext, building: KnowledgeBuilding): HTMLElement {
  const text = copy();
  const capacity = capacityShows(buildingCapacity(building));
  const levels = levelChain(context.base, building).length > 1;
  const teaches = systems.isSchoolType(building.row) || systems.isBarracksType(building.row);
  const blessing = building.row.prayerSite === PRAYER_SITE.temple;
  const mechanic = houseMechanic(context.base, building, context.tribe());
  const coinDrill =
    systems.isBarracksType(building.row) && systems.drillCoinGood(context.base.content) !== undefined;
  const render = (block: BuildingBlock): EntryBlock | null => {
    switch (block) {
      case 'status':
        return statusBlock(context, building);
      case 'output':
        return outputBlock(context, building);
      case 'blessing':
        return blessingBlock(context);
      case 'capacity':
        return capacityBlock(building);
      case 'teaches':
        return teachesBlock(context, building);
      case 'coinDrill':
        return coinDrillBlock(context);
      case 'workers':
        return workersBlock(context, building);
      case 'build':
        return buildBlock(context, building);
      case 'materials':
        return materialsBlock(context, building);
      case 'discover':
        return discoverBlock(context, building);
      case 'levels':
        return levelsBlock(context, building);
      case 'health':
        return healthBlock(context, building);
      case 'links':
        return articleLinks(context, { kind: 'building', id: building.id }, [
          ...(mechanic === null ? [] : [mechanic]),
          ...(blessing ? (['religion'] as const) : []),
        ]);
      case 'origin':
        return originBlock(building.help);
    }
  };
  return entryPage(
    {
      picture: buildingPicture(context, building),
      title: building.name,
      kicker: formatMessage(text.kicker.building, { kind: kindName(building) }),
    },
    buildingBlocks(building, { blessing, capacity, teaches, coinDrill, levels }).map(render),
  );
}

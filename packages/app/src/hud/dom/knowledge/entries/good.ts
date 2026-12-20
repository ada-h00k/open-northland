import { countText, formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type {
  KnowledgeBuilding,
  KnowledgeGood,
  KnowledgeRecipe,
} from '@open-northland/world-view/knowledge/model';
import { SECONDS_PER_TICK } from '../../../knowledge/base.js';
import {
  buildingsCosting,
  producersOf,
  type RecipeSource,
  rawCost,
  recipesOf,
  recipeTicks,
  usesOf,
} from '../../../knowledge/chains.js';
import { stepSeconds } from '../../../knowledge/combat.js';
import { type GoodBlock, goodBlocks, rawCostAddsSteps } from '../../../knowledge/entry-blocks.js';
import {
  equipDurability,
  equipEffects,
  mealText,
  preciseSecondsText,
  ticksText,
} from '../../../knowledge/entry-format.js';
import { nationHas, nationHasGood } from '../../../knowledge/nations.js';
import {
  articleLinks,
  buildingLink,
  type Child,
  chipBlock,
  type EntryBlock,
  entryPage,
  factList,
  foldedLinks,
  goodHead,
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
} from './parts.js';

/** Buildings a material names before the rest fold. */
const MATERIAL_LINK_LIMIT = 12;
const TOOL_CATEGORY = 'tool';

const copy = () => messages().knowledge.entry;

const billColumn = (context: KnowledgeContext, rows: KnowledgeRecipe['inputs']): HTMLElement => {
  const items = goodLinks(context, rows);
  return node('td', 'kn-recipes__goods', ...(items.length === 0 ? ['-'] : items));
};

/** Recipes one to a row: what goes in, an arrow, what comes out and one batch's time. A list that spans
 *  several houses names each above its rows. */
export function recipeTable(context: KnowledgeContext, sources: readonly RecipeSource[]): HTMLElement {
  const text = copy().recipe;
  const titles = [text.inputs, '', text.outputs, text.time];
  const houses = new Set(sources.map((source) => source.building.typeId)).size > 1;
  let house: number | null = null;
  const rows = sources.flatMap(({ building, recipe }) => {
    const opensHouse = houses && building.typeId !== house;
    house = building.typeId;
    const name = node('td', 'kn-recipes__house', buildingLink(building));
    name.colSpan = titles.length;
    return [
      ...(opensHouse ? [node('tr', '', name)] : []),
      node(
        'tr',
        '',
        billColumn(context, recipe.namedInputs),
        node('td', 'kn-recipes__arrow', '→'),
        billColumn(context, recipe.outputs),
        node(
          'td',
          'kn-recipes__time',
          ticksText(recipeTicks(context.base, building, recipe, context.tribe())),
        ),
      ),
    ];
  });
  return node(
    'table',
    'kn-recipes',
    node('thead', '', node('tr', '', ...titles.map((title) => node('th', '', title)))),
    node('tbody', '', ...rows),
  );
}

/** Any status the seat puts on a good, and the nations it is kept to. */
export function goodStatusBlock(context: KnowledgeContext, good: KnowledgeGood): EntryBlock | null {
  const chip = context.settlement && statusChip(context.settlement.status('good', good.typeId), false);
  return chipBlock(chip, nationChip(context, { kind: 'good', id: good.id }));
}

/** Every way a good comes into being. */
export function obtainBlock(
  context: KnowledgeContext,
  good: KnowledgeGood,
  title: string,
): EntryBlock | null {
  const text = copy().good;
  const sources = recipesOf(context.base, good.typeId);
  const fills = producersOf(context.base, good.typeId);
  const workers = sources.length > 0 ? [] : (context.base.gatheredBy.get(good.typeId) ?? []);
  const parts = formedFrom(context, good);
  // An opened part forms it too, holding the share of the good's rated uses that part has left, rounded up.
  const openedUses = good.equip?.formsFromOpened === true ? good.equip.uses : undefined;
  if (sources.length === 0 && fills.length === 0 && workers.length === 0 && parts.length === 0) return null;
  const makers = context.base.goodMakers.get(good.typeId);
  const onlyBy = context.base.tribes.filter((tribe) => makers?.has(tribe.typeId)).map((tribe) => tribe.name);
  return {
    node: section(
      title,
      makers === undefined ? null : paragraph(formatMessage(text.madeOnlyBy, { tribes: onlyBy.join(', ') })),
      sources.length === 0 ? null : recipeTable(context, sources),
      parts.length === 0 ? null : paragraph(text.formed, ' ', links(parts.map((p) => goodLink(context, p)))),
      parts.length === 0 || openedUses === undefined
        ? null
        : paragraph(countText(text.formedOpened, openedUses)),
      fills.length === 0 ? null : paragraph(text.fills, ' ', links(fills.map(buildingLink))),
      workers.length === 0
        ? null
        : paragraph(
            text.gatheredBy,
            ' ',
            links(workers.map((worker) => jobLink(context, worker.jobType, worker.name))),
          ),
    ),
  };
}

/** The goods a carried good forms from in a soldier's bag (`formedFrom`). */
function formedFrom(context: KnowledgeContext, good: KnowledgeGood): readonly KnowledgeGood[] {
  return (good.equip?.formedFrom ?? []).flatMap((id) => {
    const part = context.base.goodById.get(id);
    return part === undefined ? [] : [part];
  });
}

/** The barracks whose coin drill `good` pays for: every barracks when it is the drill coin. */
function drillCoinBarracks(context: KnowledgeContext, good: KnowledgeGood): readonly KnowledgeBuilding[] {
  if (systems.drillCoinGood(context.base.content) !== good.typeId) return [];
  return context.base.buildings.filter((building) => systems.isBarracksType(building.row));
}

function usesBlock(context: KnowledgeContext, good: KnowledgeGood): EntryBlock | null {
  const text = copy().good;
  const { base } = context;
  const tribe = context.tribe();
  const outputs = new Map(
    usesOf(base, good.typeId).flatMap(({ recipe }) =>
      recipe.outputs.flatMap((output) => {
        const made = base.goodByType.get(output.goodType);
        return made === undefined || !nationHasGood(base, made.typeId, tribe)
          ? []
          : [[made.typeId, made] as const];
      }),
    ),
  );
  const costs = buildingsCosting(base, good.typeId).filter((house) =>
    nationHas(base, { kind: 'building', id: house.id }, tribe),
  );
  const parts: Child[] = [];
  if (outputs.size > 0) {
    parts.push(
      paragraph(text.ingredient),
      links([...outputs.values()].map((made) => goodLink(context, made))),
    );
  }
  if (costs.length > 0) {
    parts.push(paragraph(text.material), ...foldedLinks(costs.map(buildingLink), MATERIAL_LINK_LIMIT));
  }
  const barracks = drillCoinBarracks(context, good);
  if (barracks.length > 0) parts.push(paragraph(text.coinDrill), links(barracks.map(buildingLink)));
  if (parts.length === 0) {
    if (good.equip !== null || good.meal !== null) return null;
    parts.push(paragraph(text.nothing));
  }
  return { node: section(text.uses, ...parts) };
}

function effectBlock(good: KnowledgeGood): EntryBlock | null {
  const text = copy().good;
  const { equip, meal } = good;
  const rows: (readonly [string, Child])[] = [];
  const parts: Child[] = [];
  if (equip !== null) {
    const effects = [
      ...equipEffects(equip, (ticks) => ticks * SECONDS_PER_TICK),
      ...(equip.category === 'boots' ? bootEffects() : []),
    ];
    // One clause reads as a label; several read as sentences and close with a full stop.
    const [first, ...more] = effects;
    if (first !== undefined) parts.push(paragraph(more.length === 0 ? first : `${effects.join('. ')}.`));
    const durability = equipDurability(equip);
    if (durability !== null) rows.push([text.durability, durability]);
  }
  if (meal !== null) {
    const { outside, home } = mealText(meal);
    rows.push([text.mealOutside, outside], [text.mealHome, home]);
  }
  return { node: section(text.effect, ...parts, rows.length === 0 ? null : factList(rows)) };
}

function bootEffects(): readonly string[] {
  const saved = stepSeconds(0, false) - stepSeconds(0);
  const text = copy().equip;
  return [formatMessage(text.step, { time: preciseSecondsText(saved) }), text.barefoot];
}

function costBlock(context: KnowledgeContext, good: KnowledgeGood): EntryBlock {
  const raw = [...rawCost(context.base, good.typeId)].map(([goodType, amount]) => ({ goodType, amount }));
  return { node: section(copy().good.rawCost, links(goodLinks(context, raw))), side: true };
}

function goodArticles(good: KnowledgeGood): readonly ('food' | 'tools')[] {
  return [
    ...(good.equip?.category === TOOL_CATEGORY ? (['tools'] as const) : []),
    ...(good.meal === null ? [] : (['food'] as const)),
  ];
}

export function renderGood(context: KnowledgeContext, good: KnowledgeGood): HTMLElement {
  const text = copy();
  const render = (block: GoodBlock): EntryBlock | null => {
    switch (block) {
      case 'status':
        return goodStatusBlock(context, good);
      case 'effect':
        return effectBlock(good);
      case 'obtain':
        return obtainBlock(context, good, text.good.obtain);
      case 'uses':
        return usesBlock(context, good);
      case 'cost':
        return costBlock(context, good);
      case 'links':
        return articleLinks(context, { kind: 'good', id: good.id }, goodArticles(good));
      case 'origin':
        return originBlock(good.help);
    }
  };
  const kicker = good.equip === null ? text.kicker.good : text.kicker.equipment;
  const blocks = goodBlocks(good, { cost: rawCostAddsSteps(context.base, good) });
  return entryPage(goodHead(context, good, kicker), blocks.map(render));
}

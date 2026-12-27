import { countText, formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type {
  KnowledgeBuilding,
  KnowledgeGood,
  KnowledgeRecipe,
  KnowledgeVehicle,
} from '@open-northland/world-view/knowledge/model';
import { SECONDS_PER_TICK } from '../../../knowledge/base.js';
import {
  buildingsCosting,
  housesMaking,
  type RecipeSource,
  rawCost,
  recipeForTribe,
  recipesOf,
  recipeTicks,
  tradesMaking,
  usesOf,
} from '../../../knowledge/chains.js';
import { ANIMAL_TARGET, COMBAT_TARGETS, stepSeconds, targetName } from '../../../knowledge/combat.js';
import { type GoodBlock, goodBlocks, rawCostAddsSteps } from '../../../knowledge/entry-blocks.js';
import {
  equipDurability,
  equipEffects,
  mealText,
  preciseSecondsText,
  rangeText,
  requirementText,
  secondsText,
  ticksText,
  wholeText,
} from '../../../knowledge/entry-format.js';
import { nationHas, nationHasGood } from '../../../knowledge/nations.js';
import {
  articleLinks,
  buildingLink,
  type Child,
  chipBlock,
  dataTable,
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
  textLink,
} from './parts.js';

/** Buildings a material names before the rest fold. */
const MATERIAL_LINK_LIMIT = 12;
const TOOL_CATEGORY = 'tool';
const BAG_CATEGORY = 'misc';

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
  const rows = sources.flatMap((source) => {
    const { building } = source;
    const recipe = recipeForTribe(source, context.tribe());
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

/** The house a good is made in, the trade that makes it and the practice it asks; null for a good nobody
 *  makes, such as one that only forms in a bag. */
export function makingFacts(context: KnowledgeContext, good: KnowledgeGood): HTMLElement | null {
  const { base } = context;
  const text = copy().good;
  const houses = housesMaking(base, good.typeId).filter(
    (house) =>
      house.row.game === undefined || nationHas(base, { kind: 'building', id: house.id }, context.tribe()),
  );
  const trades = tradesMaking(base, good.typeId);
  if (houses.length === 0 && trades.length === 0) return null;
  const need = base.goodRequirements.get(good.typeId)?.find((row) => row.route === 'need');
  const rows: (readonly [string, Child])[] = [];
  if (houses.length > 0) rows.push([text.building, links(houses.map(buildingLink))]);
  if (trades.length > 0) {
    rows.push([text.trade, links(trades.map(({ jobType, name }) => jobLink(context, jobType, name)))]);
  }
  rows.push([text.experience, need === undefined ? text.noExperience : requirementText(need)]);
  return factList(rows);
}

/** `sources` as the table shows them: one row when every house works the good alike, since the facts above
 *  name the houses. */
function distinctSources(
  context: KnowledgeContext,
  sources: readonly RecipeSource[],
): readonly RecipeSource[] {
  const tribe = context.tribe();
  const shown = new Set(
    sources.map((source) => {
      const recipe = recipeForTribe(source, tribe);
      const ticks = recipeTicks(context.base, source.building, recipe, tribe);
      return JSON.stringify([recipe.namedInputs, recipe.outputs, ticks]);
    }),
  );
  return shown.size === 1 ? sources.slice(0, 1) : sources;
}

/** Every way a good comes into being. */
export function obtainBlock(
  context: KnowledgeContext,
  good: KnowledgeGood,
  title: string,
): EntryBlock | null {
  const text = copy().good;
  // A hunters' house stands beside the other ways to its goods, and only its own nation reads of it.
  const sources = recipesOf(context.base, good.typeId).filter(
    ({ building }) =>
      building.row.game === undefined ||
      nationHas(context.base, { kind: 'building', id: building.id }, context.tribe()),
  );
  const making = makingFacts(context, good);
  const parts = formedFrom(context, good);
  // An opened part forms it too, holding the share of the good's rated uses that part has left, rounded up.
  const openedUses = good.equip?.formsFromOpened === true ? good.equip.uses : undefined;
  if (making === null && parts.length === 0) return null;
  return {
    node: section(
      title,
      making,
      sources.length === 0 ? null : recipeTable(context, distinctSources(context, sources)),
      ...parts.map((pair) => paragraph(text.formed, ' ', links(pair.map((p) => goodLink(context, p))))),
      parts.length === 0 || openedUses === undefined
        ? null
        : paragraph(countText(text.formedOpened, openedUses)),
    ),
  };
}

/** The pairs of goods a carried good forms from in a soldier's bag (`formedFrom`), each pair whole. */
function formedFrom(context: KnowledgeContext, good: KnowledgeGood): readonly (readonly KnowledgeGood[])[] {
  return (good.equip?.formedFrom ?? []).flatMap((pair) => {
    const parts = pair.flatMap((id) => context.base.goodById.get(id) ?? []);
    return parts.length === pair.length ? [parts] : [];
  });
}

/** The barracks whose coin drill `good` pays for: every barracks when it is the drill coin. */
function drillCoinBarracks(context: KnowledgeContext, good: KnowledgeGood): readonly KnowledgeBuilding[] {
  if (systems.drillCoinGood(context.base.content) !== good.typeId) return [];
  return context.base.buildings.filter((building) => systems.isBarracksType(building.row));
}

/** The vehicles the picked nation builds that wait for one of `good`'s animals to draw them. */
function vehiclesDrawnBy(context: KnowledgeContext, good: KnowledgeGood): readonly KnowledgeVehicle[] {
  const { base } = context;
  if (good.animalTribe === null) return [];
  const drawn = base.content.vehicles.flatMap((row) =>
    row.draggingAnimalTribe === good.animalTribe ? [row.transformVehicleType ?? row.typeId] : [],
  );
  const ids = new Set(base.content.vehicles.flatMap((row) => (drawn.includes(row.typeId) ? [row.id] : [])));
  return base.vehicles.filter(
    ({ id }) => ids.has(id) && nationHas(base, { kind: 'vehicle', id }, context.tribe()),
  );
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
  const costs = buildingsCosting(base, good.typeId, tribe).filter((house) =>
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
  if (good.slaughterYield.length > 0) {
    parts.push(paragraph(text.slaughter), links(goodLinks(context, good.slaughterYield)));
  }
  const drawn = vehiclesDrawnBy(context, good);
  if (drawn.length > 0) {
    parts.push(paragraph(text.draws), links(drawn.map(({ id, name }) => textLink(`vehicle:${id}`, name))));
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
  if (equip?.thrown !== undefined) {
    rows.push(
      [text.throwRange, rangeText(equip.thrown)],
      [text.throwPause, secondsText(equip.thrown.cooldownSeconds)],
    );
  }
  return {
    node: section(
      text.effect,
      ...parts,
      rows.length === 0 ? null : factList(rows),
      equip?.thrown === undefined ? null : throwTable(equip.thrown.damage),
    ),
  };
}

/** What one throw does to each armour and to an animal; nobody throws at houses and vehicles. */
function throwTable(damage: Readonly<Record<string, number>>): HTMLElement {
  const text = copy().table;
  const rows = [...COMBAT_TARGETS.filter(({ person }) => person), ANIMAL_TARGET].flatMap((target) => {
    const dealt = damage[target.column] ?? 0;
    return dealt <= 0
      ? []
      : [{ label: targetName(target), cells: [{ text: wholeText(dealt), heat: dealt }] }];
  });
  return dataTable([{ title: text.against }, { title: text.perThrow }], rows);
}

function bootEffects(): readonly string[] {
  const saved = stepSeconds(0, false) - stepSeconds(0);
  const text = copy().equip;
  return [formatMessage(text.step, { time: preciseSecondsText(saved) }), text.barefoot];
}

function costBlock(context: KnowledgeContext, good: KnowledgeGood): EntryBlock {
  const raw = [...rawCost(context.base, good.typeId, context.tribe())].map(([goodType, amount]) => ({
    goodType,
    amount,
  }));
  return { node: section(copy().good.rawCost, links(goodLinks(context, raw))), side: true };
}

type GoodArticle = 'aim' | 'draughts' | 'food' | 'livestock' | 'pyramid' | 'tools';

function goodArticles({ base }: KnowledgeContext, good: KnowledgeGood): readonly GoodArticle[] {
  const { equip } = good;
  const charges = base.content.buildings.some((house) => house.sandstorm?.chargeGood === good.typeId);
  return [
    ...(equip?.category === TOOL_CATEGORY ? (['tools'] as const) : []),
    ...(equip?.thrown === undefined ? [] : (['aim'] as const)),
    ...(equip?.category === BAG_CATEGORY && equip.thrown === undefined ? (['draughts'] as const) : []),
    ...(good.meal === null ? [] : (['food'] as const)),
    ...(good.animalTribe === null ? [] : (['livestock'] as const)),
    ...(charges ? (['pyramid'] as const) : []),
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
        return articleLinks(context, { kind: 'good', id: good.id }, goodArticles(context, good));
      case 'origin':
        return originBlock(good.help);
    }
  };
  const kicker = good.equip === null ? text.kicker.good : text.kicker.equipment;
  const blocks = goodBlocks(good, { cost: rawCostAddsSteps(context.base, good, context.tribe()) });
  return entryPage(goodHead(context, good, kicker), blocks.map(render));
}

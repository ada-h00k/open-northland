import {
  AssistantRecruit,
  assistantGrantedGoods,
  assistantPairGrants,
  assistantWithheldGoods,
  Building,
  Equipment,
  storePriorityGoods,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { goodTypeByContentId } from '../../ai-shared/content-lookup.js';
import { spokenFor } from '../../ai-shared/military/errand.js';
import type { SystemContext } from '../../context.js';
import {
  armorGoodsByProtection,
  houseNationOf,
  isBarracks,
  mayChangeEquipSlot,
} from '../../readviews/index.js';
import { EQUIP_FETCH_UNITS } from '../../settlers/atomics/effects/goods/index.js';
import { equipFetchesHeld } from '../../settlers/drives/equip-fetches.js';
import { type ReachableStock, reachableStock } from '../../settlers/planner/recruit-arming.js';
import { FetchableStock, interactionCell } from '../../settlers/targets/index.js';
import { networkLimitAt } from '../../signposts/index.js';
import { goodsSearchLimitAt } from '../../signposts/reach.js';
import { entityNode } from '../../spatial/nodes.js';
import { keepsStorePriority, stockCapacity } from '../../stores/index.js';
import { seatBarracksOf } from '../base.js';
import { underAttack } from '../strategy/military.js';

/** The misc goods the seat grants its soldiers through the assistant, one slot each as a store holds a
 *  unit. Owner ruling: food, the healing goods, every amulet, the battle draughts, the poison and the thrown
 *  goods go to the soldiers alone, the food always, since with mead or spices it forms a soldier's
 *  provisions. A good the seat's nation never makes only waits for a chest or a captured store. The small
 *  potion is granted with the big one, as the player's healing switch does, so a watched seat's window reads
 *  the switch as on. */
export const SOLDIER_OUTFIT_GOOD_IDS: readonly string[] = [
  'food_simple',
  'potion_heal_big',
  'potion_heal_small',
  'balm_heal',
  'potion_berserker',
  'potion_agility',
  'greek_fire',
  'poison',
  'javelin',
  'throwing_axe',
  'amulet_defense',
  'amulet_strength',
  'amulet_food',
  'amulet_stamina',
  'amulet_crithit',
  'amulet_speed',
  'amulet_wanderer',
  'amulet_frost',
  'amulet_fire',
  'amulet_thunder',
  'desert_cloak',
];

/** The good types of {@link SOLDIER_OUTFIT_GOOD_IDS} that are wearables in this content set. */
export function soldierOutfitGoods(ctx: SystemContext): number[] {
  const goods: number[] = [];
  for (const id of SOLDIER_OUTFIT_GOOD_IDS) {
    const good = goodTypeByContentId(ctx.content, id);
    if (good?.equip !== undefined) goods.push(good.typeId);
  }
  return goods;
}

/**
 * The commands putting the seat's soldier outfit on the assistant until it is there: each outfit good kept
 * for soldiers alone and granted, the limit before the grant so no civilian or worker is dressed in the
 * tick between. The same hand-out a player switches on; the assistant's own pass then dresses the seat's
 * fighters wherever they stand. While it is raided ({@link underAttack}) the seat switches it off: up to half
 * of an army was seen out for draughts, food and shoes while the rest fought.
 */
export function outfitGrantOrders(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const fromCivilians = assistantWithheldGoods(world, player, 'civilians');
  const fromWorkers = assistantWithheldGoods(world, player, 'workers');
  const fromSoldiers = assistantWithheldGoods(world, player, 'soldiers');
  const granted = assistantGrantedGoods(world, player);
  // One unit a man, food included; a hand that played the seat before may have left it at two.
  const pairs = assistantPairGrants(world, player);
  const enabled = !underAttack(world, player);
  for (const goodType of soldierOutfitGoods(ctx)) {
    const soldiersAlone =
      fromCivilians.includes(goodType) && fromWorkers.includes(goodType) && !fromSoldiers.includes(goodType);
    if (!soldiersAlone)
      commands.push({ kind: 'setAssistantGrantAudience', player, goodType, groups: ['soldiers'] });
    if (granted.includes(goodType) !== enabled || pairs.includes(goodType))
      commands.push({ kind: 'setAssistantGrant', player, goodType, enabled, units: 1 });
  }
  return commands;
}

/** The units of a good an errand can draw on. */
export type ReachableStockUnits = Pick<ReachableStock, 'units'>;

/**
 * The stock the seat's arming and dressing errands can fetch: what the stores reachable from its barracks
 * door lend ({@link reachableStock}), the reach its draft judges its classes from; null without a barracks
 * or a map. Errands reach only stores inside the barracks door's signpost network.
 */
export function seatArmsStock(world: World, ctx: SystemContext, player: number): ReachableStock | null {
  const barracks = seatBarracksOf(world, ctx, player);
  return barracks === null ? null : stockReachedFrom(world, ctx, player, barracks);
}

/** The stock the seat's network brings within an errand of `player`'s men about `building` ({@link reachableStock}):
 *  its porters carry it to the door from farther off than a man there searches. Null without a map. */
function stockReachedFrom(
  world: World,
  ctx: SystemContext,
  player: number,
  building: Entity,
): ReachableStock | null {
  const terrain = ctx.terrain;
  if (terrain === undefined) return null;
  const door = interactionCell(world, ctx, terrain, building);
  const reach = networkLimitAt(world, terrain, player, terrain.xOf(door), terrain.yOf(door));
  return reachableStock(world, ctx, terrain, player, reach);
}

/** The stock an errand of `player`'s man standing on `node` can fetch: he searches for goods about his own feet,
 *  a shorter reach than the network he may walk. */
function stockReachedAt(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  node: NodeId,
): ReachableStock {
  const { content } = ctx;
  const reach = goodsSearchLimitAt(world, content, terrain, player, terrain.xOf(node), terrain.yOf(node));
  return reachableStock(world, ctx, terrain, player, reach);
}

/**
 * Hands `player`'s armour out man by man: each call books the man asked for the best protection his own errand can
 * fetch from where he stands ({@link stockReachedAt}) past the units `booked` already, and gives the good, or null
 * when no piece is left within his reach. Costs him the stores holding armour, and nothing while none lends any.
 */
export function armourHandOut(
  world: World,
  ctx: SystemContext,
  player: number,
  booked: Map<number, number>,
): (e: Entity) => number | null {
  const lendable = FetchableStock.of(world, ctx);
  const goods = armorGoodsByProtection(ctx.content);
  return (e) => {
    let stock: ReachableStockUnits | undefined;
    for (let i = 0; i < goods.length; i++) {
      const good = goods[i] as number;
      const promised = booked.get(good) ?? 0;
      if (lendable.lendableUnits(player, good) <= promised) continue;
      stock ??=
        ctx.terrain === undefined
          ? { units: (kind) => lendable.lendableUnits(player, kind) }
          : stockReachedAt(world, ctx, ctx.terrain, player, entityNode(world, ctx.terrain, e));
      if (stock.units(good) <= promised) continue;
      booked.set(good, promised + EQUIP_FETCH_UNITS);
      return good;
    }
    return null;
  };
}

/** Armed soldiers the seat sends for armour per decision. Authored: a few at a time keep most of the band
 *  at the door while it dresses, and at one decision every 60 ticks a stocked village still dresses dozens
 *  of men a game minute. */
export const ARMOUR_FETCHES_PER_DECISION = 3;

/**
 * Equip orders dressing the armed soldiers of `men` whose armour slot is empty, each in the best protection he can
 * still fetch ({@link armourHandOut}), at most {@link ARMOUR_FETCHES_PER_DECISION}.
 * The assistant's recruit arming dresses a man only when his weapon lands, so this is the player's own equip
 * order for the men armed before the armour was made. A man another drive holds or still under an arming
 * booking is left alone; the stock already promised to errands under way is spoken for.
 */
export function armourFetchOrders(
  world: World,
  ctx: SystemContext,
  player: number,
  men: readonly Entity[],
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  let handOut: ((e: Entity) => number | null) | undefined;
  for (const e of men) {
    if (commands.length >= ARMOUR_FETCHES_PER_DECISION) break;
    const eq = world.tryGet(e, Equipment);
    if (eq === undefined || eq.weapon === null || eq.armor !== null) continue;
    if (world.has(e, AssistantRecruit) || spokenFor(world, e)) continue;
    if (!mayChangeEquipSlot(world, e, 'armor')) continue;
    handOut ??= armourHandOut(world, ctx, player, new Map(equipFetchesHeld(world).get(player)));
    const goodType = handOut(e);
    if (goodType !== null) commands.push({ kind: 'equipGood', entity: e, group: 'armor', slot: 0, goodType });
  }
  return commands;
}

/** Mead, and the spices the nations without it carry in its place. */
const BARRACKS_MEAD_GOOD_IDS: readonly string[] = ['mead', 'spice'];
const isAmulet = (id: string): boolean => id.startsWith('amulet_');
/** The amulets the barracks marks, and the potions and battle goods: what the seat grants its soldiers, less
 *  {@link BARRACKS_UNMARKED_GOOD_IDS}. */
const BARRACKS_AMULET_GOOD_IDS: readonly string[] = SOLDIER_OUTFIT_GOOD_IDS.filter(isAmulet);
const BARRACKS_BATTLE_GOOD_IDS: readonly string[] = SOLDIER_OUTFIT_GOOD_IDS.filter((id) => !isAmulet(id));

/** What the barracks leaves off its priority: the low-tier gear (owner ruling), the wooden spear and leather
 *  armour, and food, which its porters would carry off from the stores the homes draw on (authored). */
const BARRACKS_UNMARKED_GOOD_IDS: readonly string[] = ['spear_wooden', 'armor_leather', 'food_simple'];

/**
 * The goods a barracks of `tribe` marks as priority, in the owner's ranking: weapons arming a trade of
 * that tribe, every armour, the potions and battle goods, mead, the amulets, less {@link
 * BARRACKS_UNMARKED_GOOD_IDS}. Owner ruling; the store marks a set, so the ranking orders only the commands.
 */
function barracksPriorityGoods(ctx: SystemContext, tribe: number | undefined): number[] {
  const goods: number[] = [];
  const weapons =
    tribe === undefined ? undefined : contentIndex(ctx.content).weaponByTribeAndGoodType.get(tribe);
  for (const [goodType, weapon] of weapons ?? []) if (weapon.jobType !== undefined) goods.push(goodType);
  goods.push(...armorGoodsByProtection(ctx.content));
  for (const ids of [BARRACKS_BATTLE_GOOD_IDS, BARRACKS_MEAD_GOOD_IDS, BARRACKS_AMULET_GOOD_IDS]) {
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i] as string;
      const good = goodTypeByContentId(ctx.content, id);
      if (good !== undefined) goods.push(good.typeId);
    }
  }
  const unmarked = new Set(
    BARRACKS_UNMARKED_GOOD_IDS.map((id) => goodTypeByContentId(ctx.content, id)?.typeId),
  );
  return goods.filter((good) => !unmarked.has(good));
}

/**
 * The store-priority marks each finished barracks among `owned` still lacks: every good of
 * {@link barracksPriorityGoods} it shelves, so its porters fetch the army's gear from the seat's other
 * stores. The same command a player clicks; a mark already set is never sent again, and a barracks
 * rebuilt or newly finished is a fresh entity without marks. Work is bounded by the seat's buildings.
 */
export function barracksPriorityOrders(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  for (let i = 0; i < owned.length; i++) {
    const barracks = owned[i] as Entity;
    if (!isBarracks(world, ctx, barracks)) continue;
    const house = world.get(barracks, Building);
    if (!keepsStorePriority(ctx.content, house.buildingType)) continue;
    const marked = storePriorityGoods(world, barracks);
    const priorityGoods = barracksPriorityGoods(ctx, houseNationOf(ctx.content, house));
    for (let j = 0; j < priorityGoods.length; j++) {
      const goodType = priorityGoods[j] as number;
      if (marked.includes(goodType) || stockCapacity(world, ctx, barracks, goodType) <= 0) continue;
      commands.push({ kind: 'setStorePriority', building: barracks, goodType, priority: true });
    }
  }
  return commands;
}

import type { Recipe } from '@open-northland/data';
import { ProductionCounters, productionCountOf } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { settlerMeetsNeed } from '../../progression/index.js';
import { emptyNeedSubject, needSubjectInto } from '../../progression/need-subject.js';

/**
 * The products of `recipes` this operator may craft, in rotation order: every product whose
 * {@link ProductionCounters} counter is at least one, in recipe order, narrowed to what the operator has
 * earned. Observed: a `needforgood` XP threshold locks a ware until the operator's repeats clear it. When
 * every live product is still locked, the pool degrades to every earned product, stopped ones included,
 * rather than stalling a staffed workshop; with every counter at `0` it is empty and the operator starts
 * nothing.
 */
export function craftablePool(
  world: World,
  ctx: SystemContext,
  operator: Entity,
  recipes: ReadonlyMap<number, Recipe>,
): readonly number[] {
  const pool: number[] = [];
  craftablePoolInto(world, ctx, operator, recipes, pool);
  return pool;
}

/**
 * {@link craftablePool} written over the head of `out`, returning its size; the entries past it are
 * stale. A per-tick caller reuses one list this way, since an emptied array drops its storage.
 */
export function craftablePoolInto(
  world: World,
  ctx: SystemContext,
  operator: Entity,
  recipes: ReadonlyMap<number, Recipe>,
  out: number[],
): number {
  const subject = needSubjectInto(world, operator, subjectScratch);
  const selection = world.tryGet(operator, ProductionCounters);
  const goods = productsOfRecipes(recipes);
  let size = 0;
  let lockedLive = false;
  for (let i = 0; i < goods.length; i++) {
    const good = goods[i] as number;
    if (productionCountOf(selection, good) <= 0) continue;
    if (settlerMeetsNeed(world, ctx, subject, 'good', good)) out[size++] = good;
    else lockedLive = true;
  }
  if (size > 0 || !lockedLive) return size;
  for (let i = 0; i < goods.length; i++) {
    const good = goods[i] as number;
    if (settlerMeetsNeed(world, ctx, subject, 'good', good)) out[size++] = good;
  }
  return size;
}

/** The products of `recipes` in recipe order, listed once per content recipe map, which never changes
 *  after load: walking the map's key iterator would allocate a step result per product per operator per
 *  tick. */
function productsOfRecipes(recipes: ReadonlyMap<number, Recipe>): readonly number[] {
  const held = productsByRecipes.get(recipes);
  if (held !== undefined) return held;
  const goods = [...recipes.keys()];
  productsByRecipes.set(recipes, goods);
  return goods;
}

const productsByRecipes = new WeakMap<ReadonlyMap<number, Recipe>, readonly number[]>();

/** The operator {@link craftablePoolInto} is asking for, read by its gates and by nothing after it. */
const subjectScratch = emptyNeedSubject();

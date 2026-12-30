import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import type { Entity, Simulation } from '@open-northland/sim';
import { cellAnchorNode, components, systems } from '@open-northland/sim';
import {
  CIVILIAN,
  placeBuiltSandboxBuilding,
  placeSandboxBuilding,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

const MAP_W = 26;
const MAP_H = 20;

/** The smallest home tier (`logichomesize` 3) with room for the couple plus their newborn. */
const HOME_REF = 'home_level_02';
const HOME = { x: 18, y: 5 } as const;
/** A home of two couples with no food in its larder and crockery in use, which pays for both children. */
const SHARED_HOME = { x: 18, y: 13 } as const;
const SHARED_HOME_ENTITY = 5 as Entity;
const SHARED_COUPLES = [
  { wife: { x: 13, y: 15 }, husband: { x: 15, y: 16 }, child: 'female' },
  { wife: { x: 11, y: 14 }, husband: { x: 14, y: 17 }, child: 'male' },
] as const;
/** A predicted id: `build` creates entities 1..9 directly and the enqueued `placeBuilding` adds entity
 *  10 on tick 0, while `assignHouse` must name the home before tick 0 runs. */
const HOME_ENTITY = 10 as Entity;

const WIFE = { x: 14, y: 5 } as const;
const HUSBAND = { x: 15, y: 7 } as const;
/** Far enough apart that the walk-together reads on screen. */
const BRIDE = { x: 3, y: 3 } as const;
const GROOM = { x: 9, y: 3 } as const;
/** Exactly the food a child costs so small a settlement. */
const FOOD_PILE = { x: 11, y: 8, amount: 1 } as const;

/** Walks, the food round-trip and the 180-tick hearts phase leave the newborn time to turn child. */
const RUN_TICKS = systems.CHILD_AGE_TICKS + 1000;
const INITIAL_ZOOM = 1.1;

const {
  Age,
  Building,
  ChildOrder,
  Female,
  HomeQuality,
  MakingLove,
  Marriage,
  Residence,
  Settler,
  Stockpile,
} = components;

/** Resolved by slug: real content and the sandbox catalog give `food_simple` different typeIds (16 and
 *  116), so a hardcoded id would silently no-op one of the two. */
function foodGoodType(sim: Simulation): number {
  const good = sim.content.goods.find((g) => g.id === 'food_simple');
  if (good === undefined) throw new Error('family scene: content has no food_simple good');
  return good.typeId;
}

/** What a piece of crockery is worth to a home, in the content the scene runs on. */
function crockeryOf(sim: Simulation) {
  const use = sim.content.goods.find((g) => g.id === 'crockery')?.homeQuality;
  if (use?.effect !== 'cooking') throw new Error('family scene: content has no crockery');
  return use;
}

/** The children living in `home`. */
const childrenIn = (sim: Simulation, home: Entity): readonly Entity[] =>
  [...sim.world.query(Age, Settler)].filter((e) => sim.world.tryGet(e, Residence)?.home === home);

function homeFoodUnits(sim: Simulation, home: Entity): number {
  const stock = sim.world.get(home, Stockpile).amounts;
  let total = 0;
  for (const good of sim.content.goods) {
    if (good.id.startsWith('food_')) total += stock.get(good.typeId) ?? 0;
  }
  return total;
}

/** Two settlers married already, so a `makeChild` order validates on tick 0; returns the wife. */
function marriedCouple(
  sim: Simulation,
  at: { readonly x: number; readonly y: number },
  husbandAt: { readonly x: number; readonly y: number },
): Entity {
  const wife = spawnSettlerDirect(sim, CIVILIAN.woman, at.x, at.y);
  const husband = spawnSettlerDirect(sim, JOB_CIVILIST, husbandAt.x, husbandAt.y);
  sim.world.add(wife, Marriage, { spouse: husband, child: null });
  sim.world.add(husband, Marriage, { spouse: wife, child: null });
  return wife;
}

function build(sim: Simulation): void {
  const wife = marriedCouple(sim, WIFE, HUSBAND);

  const bride = spawnSettlerDirect(sim, CIVILIAN.woman, BRIDE.x, BRIDE.y);
  spawnSettlerDirect(sim, JOB_CIVILIST, GROOM.x, GROOM.y);

  const shared = placeBuiltSandboxBuilding(sim, HOME_REF, SHARED_HOME.x, SHARED_HOME.y);
  sim.world.add(shared, HomeQuality, { cooking: crockeryOf(sim).deliveryValue, lodging: 0, piety: 0 });
  for (const { wife: at, husband, child } of SHARED_COUPLES) {
    const mother = marriedCouple(sim, at, husband);
    sim.enqueueSetup({ kind: 'assignHouse', entity: mother, house: shared });
    sim.enqueueSetup({ kind: 'makeChild', entity: mother, child });
  }

  placeSandboxBuilding(sim, HOME_REF, HOME.x, HOME.y);
  const pile = cellAnchorNode(FOOD_PILE.x, FOOD_PILE.y);
  sim.enqueueSetup({
    kind: 'dropGood',
    good: foodGoodType(sim),
    x: pile.hx,
    y: pile.hy,
    amount: FOOD_PILE.amount,
  });
  sim.enqueueSetup({ kind: 'marry', entity: bride });
  sim.enqueueSetup({ kind: 'assignHouse', entity: wife, house: HOME_ENTITY });
  sim.enqueueSetup({ kind: 'makeChild', entity: wife, child: 'female' });
}

export const familyScene: SceneDefinition = {
  id: 'family',
  seed: 12,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  checks: [
    {
      label: 'the predicted home entity is the placed home (the assignHouse order named the right id)',
      predicate: (sim) =>
        sim.world.has(HOME_ENTITY, Building) &&
        sim.world.tryGet(HOME_ENTITY, Residence) === undefined &&
        sim.world.has(HOME_ENTITY, Stockpile),
    },
    {
      label: 'the marry order wed the single pair - mirrored lifelong Marriages, no lingering wedding',
      predicate: (sim) => {
        const married: Entity[] = [];
        for (const e of sim.world.query(Marriage, Settler)) married.push(e);
        if (married.length !== 2 * (SHARED_COUPLES.length + 2)) return false; // the pre-married ones + the wed one
        for (const e of married) {
          const m = sim.world.get(e, Marriage);
          if (sim.world.get(m.spouse, Marriage).spouse !== e) return false;
        }
        return true;
      },
    },
    {
      label: 'a daughter was born and grew to a child by the end of the run, living in the home',
      predicate: (sim) => {
        // She is born around tick 520, so the run ends past her CHILD_AGE_TICKS and short of her
        // ADULT_AGE_TICKS.
        const [daughter, ...others] = childrenIn(sim, HOME_ENTITY);
        return (
          daughter !== undefined &&
          others.length === 0 &&
          systems.stageOf(sim.world, daughter) === 'child' &&
          sim.world.has(daughter, Female)
        );
      },
    },
    {
      label: 'the two couples of the shared home made their children at the same time',
      predicate: (sim) => {
        const ages = childrenIn(sim, SHARED_HOME_ENTITY).map((e) =>
          systems.ageTicksAt(sim.world.get(e, Age), sim.tick),
        );
        const inTurn = systems.makeLoveDuration(sim.content, VIKING);
        return ages.length === SHARED_COUPLES.length && Math.max(...ages) - Math.min(...ages) < inTurn;
      },
    },
    {
      label: 'each child of the shared home took a use of crockery and no food',
      predicate: (sim) => {
        const { deliveryValue, useCost } = crockeryOf(sim);
        return (
          sim.world.get(SHARED_HOME_ENTITY, HomeQuality).cooking ===
          deliveryValue - SHARED_COUPLES.length * useCost
        );
      },
    },
    {
      label: 'the child cost was consumed and the order completed (no hearts or order left)',
      predicate: (sim) => {
        if (homeFoodUnits(sim, HOME_ENTITY) !== 0) return false;
        for (const _e of sim.world.query(MakingLove)) return false;
        for (const _e of sim.world.query(ChildOrder)) return false;
        return true;
      },
    },
  ],
};

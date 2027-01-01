import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BUILDING_BAKERY, BUILDING_HEADQUARTERS } from '@open-northland/content/catalog/ids/index';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import { needAtPct, type PackedUnit, provisionsOf } from '../staging.js';
import type { SceneDefinition } from '../types.js';

/**
 * A soldier's provisions: one place of his bag for two pieces of food, mead and spices, each used up by
 * itself. With the Assistant's food at two pieces and its mead switch on, three soldiers fetch two loaves each
 * off the bakery's shelf and mead from the headquarters. A fourth, with one piece of food and opened mead,
 * fetches the second piece. A hungry fifth goes to the headquarters for a cake and keeps his provisions. A
 * last one marches east, out of reach of any cake, and eats one piece of food on the road with a pinch of
 * spices.
 */

const MAP_W = 64;
const MAP_H = 18;
const HQ_AT = { x: 18, y: 6 } as const;
const BAKERY_AT = { x: 13, y: 10 } as const;
const SQUAD = [
  { x: 5, y: 2 },
  { x: 5, y: 4 },
  { x: 5, y: 6 },
] as const;
/** The soldier with one piece of food and opened mead. */
const SHORT_AT = { x: 5, y: 9 } as const;
const CAKE_EATER_AT = { x: 12, y: 15 } as const;
const WALKER_ROW = 12;
/** The walker sets out more than a cake's reach east of the headquarters. */
const FROM_X = 42;
const TO_X = 60;
const MEALS = 2;
const HALF_DRUNK_PCT = 50;
const CAKES = 1;
/** Percent of Energy the cake eater starts with, under the level a man looks for a meal at. */
const HUNGRY_ENERGY_PCT = 15;
/** Need reserve units short of the drive level the walker starts at: a few steps of walking first. */
const WALKER_UNITS_TO_DRIVE = 60;
const RUN_TICKS = 1500;
const INITIAL_ZOOM = 0.5;
const UNUSED = fx.fromInt(0);

const { Equipment, Position, Settler, SettlerNeeds, setStockAmount, unitsAt, writeEquipSlot } = components;

/** A soldier at cell (x, y), his Energy and Stamina full, with provisions of `units` in his bag if any. */
function soldier(
  sim: Simulation,
  { x, y }: { readonly x: number; readonly y: number },
  units: readonly PackedUnit[] = [],
): Entity {
  const e = spawnSandboxSettlerDirect(sim, ARMED.shortSword, x, y, HUMAN_PLAYER);
  if (units.length > 0) writeEquipSlot(sim.world, e, 'misc', 0, provisionsOf(sim, units));
  const needs = systems.mutNeeds(sim.world, e, sim.tick);
  needs.hunger = UNUSED;
  needs.fatigue = UNUSED;
  return e;
}

function build(sim: Simulation): void {
  const hq = placeBuiltSandboxBuilding(sim, BUILDING_HEADQUARTERS, HQ_AT.x, HQ_AT.y);
  // The only food in reach lies in the bakery under its own name, which the bag takes as plain food.
  const bakery = placeBuiltSandboxBuilding(sim, BUILDING_BAKERY, BAKERY_AT.x, BAKERY_AT.y);
  setStockAmount(sim.world, bakery, goodBySlug(sim, 'bread'), SQUAD.length * MEALS + 1);
  // One to each of the squad; the rest carry mead of their own but the walker, who is out of reach.
  setStockAmount(sim.world, hq, goodBySlug(sim, 'mead'), SQUAD.length);
  setStockAmount(sim.world, hq, goodBySlug(sim, 'candy'), CAKES);
  for (const at of SQUAD) soldier(sim, at);
  soldier(sim, SHORT_AT, [['food_simple'], ['mead', HALF_DRUNK_PCT]]);
  const cakeEater = soldier(sim, CAKE_EATER_AT, [['food_simple'], ['food_simple'], ['spice'], ['mead']]);
  systems.mutNeeds(sim.world, cakeEater, sim.tick).hunger = needAtPct(HUNGRY_ENERGY_PCT);

  const grants = [
    { slug: 'food_simple', units: MEALS },
    { slug: 'mead', units: 1 },
  ];
  for (const { slug, units } of grants) {
    sim.enqueueSetup({
      kind: 'setAssistantGrant',
      player: HUMAN_PLAYER,
      goodType: goodBySlug(sim, slug),
      enabled: true,
      units,
    });
  }

  const walker = soldier(sim, { x: FROM_X, y: WALKER_ROW }, [['food_simple'], ['food_simple'], ['spice']]);
  systems.mutNeeds(sim.world, walker, sim.tick).hunger = fx.div(
    fx.fromInt(systems.NEED_RESERVE_UNITS - systems.NEED_DRIVE_UNITS - WALKER_UNITS_TO_DRIVE),
    fx.fromInt(systems.NEED_RESERVE_UNITS),
  );
  const goal = cellAnchorNode(TO_X, WALKER_ROW);
  sim.enqueueSetup({ kind: 'moveUnit', entity: walker, x: goal.hx, y: goal.hy });
}

/** The soldiers who stand on `row`. */
function onRow(sim: Simulation, row: number): Entity[] {
  return [...sim.world.query(Settler, Position)].filter(
    (e) => fx.toInt(sim.world.get(e, Position).y) === row,
  );
}

/** Whether `e`'s bag holds provisions alone, with units of exactly the goods `slugs` in them. */
function packs(sim: Simulation, e: Entity | undefined, slugs: readonly string[]): boolean {
  const places = (e === undefined ? [] : (sim.world.tryGet(e, Equipment)?.misc ?? [])).flatMap(
    (slot) => slot ?? [],
  );
  const held = places.flatMap(unitsAt).map((unit) => unit.goodType);
  const wanted = slugs.map((slug) => goodBySlug(sim, slug));
  const countOf = (goods: readonly number[], good: number): number => goods.filter((g) => g === good).length;
  return (
    places.length === 1 &&
    places[0]?.goodType === goodBySlug(sim, 'provisions') &&
    held.length === wanted.length &&
    wanted.every((good) => countOf(held, good) === countOf(wanted, good))
  );
}

/** Whether the unit of `slug` in `e`'s bag is part-used. */
const isOpened = (sim: Simulation, e: Entity | undefined, slug: string): boolean =>
  e !== undefined &&
  (sim.world.tryGet(e, Equipment)?.misc ?? [])
    .flatMap((slot) => (slot === null ? [] : unitsAt(slot)))
    .some((unit) => unit.goodType === goodBySlug(sim, slug) && unit.degreeOfUse > UNUSED);

const isFed = (sim: Simulation, e: Entity): boolean =>
  systems.needLevel(sim.world.get(e, SettlerNeeds), 'hunger', sim.tick) < systems.NEED_DRIVE_THRESHOLD;

export const soldierProvisionsScene: SceneDefinition = {
  id: 'soldier-provisions',
  seed: 11,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  needs: true,
  checks: [
    {
      label: 'every soldier of the squad packed two pieces of food and mead into one place',
      predicate: (sim) =>
        SQUAD.every(({ y }) => packs(sim, onRow(sim, y)[0], ['food_simple', 'food_simple', 'mead'])),
    },
    {
      label: 'the soldier short of food fetched the second piece and kept his opened mead',
      predicate: (sim) => {
        const [short] = onRow(sim, SHORT_AT.y);
        return packs(sim, short, ['food_simple', 'food_simple', 'mead']) && isOpened(sim, short, 'mead');
      },
    },
    {
      label: 'the hungry soldier ate the cake and kept his provisions',
      predicate: (sim) => {
        const cake = goodBySlug(sim, 'candy');
        const left = [...sim.world.query(components.Stockpile)].some(
          (store) => (sim.world.get(store, components.Stockpile).amounts.get(cake) ?? 0) > 0,
        );
        return (
          !left &&
          [...sim.world.query(Settler, Equipment)].some(
            (e) => isFed(sim, e) && packs(sim, e, ['food_simple', 'food_simple', 'mead', 'spice']),
          )
        );
      },
    },
    {
      label: 'the walker ate one piece of food on the road with a pinch of spices and reached his goal',
      predicate: (sim) => {
        const [walker] = onRow(sim, WALKER_ROW);
        return (
          walker !== undefined &&
          isFed(sim, walker) &&
          packs(sim, walker, ['food_simple', 'spice']) &&
          isOpened(sim, walker, 'spice') &&
          fx.toInt(sim.world.get(walker, Position).x) === TO_X
        );
      },
    },
  ],
};

import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { VEHICLE_CATAPULT } from '@open-northland/content/catalog/ids/index';
import { JOB_BUILDER, JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import { components, type Simulation } from '@open-northland/sim';
import { ARMED, spawnVehicleDirect } from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';
import { type Rank, spawnRanks } from './group-panel.js';

const MAP_W = 36;
const MAP_H = 36;
const ZOOM = 0.8;
const COMPANY_Y = 6;
const COMPANY_ABREAST = 4;
const ARMY_Y = 17;
const ARMY_ABREAST = 12;

/** A good to use up in every misc slot, the most a bag holds. */
const FULL_BAG = ['provisions', 'potion_heal_big', 'potion_bark_skin', 'balm_heal'] as const;

/** Companies apart from each other, so a box takes one, a few or, with the army south of them, more than
 *  the roster shows at its middle size. */
const RANKS: readonly Rank[] = [
  {
    who: ARMED.shortBow,
    count: 8,
    x: 4,
    y: COMPANY_Y,
    width: COMPANY_ABREAST,
    armor: 'armor_leather',
    bags: [['provisions'], ['provisions', 'potion_heal_big'], ['greek_fire', 'mead', 'balm_heal'], FULL_BAG],
  },
  {
    who: ARMED.longSword,
    count: 16,
    x: 10,
    y: COMPANY_Y,
    width: COMPANY_ABREAST,
    armor: 'armor_chain',
    bags: [
      ['amulet_strength', 'mead'],
      ['food_simple'],
      ['potion_berserker', 'balm_heal'],
      [],
      ['throwing_axe', 'poison', 'spice'],
    ],
  },
  {
    who: ARMED.ironSpear,
    count: 16,
    x: 16,
    y: COMPANY_Y,
    width: COMPANY_ABREAST,
    bags: [['javelin', 'mead'], [], ['provisions', 'provisions', 'potion_heal_big']],
  },
  {
    who: JOB_BUILDER,
    count: 4,
    x: 22,
    y: COMPANY_Y,
    width: COMPANY_ABREAST,
    bags: [['parchment'], ['parchment', 'spice'], ['mead'], []],
  },
  {
    who: JOB_CIVILIST,
    count: 4,
    x: 22,
    y: COMPANY_Y + 4,
    width: COMPANY_ABREAST,
    bags: [['spice'], ['beer', 'spice', 'parchment'], [], ['mead', 'mead']],
  },
  {
    who: ARMED.longBow,
    count: 60,
    x: 8,
    y: ARMY_Y,
    width: ARMY_ABREAST,
    bags: [FULL_BAG, ['provisions'], [], ['greek_fire', 'provisions']],
  },
];
const CATAPULTS = [
  { x: 23, y: 18 },
  { x: 23, y: 23 },
] as const;

const SETTLERS = RANKS.reduce((sum, rank) => sum + rank.count, 0);

function build(sim: Simulation): void {
  spawnRanks(sim, RANKS);
  for (const at of CATAPULTS) spawnVehicleDirect(sim, VEHICLE_CATAPULT, at.x, at.y);
}

/** UI acceptance arrangement, not a reconstruction of an original map. */
export const groupBagsScene: SceneDefinition = {
  id: 'group-bags',
  seed: 23,
  terrain: grassTerrain(MAP_W, MAP_H),
  needs: true,
  initialZoom: ZOOM,
  build,
  runTicks: 20,
  checks: [
    {
      label: 'the companies and the army stand, some with every misc slot taken',
      predicate: (sim) => {
        const settlers = [...sim.world.query(components.Settler)];
        return (
          settlers.length === SETTLERS &&
          settlers.some((e) => sim.world.tryGet(e, components.Equipment)?.misc.every((slot) => slot !== null))
        );
      },
    },
  ],
};

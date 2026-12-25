import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { SARACEN } from '@open-northland/content/catalog/civilizations';
import { BUILDING_HEADQUARTERS, BUILDING_JOINERY_01 } from '@open-northland/content/catalog/ids/index';
import { JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import { components, type Entity, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { placeBuiltSandboxBuilding, spawnSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * A Saracen settlement the computer runs in the watcher's own colours, so its bazaar's panel is open to read:
 * it posts the crew, sells the leather and wool its stores overflow with and buys the clay
 * and stone it is out of. Only the extracted content has the bazaar; the committed catalogue shows the settlement alone.
 */

const MAP_W = 48;
const MAP_H = 34;
const HEADQUARTERS_AT = { x: 14, y: 14 } as const;
const JOINERY_AT = { x: 12, y: 24 } as const;
const BAZAAR_AT = { x: 28, y: 14 } as const;
/** Good slug -> units the headquarters starts with: leather and wool far past what the computer keeps, and no clay
 *  or stone for its next house. */
const STORED = [
  ['leather', 90],
  ['wool', 90],
  ['wood', 90],
  ['food_simple', 90],
] as const;
const SOLD = ['leather', 'wool'] as const;
const BOUGHT = ['mud', 'stone'] as const;
/** Men enough for the crew's last posts, which the computer fills out of spare ones. */
const MEN = 30;
const MEN_PER_ROW = 10;
const MEN_FROM = { x: 18, y: 20 } as const;
/** About eight minutes of trade. */
const RUN_TICKS = 6000;

const { Building, marketDealsOf, setStockAmount, Stockpile } = components;

function marketTypeOf(sim: Simulation): number | undefined {
  return sim.content.buildings.find((type) => type.market !== undefined)?.typeId;
}

function build(sim: Simulation): void {
  const seat = { tribe: SARACEN };
  const base = placeBuiltSandboxBuilding(
    sim,
    BUILDING_HEADQUARTERS,
    HEADQUARTERS_AT.x,
    HEADQUARTERS_AT.y,
    HUMAN_PLAYER,
    seat,
  );
  for (const [slug, units] of STORED) setStockAmount(sim.world, base, goodBySlug(sim, slug), units);
  placeBuiltSandboxBuilding(sim, BUILDING_JOINERY_01, JOINERY_AT.x, JOINERY_AT.y, HUMAN_PLAYER, seat);
  const market = marketTypeOf(sim);
  if (market !== undefined)
    placeBuiltSandboxBuilding(sim, market, BAZAAR_AT.x, BAZAAR_AT.y, HUMAN_PLAYER, seat);
  for (let i = 0; i < MEN; i++)
    spawnSettlerDirect(
      sim,
      JOB_CIVILIST,
      MEN_FROM.x + (i % MEN_PER_ROW),
      MEN_FROM.y + Math.floor(i / MEN_PER_ROW),
      HUMAN_PLAYER,
      SARACEN,
    );
  // The workforce alone: the settlement stands, and new building sites would take the men off the market.
  sim.enqueueSetup({
    kind: 'setAiControl',
    player: HUMAN_PLAYER,
    enabled: true,
    mapAiEnabled: false,
    modules: {
      collectResources: true,
      guideBuild: false,
      homeExpansion: false,
      houseBuild: false,
      houseUpgrade: false,
      military: false,
      roadBuild: false,
    },
  });
}

/** Whether the bazaar sells the goods the settlement has too much of alone and has bought clay or stone. */
function trades(sim: Simulation, market: number): boolean {
  const sold = SOLD.map((slug) => goodBySlug(sim, slug));
  const bought = BOUGHT.map((slug) => goodBySlug(sim, slug));
  const houses = [...(sim.world.query(Building, Stockpile) as Iterable<Entity>)];
  const bazaar = houses.find((house) => sim.world.get(house, Building).buildingType === market);
  if (bazaar === undefined) return false;
  const onSale = marketDealsOf(sim.world, bazaar).filter(({ deal }) => deal === 'sell');
  return (
    onSale.length === SOLD.length &&
    onSale.every(({ goodType }) => sold.includes(goodType)) &&
    houses.some((house) =>
      bought.some((good) => (sim.world.get(house, Stockpile).amounts.get(good) ?? 0) > 0),
    )
  );
}

export const bazaarComputerScene: SceneDefinition = {
  id: 'bazaar-computer',
  seed: 43,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  graphicTribes: [VIKING, SARACEN],
  initialZoom: 0.9,
  needs: true,
  progression: false,
  runTicks: RUN_TICKS,
  checks: [
    {
      label:
        'the computer sells leather and wool at its bazaar, where the content has one, and buys clay and stone',
      predicate: (sim) => {
        const market = marketTypeOf(sim);
        return market === undefined || trades(sim, market);
      },
    },
  ],
};

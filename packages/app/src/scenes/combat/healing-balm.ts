import { grassTerrain } from '@open-northland/content/catalog/buildings';
import type { Entity, Simulation } from '@open-northland/sim';
import { components, fx, TICKS_PER_SECOND } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, keptWeapon, spawnSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

const { Equipment, Health, MISC_EQUIP_SLOTS } = components;

const MAP_W = 24;
const MAP_H = 14;
const ROW_SIZE = 4;
const FIRST_X = 6;
const SPACING = 3;
/** The north row carries a balm each, the south row nothing; both start equally wounded. */
const BALM_ROW_Y = 5;
const BARE_ROW_Y = 9;
const WOUNDED_PCT = 30;
const RUN_SECONDS = 30;
const PERCENT = 100;

function woundedRow(sim: Simulation, y: number, balm: boolean): void {
  for (let i = 0; i < ROW_SIZE; i++) {
    const e = spawnSettlerDirect(sim, ARMED.shortSword, FIRST_X + i * SPACING, y, HUMAN_PLAYER);
    const misc = Array.from({ length: MISC_EQUIP_SLOTS }, (_, slot) =>
      balm && slot === 0 ? { goodType: goodBySlug(sim, 'balm_heal'), degreeOfUse: fx.fromInt(0) } : null,
    );
    sim.world.add(e, Equipment, { boots: null, tool: null, weapon: keptWeapon(sim, e), armor: null, misc });
    sim.enqueueSetup({ kind: 'debugSetHealth', target: e, percent: WOUNDED_PCT });
  }
}

function build(sim: Simulation): void {
  woundedRow(sim, BALM_ROW_Y, true);
  woundedRow(sim, BARE_ROW_Y, false);
}

/** The swordsmen that carry a balm, or those that carry none. */
function row(sim: Simulation, balm: boolean): Entity[] {
  return [...sim.world.query(Equipment, Health)].filter(
    (e) => (sim.world.get(e, Equipment).misc[0] !== null) === balm,
  );
}

const hitpoints = (sim: Simulation, e: Entity): number => sim.world.get(e, Health).hitpoints;

/** What a balm gives a bearer of `e`'s pool over the scene's run. */
function balmShare(sim: Simulation, e: Entity): number {
  const mend = sim.content.goods.find((good) => good.id === 'balm_heal')?.equip?.mend;
  if (mend === undefined) return 0;
  return Math.floor(
    (sim.world.get(e, Health).max * mend.healthMaxPct * RUN_SECONDS) / (PERCENT * mend.seconds),
  );
}

export const healingBalmScene: SceneDefinition = {
  id: 'healing-balm',
  seed: 5,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_SECONDS * TICKS_PER_SECOND,
  checks: [
    {
      label: 'every wounded balm bearer opened his balm',
      predicate: (sim) => {
        const bearers = row(sim, true);
        return (
          bearers.length === ROW_SIZE &&
          bearers.every((e) => (sim.world.get(e, Equipment).misc[0]?.degreeOfUse ?? 0) > 0)
        );
      },
    },
    {
      label: 'the balm row healed ahead of the bare row by what the balm gave in that time',
      predicate: (sim) => {
        const bare = Math.max(...row(sim, false).map((e) => hitpoints(sim, e)));
        return row(sim, true).every((e) => {
          const ahead = hitpoints(sim, e) - bare;
          const share = balmShare(sim, e);
          // The first share lands on the beat after the wound, so the run may hold one second less.
          return share > 0 && ahead <= share && ahead >= share - Math.ceil(share / RUN_SECONDS) - 1;
        });
      },
    },
  ],
};

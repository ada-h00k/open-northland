import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { EconomicArchetype } from '../../../../src/components/index.js';
import { contentIndex } from '../../../../src/core/content-index.js';
import { ownedBuildings } from '../../../../src/systems/ai-shared/seat-roster.js';
import { AI_PROFILES } from '../../../../src/systems/computer-player/difficulty.js';
import { DEFAULT_BUILD_ORDER } from '../../../../src/systems/computer-player/index.js';
import { buildingStaffing } from '../../../../src/systems/computer-player/workforce/staffing-plan.js';
import { fullCrew } from '../../../../src/systems/computer-player/workforce/staffing-rows.js';
import { SeatSupply } from '../../../../src/systems/computer-player/workforce/supply.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import {
  aiSim,
  ctxOf,
  entityOfBuilding,
  FARM_TYPE,
  HQ_Y,
  JOINERY_TYPE,
  MILL_TYPE,
  MILLER,
  placeHq,
  SEAT,
  seatEconomy,
  VIKING,
} from '../support.js';

/** A free fixture slot for the small ship. */
const SHIP_SMALL = 28;
/** The fixture's iron tool. */
const IRON_TOOL = 7;

/** The plan and the full crew of the seat's `joineryId`, the small ship and the iron tool gated behind a trade
 *  nobody holds where `unearned`. */
function joinerySeat(
  archetype: EconomicArchetype,
  unearned: boolean,
  nation = 'viking',
  joineryId = 'work_joinery_01',
) {
  const base = aiContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      goods: [...base.goods, { typeId: SHIP_SMALL, id: 'ship_small', weight: 1 }],
      buildings: base.buildings.map((b) => (b.typeId === JOINERY_TYPE ? { ...b, id: joineryId } : b)),
      tribes: base.tribes.map((t) =>
        t.typeId !== VIKING || !unearned
          ? t
          : {
              ...t,
              id: nation,
              jobEnables: [
                ...t.jobEnables,
                ...[SHIP_SMALL, IRON_TOOL].map((targetId) => ({
                  jobType: MILLER,
                  kind: 'good' as const,
                  targetId,
                })),
              ],
            },
      ),
    }),
  );
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, JOINERY_TYPE, VIKING),
    x: 40,
    y: HQ_Y,
    owner: SEAT,
  });
  seatEconomy(sim, archetype);
  sim.step();
  const ctx = { ...ctxOf(sim), content };
  const owned = ownedBuildings(sim.world, SEAT);
  const supply = SeatSupply.of(sim.world, ctx, SEAT, owned, DEFAULT_BUILD_ORDER);
  const seat = { player: SEAT, owned, supply, profile: AI_PROFILES.hard };
  const type = contentIndex(content).buildings.get(JOINERY_TYPE);
  if (type === undefined) throw new Error('setup: no joinery type');
  const joinery = entityOfBuilding(sim, JOINERY_TYPE);
  const plan = buildingStaffing(sim.world, ctx, seat, joinery, type, { operators: 1, carriers: 0 });
  return { plan, crew: fullCrew(sim.world, ctx, SEAT, type) };
}

const joineryPlan = (...seat: Parameters<typeof joinerySeat>) => joinerySeat(...seat).plan;

/** The grain farm's planned farmers on a seat of `nation` with no grain in store. */
function farmerPlan(nation: string, millStands: boolean) {
  const base = aiContent();
  const content = parseContentSet({
    ...base,
    tribes: base.tribes.map((t) => (t.typeId === VIKING ? { ...t, id: nation } : t)),
  });
  const sim = aiSim(1, content);
  placeHq(sim);
  const place = (kind: number, x: number) =>
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, kind, VIKING), x, y: HQ_Y, owner: SEAT });
  place(FARM_TYPE, 40);
  if (millStands) place(MILL_TYPE, 50);
  sim.step();
  const ctx = { ...ctxOf(sim), content };
  const owned = ownedBuildings(sim.world, SEAT);
  const supply = SeatSupply.of(sim.world, ctx, SEAT, owned, DEFAULT_BUILD_ORDER);
  const seat = { player: SEAT, owned, supply, profile: AI_PROFILES.hard };
  const type = contentIndex(content).buildings.get(FARM_TYPE);
  if (type === undefined) throw new Error('setup: no farm type');
  const farm = entityOfBuilding(sim, FARM_TYPE);
  return buildingStaffing(sim.world, ctx, seat, farm, type, { operators: 1, carriers: 0 });
}

describe('buildingStaffing', () => {
  it('makes the second farmer a first post once the mill stands, on a nation with food hands first', () => {
    expect(farmerPlan('byzantine', true)?.operatorMin).toBe(2);
    expect(farmerPlan('byzantine', false)?.operatorMin).toBe(1);
    expect(farmerPlan('viking', true)?.operatorMin).toBe(1);
  });

  it('runs one fed joiner on an island seat until he earns the small ship, and no other seat', () => {
    expect(joineryPlan('islands', true)).toMatchObject({ operatorTarget: 1, carrierMin: 1 });
    expect(joineryPlan('islands', false)?.operatorTarget).toBeGreaterThan(1);
    expect(joineryPlan('standard', true)?.operatorTarget).toBeGreaterThan(1);
  });

  it('feeds the lower joinery by a porter until the iron tool ends its work', () => {
    expect(joineryPlan('standard', true, 'viking', 'work_joinery_00')?.carrierMin).toBe(1);
    expect(joineryPlan('standard', false, 'viking', 'work_joinery_00')).toMatchObject({
      carrierMin: 0,
      carrierTarget: 0,
    });
  });

  it('runs one fed joiner on a Byzantine seat until he may build its catapults', () => {
    const joinery = joinerySeat('standard', true, 'byzantine');
    expect(joinery.plan).toMatchObject({ operatorTarget: 1, carrierMin: 1 });
    expect(joinery.crew).toBe(1); // so his joinery counts as crewed where a second one waits for it
    expect(joinerySeat('standard', true).crew).toBeGreaterThan(1);
  });
});

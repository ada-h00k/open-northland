import type { ContentSet, SandstormPower } from '@open-northland/data';
import { expect, it } from 'vitest';
import {
  addPerson,
  Building,
  Engagement,
  FOG_MODE,
  Health,
  Owner,
  Position,
  Sandstorm,
  Stockpile,
  StormCharge,
  setDiplomacyStance,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx, ONE, Simulation } from '../../../../src/index.js';
import { positionOfNode } from '../../../../src/nav/halfcell.js';
import {
  STORM_BATTLE_FOES,
  STORM_BATTLE_MEN,
  STORM_MOST_ODDS,
  stormCallOrders,
} from '../../../../src/systems/computer-player/military/storm-call.js';
import type { SystemContext } from '../../../../src/systems/context.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { testContent } from '../../../fixtures/content.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import { ctxOf } from '../support.js';

const VIKING = 1;
const SOLDIER = 31;
const SAWMILL = 2;
const PLANK = 2;
const SEAT = 2;
const RIVAL = 1;
const ROW = 8;
/** Where the two sides fight, the seat's men on it and its enemies beside them. */
const BATTLE = 60;
const POWER: SandstormPower = {
  chargeGood: PLANK,
  chargeFull: 10,
  radius: 40,
  coreRadius: 20,
  callRadius: 4,
  gatherSeconds: 1,
  seconds: 5,
  walkPacePct: 50,
  attackPacePct: 50,
  shotLossPct: 50,
  kin: { walkPacePct: 50, attackPacePct: 50, shotLossPct: 50 },
  wanderRadius: 0,
  wanderPace: 60,
};

function stormContent(): ContentSet {
  const base = testContent();
  return {
    ...base,
    buildings: base.buildings.map((b) => (b.typeId === SAWMILL ? { ...b, sandstorm: POWER } : b)),
  };
}

interface Battle {
  readonly sim: Simulation;
  readonly ctx: SystemContext;
  readonly house: Entity;
}

/** The seat's charged house, `men` of its fighters trading blows at {@link BATTLE} and `foes` enemies there. */
function battle(men: number, foes: number, charge = POWER.chargeFull): Battle {
  const content = stormContent();
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(160, 32) });
  setDiplomacyStance(sim.world, SEAT, RIVAL, 'enemy');
  const house = sim.world.create();
  sim.world.add(house, Building, { ...standingHouse(content, SAWMILL, VIKING), built: ONE, level: 0 });
  sim.world.add(house, Position, positionOfNode(4, ROW));
  sim.world.add(house, Stockpile, { amounts: new Map() });
  sim.world.add(house, Owner, { player: SEAT });
  sim.world.add(house, StormCharge, { amount: charge });
  for (let i = 0; i < men; i++) sim.world.add(fighter(sim, BATTLE, SEAT), Engagement, { repathAt: 0 });
  for (let i = 0; i < foes; i++) fighter(sim, BATTLE + 2, RIVAL);
  return { sim, ctx: { ...ctxOf(sim), content }, house };
}

function fighter(sim: Simulation, hx: number, player: number): Entity {
  const e = sim.world.create();
  const sated = fx.fromInt(0);
  sim.world.add(e, Position, positionOfNode(hx, ROW));
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: SOLDIER,
    hunger: sated,
    fatigue: sated,
    piety: sated,
    enjoyment: sated,
  });
  sim.world.add(e, Owner, { player });
  sim.world.add(e, Health, { hitpoints: 1000, max: 1000 });
  return e;
}

const orders = ({ sim, ctx, house }: Battle) => stormCallOrders(sim.world, ctx, SEAT, [house]);

it('calls the storm on its own men in a battle', () => {
  const fight = battle(STORM_BATTLE_FOES, STORM_BATTLE_FOES);
  expect(orders(fight)).toEqual([{ kind: 'callSandstorm', building: fight.house, x: BATTLE, y: ROW }]);
});

it.each([
  ['a charge one unit short', battle(STORM_BATTLE_FOES, STORM_BATTLE_FOES, POWER.chargeFull - 1)],
  ['a skirmish', battle(STORM_BATTLE_FOES, STORM_BATTLE_FOES - 1)],
  ['a fight already won', battle(STORM_BATTLE_FOES * STORM_MOST_ODDS + 1, STORM_BATTLE_FOES)],
  ['too few men of its own', battle(STORM_BATTLE_MEN - 1, STORM_BATTLE_FOES)],
])('keeps it at %s', (_, fight) => {
  expect(orders(fight)).toEqual([]);
});

it('keeps it while another storm blows there now, wherever that was called', () => {
  const callsBeside = (calledOn: number, wanderedTo: number): number => {
    const fight = battle(STORM_BATTLE_FOES, STORM_BATTLE_FOES);
    fight.sim.world.add(fight.sim.world.create(), Sandstorm, {
      player: RIVAL,
      tribe: undefined,
      hx: calledOn,
      hy: ROW,
      fromHx: calledOn,
      fromHy: ROW,
      toHx: wanderedTo,
      toHy: ROW,
      legFrom: 0,
      legUntil: 0,
      wanderRadius: 2 * POWER.radius,
      wanderPace: POWER.wanderPace,
      startedAt: 0,
      fullAt: 0,
      until: 100,
      radius: POWER.radius,
      coreRadius: POWER.coreRadius,
      walkPacePct: 50,
      attackPacePct: 50,
      shotLossPct: 50,
      kin: POWER.kin,
    });
    return orders(fight).length;
  };
  const far = BATTLE + 2 * POWER.radius;
  expect(callsBeside(far, BATTLE + POWER.radius)).toBe(0);
  expect(callsBeside(BATTLE, far)).toBe(1);
});

it('counts only the enemies it sees', () => {
  const fight = battle(STORM_BATTLE_FOES, STORM_BATTLE_FOES);
  const { fog } = fight.sim;
  if (fog === undefined) throw new Error('setup: a mapped sim has fog');
  fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
  const hidden: Battle = { ...fight, ctx: { ...fight.ctx, fog } };
  expect(orders(hidden)).toEqual([]);
  fog.stampSight(SEAT, BATTLE / 2, ROW / 2, 4);
  expect(orders(hidden)).toHaveLength(1);
});

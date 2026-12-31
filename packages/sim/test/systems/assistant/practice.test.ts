import { expect, it } from 'vitest';
import {
  AssistantPractisesTrades,
  BuildMode,
  Carrying,
  EquipOrder,
  HaulingCart,
  IdleSince,
  OrderQueue,
  Owner,
  SettlerProgress,
  SiteAssignment,
  setPlayerPlacementTribes,
  TrainingOrder,
  UnderConstruction,
} from '../../../src/components/index.js';
import { fx } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import {
  dispatchPractice,
  PRACTICE_BELOW_PCT,
  PRACTICE_DISPATCH_EVERY_BEATS,
  PRACTICE_FROM_WORK_AT_ONCE,
  PRACTICE_IDLE_TICKS,
  PRACTICE_SEATS_KEPT_FREE,
} from '../../../src/systems/assistant/practice.js';
import { setAssistantSwitch } from '../../../src/systems/orders/assistant.js';
import { experiencePercent } from '../../../src/systems/progression/bonus.js';
import { ctxOf } from '../../fixtures/context.js';
import {
  CARPENTER,
  PRACTICE_TRIBE,
  placeSchool,
  practiceContent,
  SCHOOL_SEATS,
  SCOUT,
} from '../../fixtures/practice.js';
import { settlerAt } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const PLAYER = 0;
/** The fixture carpenter's one track. */
const CARPENTER_TRACK = 3;
/** A tick late enough for every idle stamp below to count. */
const NOW = 2 * PRACTICE_IDLE_TICKS;
const AT_WORK = null;
const LONG_IDLE = 0;

/** A man of the trade `jobType` who reads `percent` as a carpenter, idle since `idleSince` or at work. */
function worker(sim: Simulation, idleSince: number | null, percent = 0, jobType = CARPENTER): Entity {
  const e = settlerAt(sim, {
    jobType,
    tribe: PRACTICE_TRIBE,
    position: { x: fx.fromInt(1), y: fx.fromInt(1) },
  });
  sim.world.add(e, Owner, { player: PLAYER });
  if (idleSince !== null) sim.world.add(e, IdleSince, { since: idleSince });
  let xp = 0;
  while (experiencePercent(xp) < percent) xp++;
  if (xp > 0) sim.world.mut(e, SettlerProgress).skill = new Map([[CARPENTER_TRACK, xp]]);
  return e;
}

function practiceSeat() {
  const sim = new Simulation({ seed: 4, content: practiceContent(), map: grassCellMap(12, 12) });
  setPlayerPlacementTribes(sim.world, sim.content, PLAYER, [PRACTICE_TRIBE]);
  setAssistantSwitch(sim.world, AssistantPractisesTrades, PLAYER, true);
  const school = placeSchool(sim, PLAYER, { x: 6, y: 6 });
  const ctx = { ...ctxOf(sim), tick: NOW };
  /** Every dispatch until nobody more is sent, and whom they sent, in order. */
  const dispatchAll = (): Entity[] => {
    const sent: Entity[] = [];
    for (let beat = 0; ; beat += PRACTICE_DISPATCH_EVERY_BEATS) {
      dispatchPractice(sim.world, ctx, beat);
      const next = [...sim.world.query(TrainingOrder)].find((e) => !sent.includes(e));
      if (next === undefined) return sent;
      sent.push(next);
    }
  };
  return { sim, school, dispatchAll };
}

it('sends idle workers one by one and keeps the last free seat for the player', () => {
  const { sim, school, dispatchAll } = practiceSeat();
  const idle = Array.from({ length: SCHOOL_SEATS }, () => worker(sim, LONG_IDLE));
  const sent = dispatchAll();
  expect(sent).toEqual(idle.slice(0, SCHOOL_SEATS - PRACTICE_SEATS_KEPT_FREE));
  expect(sim.world.get(sent[0] as Entity, TrainingOrder)).toMatchObject({
    house: school,
    lesson: { kind: 'practice', typeId: CARPENTER },
  });
});

it('takes a few men from their work, the least experienced first, never one with a load in his hands', () => {
  const { sim, dispatchAll } = practiceSeat();
  const loaded = worker(sim, AT_WORK);
  sim.world.add(loaded, Carrying, { goodType: 1, amount: 1 });
  const [seasoned, novice, apprentice] = [30, 0, 10].map((percent) => worker(sim, AT_WORK, percent));
  const sent = dispatchAll();
  expect(sent).toEqual([novice, apprentice]);
  expect(sent).toHaveLength(PRACTICE_FROM_WORK_AT_ONCE);
  expect(sim.world.has(seasoned as Entity, TrainingOrder)).toBe(false);
});

it('sends an idle man before one at work, and nobody who knows half his trade or served the course', () => {
  const { sim, dispatchAll } = practiceSeat();
  const working = worker(sim, AT_WORK);
  const idle = worker(sim, LONG_IDLE, PRACTICE_BELOW_PCT - 1);
  worker(sim, LONG_IDLE, PRACTICE_BELOW_PCT);
  const practised = worker(sim, LONG_IDLE);
  sim.world.mut(practised, SettlerProgress).practised = [CARPENTER];
  expect(dispatchAll()).toEqual([idle, working]);
});

it('leaves alone a man with a cart or on an errand, and one with orders to carry out, idle or not', () => {
  const { sim, dispatchAll } = practiceSeat();
  const [carter, shopper] = [worker(sim, AT_WORK), worker(sim, AT_WORK)];
  sim.world.add(carter, HaulingCart, { vehicle: sim.world.create(), taken: true, parked: false, lift: null });
  sim.world.add(shopper, EquipOrder, {
    group: 'boots',
    slot: 0,
    goodType: 1,
    returnTo: null,
    stage: 'acquire',
    issuer: 'player',
    queued: [],
  });
  sim.world.add(worker(sim, AT_WORK), BuildMode, { kind: 'roads' });
  sim.world.add(worker(sim, LONG_IDLE), OrderQueue, { orders: [], owner: PLAYER });
  expect(dispatchAll()).toEqual([]);
  expect(sim.world.has(shopper, EquipOrder)).toBe(true);
});

it('never sends a scout, whose idling is his watch', () => {
  const { sim, dispatchAll } = practiceSeat();
  worker(sim, LONG_IDLE, 0, SCOUT);
  expect(dispatchAll()).toEqual([]);
});

it('leaves an idle crew man of a stalled building site on its crew', () => {
  const { sim, dispatchAll } = practiceSeat();
  const site = sim.world.create();
  sim.world.add(site, UnderConstruction, { labor: fx.fromInt(0) });
  const builder = worker(sim, LONG_IDLE);
  sim.world.add(builder, SiteAssignment, { site, pinned: false });
  expect(dispatchAll()).toEqual([]);
  expect(sim.world.get(builder, SiteAssignment).site).toBe(site);
});

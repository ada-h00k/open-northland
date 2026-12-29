import { expect, it } from 'vitest';
import {
  AssistantPractisesTrades,
  IdleSince,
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
  PRACTICE_DISPATCH_EVERY_BEATS,
  PRACTICE_IDLE_TICKS,
  PRACTICE_SEATS_KEPT_FREE,
} from '../../../src/systems/assistant/practice.js';
import { setAssistantSwitch } from '../../../src/systems/orders/assistant.js';
import { EXPERIENCE_MASTERY_XP } from '../../../src/systems/progression/experience.js';
import { practiceSessionEnd } from '../../../src/systems/progression/practice.js';
import { ctxOf } from '../../fixtures/context.js';
import {
  CARPENTER,
  EXERCISE_TICKS,
  PRACTICE_TRIBE,
  placeSchool,
  practiceContent,
  SCHOOL_SEATS,
} from '../../fixtures/practice.js';
import { settlerAt } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const PLAYER = 0;
const STANDARD_PACE = 1;
/** A tick late enough for every idle stamp below to count. */
const NOW = 2 * PRACTICE_IDLE_TICKS;

function worker(sim: Simulation, idleSince: number | null): Entity {
  const e = settlerAt(sim, {
    jobType: CARPENTER,
    tribe: PRACTICE_TRIBE,
    position: { x: fx.fromInt(1), y: fx.fromInt(1) },
  });
  sim.world.add(e, Owner, { player: PLAYER });
  if (idleSince !== null) sim.world.add(e, IdleSince, { since: idleSince });
  return e;
}

it('sends one long-idle worker out of his cooldown per dispatch and keeps the last free seat for the player', () => {
  const sim = new Simulation({ seed: 4, content: practiceContent(), map: grassCellMap(12, 12) });
  setPlayerPlacementTribes(sim.world, sim.content, PLAYER, [PRACTICE_TRIBE]);
  setAssistantSwitch(sim.world, AssistantPractisesTrades, PLAYER, true);
  const school = placeSchool(sim, PLAYER, { x: 6, y: 6 });
  const busy = worker(sim, null);
  const justIdle = worker(sim, NOW - 1);
  const cooling = worker(sim, 0);
  sim.world.add(cooling, SettlerProgress, { experience: new Map(), practiceReadyAt: NOW + 1 });
  const idle = Array.from({ length: SCHOOL_SEATS }, () => worker(sim, 0));
  const ctx = { ...ctxOf(sim), tick: NOW };

  for (let beat = 0; beat < idle.length * PRACTICE_DISPATCH_EVERY_BEATS; beat++)
    dispatchPractice(sim.world, ctx, beat);

  const sent = [cooling, ...idle, busy, justIdle].filter((e) => sim.world.has(e, TrainingOrder));
  expect(sent).toEqual(idle.slice(0, SCHOOL_SEATS - PRACTICE_SEATS_KEPT_FREE));
  expect(sim.world.get(sent[0] as Entity, TrainingOrder)).toMatchObject({
    house: school,
    lesson: { kind: 'practice', typeId: CARPENTER },
    drillTicksLeft: practiceSessionEnd(0, STANDARD_PACE) * EXERCISE_TICKS,
  });
});

function practiceSeat(): { sim: Simulation; ctx: ReturnType<typeof ctxOf> } {
  const sim = new Simulation({ seed: 4, content: practiceContent(), map: grassCellMap(12, 12) });
  setPlayerPlacementTribes(sim.world, sim.content, PLAYER, [PRACTICE_TRIBE]);
  setAssistantSwitch(sim.world, AssistantPractisesTrades, PLAYER, true);
  placeSchool(sim, PLAYER, { x: 6, y: 6 });
  return { sim, ctx: { ...ctxOf(sim), tick: NOW } };
}

it('sends the worker a session raises most before a nearer or earlier one', () => {
  const { sim, ctx } = practiceSeat();
  const seasoned = worker(sim, 0);
  const [track] = sim.content.jobExperience.filter((t) => t.jobType === CARPENTER);
  if (track === undefined) throw new Error('the carpenter needs a track');
  sim.world.add(seasoned, SettlerProgress, {
    experience: new Map([[track.typeId, EXPERIENCE_MASTERY_XP - 1]]),
    skill: new Map([[track.typeId, EXPERIENCE_MASTERY_XP - 1]]),
  });
  const novice = worker(sim, 0);
  dispatchPractice(sim.world, ctx, 0);
  expect(sim.world.has(novice, TrainingOrder)).toBe(true);
  expect(sim.world.has(seasoned, TrainingOrder)).toBe(false);
});

it('leaves an idle crew man of a stalled building site on its crew', () => {
  const { sim, ctx } = practiceSeat();
  const site = sim.world.create();
  sim.world.add(site, UnderConstruction, { labor: fx.fromInt(0) });
  const builder = worker(sim, 0);
  sim.world.add(builder, SiteAssignment, { site, pinned: false });
  for (let beat = 0; beat < 3 * PRACTICE_DISPATCH_EVERY_BEATS; beat++) dispatchPractice(sim.world, ctx, beat);
  expect(sim.world.has(builder, TrainingOrder)).toBe(false);
  expect(sim.world.get(builder, SiteAssignment).site).toBe(site);
});

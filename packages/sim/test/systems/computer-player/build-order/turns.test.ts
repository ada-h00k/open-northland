import { describe, expect, it } from 'vitest';
import { ownedBuildings } from '../../../../src/systems/ai-shared/seat-roster.js';
import { MORE_FOOD_LINE } from '../../../../src/systems/computer-player/build-order/order/default-order.js';
import type { BuildLine } from '../../../../src/systems/computer-player/build-order/order/entries.js';
import { decisionMemo } from '../../../../src/systems/computer-player/build-order/steps/memo.js';
import { TURN, turnOrder } from '../../../../src/systems/computer-player/build-order/turns.js';
import { FOOD_GROWS_FROM_TICKS } from '../../../../src/systems/computer-player/game-phase.js';
import { aiSim, ctxOf, placeHq, SEAT } from '../support.js';

const TOOLS: BuildLine = { id: 'tools', steps: [{ kind: 'place', building: 'work_joinery_00', count: 1 }] };
const FOOD: BuildLine = {
  id: MORE_FOOD_LINE,
  steps: [{ kind: 'place', building: 'work_mill_00', count: 2 }],
};

function turnsAt(tick: number) {
  const sim = aiSim(1);
  placeHq(sim);
  sim.step();
  return turnOrder({
    world: sim.world,
    ctx: { ...ctxOf(sim), tick },
    player: SEAT,
    owned: ownedBuildings(sim.world, SEAT),
    lines: [TOOLS, FOOD],
    statuses: new Map([TOOLS, FOOD].map((line) => [line.id, ['unmet' as const]])),
    memo: decisionMemo(),
    gated: null,
    defending: false,
    foodFailing: false,
    passed: () => false,
    ready: () => true,
  }).map(({ line, turn, extraSite }) => [line.id, turn, extraSite]);
}

describe('turnOrder', () => {
  it('gives a food house the seat needs the food turn and a site over the pace once food grows', () => {
    expect(turnsAt(FOOD_GROWS_FROM_TICKS)).toEqual([
      [MORE_FOOD_LINE, TURN.food, true],
      ['tools', TURN.newKind, false],
    ]);
    expect(turnsAt(FOOD_GROWS_FROM_TICKS - 1)).toEqual([
      ['tools', TURN.newKind, false],
      [MORE_FOOD_LINE, TURN.newKind, false],
    ]);
  });
});

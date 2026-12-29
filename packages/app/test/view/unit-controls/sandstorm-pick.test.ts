import type { SandstormPower } from '@open-northland/data';
import { positionOfNode } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { expect, it } from 'vitest';
import { snapshotOf } from '../../../../world/test/support/snapshot.js';
import { createAnsweredOrders } from '../../../src/view/unit-controls/orders/answered.js';
import type { UnitOrderController } from '../../../src/view/unit-controls/orders/controller.js';
import { createPickModeController } from '../../../src/view/unit-controls/pick-mode.js';
import { NO_TARGETS } from '../../support/pick-mode.js';

const PLAYER = 0;
const PYRAMID = 1;
const SOLDIER_JOB = 31;
const CIVILIAN_JOB = 6;
const HOUSE = { hx: 5, hy: 20 };
const DRIFT = 6;
const POWER: SandstormPower = {
  chargeGood: 1,
  chargeFull: 25,
  radius: 30,
  coreRadius: 15,
  callRadius: 8,
  gatherSeconds: 1,
  seconds: 5,
  walkPacePct: 50,
  attackPacePct: 50,
  shotLossPct: 50,
  driftPoints: DRIFT,
  ownLossPct: 50,
};
const SOLDIER_NODE = { hx: 20, hy: 20 };
/** Near enough to the soldier, and by the civilian alone though the storm would still reach the soldier. */
const REACHED = { col: 26, row: 20 };
const UNREACHED = { col: 40, row: 20 };
const HEALTH = { hitpoints: 100, max: 100 };

const person = (id: number, jobType: number, hx: number, hy: number) => ({
  id,
  components: {
    Settler: { tribe: 1, jobType },
    Owner: { player: PLAYER },
    Position: positionOfNode(hx, hy),
    Health: HEALTH,
  },
});
const WORLD = snapshotOf([
  person(2, SOLDIER_JOB, SOLDIER_NODE.hx, SOLDIER_NODE.hy),
  person(3, CIVILIAN_JOB, UNREACHED.col, UNREACHED.row),
]);

it('calls the storm where an own fighter is in reach, and stays armed where only a civilian is', () => {
  const called: unknown[] = [];
  const cues: string[] = [];
  let spot = UNREACHED;
  const pick = createPickModeController({
    answered: createAnsweredOrders(),
    snapshot: () => WORLD,
    targets: NO_TARGETS,
    content: sandboxContent(),
    mapSize: { width: 40, height: 40 },
    toWorld: () => ({ x: 0, y: 0 }),
    nodeAt: () => spot,
    enqueue: () => true,
    orders: () =>
      ({
        issueSandstorm: (building: number, at: unknown) => called.push([building, at]) > 0,
      }) as Partial<UnitOrderController> as UnitOrderController,
    vehicleOrders: () => {
      throw new Error('no vehicle order controller in this test');
    },
    setArmedCursor: () => undefined,
    cue: (cue) => cues.push(cue),
  });
  const press = () =>
    pick.handleMouseDown({ clientX: 0, clientY: 0, button: 0, shiftKey: false } as MouseEvent);

  pick.arm({
    kind: 'sandstorm',
    building: PYRAMID,
    player: PLAYER,
    house: HOUSE,
    power: POWER,
  });
  expect(pick.stormRings(0, 0).map((ring) => ring.kind)).toEqual(['stormReach', 'stormRefused', 'stormEnd']);
  expect(press()).toBe('missed');
  expect([pick.isArmed(), cues, called]).toEqual([true, ['fail'], []]);

  spot = REACHED;
  const at = { hx: REACHED.col, hy: REACHED.row };
  expect(pick.stormRings(0, 0)).toMatchObject([
    { kind: 'stormReach', at, radiusNodes: POWER.radius },
    { kind: 'stormCall', at, radiusNodes: POWER.callRadius },
    { kind: 'stormEnd', from: at, at: { ...at, hx: at.hx + DRIFT }, radiusNodes: POWER.coreRadius },
  ]);
  expect(press()).toBe('ordered');
  expect([pick.isArmed(), called]).toEqual([false, [[PYRAMID, REACHED]]]);
});

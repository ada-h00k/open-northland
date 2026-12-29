import { BUILDING_TEMPLE } from '@open-northland/content/catalog/ids/index';
import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { type SandstormButtonDeps, sandstormButton } from '../../../src/view/script/sandstorm-button.js';
import { buildingEntity, snapshotOf } from '../../support/sandbox.js';

const SEAT = 0;
const STORM_HOUSE = 1;
const PRAYER = 5;
const CHARGE_FULL = 200;

const content = {
  buildings: [
    {
      typeId: BUILDING_TEMPLE,
      sandstorm: {
        chargeGood: PRAYER,
        chargeFull: CHARGE_FULL,
        radius: 8,
        coreRadius: 4,
        seconds: 60,
        walkPacePct: 50,
        attackPacePct: 50,
        shotLossPct: 50,
        kin: { walkPacePct: 50, attackPacePct: 50, shotLossPct: 50 },
        wanderRadius: 0,
        wanderPace: 60,
      },
    },
  ],
} as unknown as ContentSet;

function buttonAt(charge: number) {
  const armed: number[] = [];
  const snapshot = snapshotOf([
    buildingEntity(STORM_HOUSE, BUILDING_TEMPLE, {
      components: { Owner: { player: SEAT }, StormCharge: { amount: charge } },
    }),
  ]);
  const [button] = sandstormButton({
    content,
    goods: { goods: [] },
    snapshot: () => snapshot,
    seat: () => SEAT,
    controls: () => ({
      armSandstorm: (building: number) => armed.push(building),
      sandstormArmed: () => false,
      cancelPick: () => {},
    }),
  } as unknown as SandstormButtonDeps)();
  return { button, armed };
}

describe('sandstormButton', () => {
  it('shows its charge until it is full', () => {
    expect(buttonAt(80).button?.row.own).toEqual({ status: '40%', ready: false, store: null });
  });

  it('arms the aiming of the house that is charged', () => {
    const { button, armed } = buttonAt(CHARGE_FULL);
    expect(button?.row.own).toEqual({ status: '', ready: true, store: null });
    button?.press();
    expect(armed).toEqual([STORM_HOUSE]);
  });
});

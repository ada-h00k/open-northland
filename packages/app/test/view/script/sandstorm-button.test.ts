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
  goods: [],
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
        kin: { walkPacePct: 50, attackPacePct: 50 },
        wanderRadius: 0,
        wanderPace: 60,
      },
    },
  ],
} as unknown as ContentSet;

function buttonAt(charge: number) {
  const armed: number[] = [];
  let aiming = false;
  const snapshot = snapshotOf([
    buildingEntity(STORM_HOUSE, BUILDING_TEMPLE, {
      components: { Owner: { player: SEAT }, StormCharge: { amount: charge } },
    }),
  ]);
  const buttonsOf = sandstormButton({
    content,
    snapshot: () => snapshot,
    seat: () => SEAT,
    controls: () => ({
      armSandstorm: (building: number) => armed.push(building),
      sandstormArmed: () => aiming,
      cancelPick: () => {},
    }),
  } as unknown as SandstormButtonDeps);
  const aim = (on: boolean): void => {
    aiming = on;
  };
  return { button: buttonsOf()[0], buttonsOf, aim, armed };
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

  it('hands out the same buttons until the aiming starts', () => {
    const { buttonsOf, aim } = buttonAt(CHARGE_FULL);
    const before = buttonsOf();
    expect(buttonsOf()).toBe(before);
    aim(true);
    expect(buttonsOf()[0]?.row.armed).toBe(true);
  });
});

// @vitest-environment jsdom
import { messages } from '@open-northland/i18n/index';
import { afterEach, describe, expect, it } from 'vitest';
import type { VehiclePanelModel, VehicleRiderModel } from '../../../../src/hud/details-panel/model/index.js';
import { createCrewSection } from '../../../../src/hud/dom/vehicle-panel/crew.js';
import { warmVehicleModel } from '../../../../src/hud/dom/vehicle-panel/warm-model.js';

const TRADER = 4;

afterEach(() => document.body.replaceChildren());

/** The crew section painted from `model`, and what its presses took. */
function crewSection(model: VehiclePanelModel) {
  const pressed: string[] = [];
  const unused = (): never => {
    throw new Error('unexpected vehicle action');
  };
  const section = createCrewSection(
    {
      actions: {
        select: (id) => pressed.push(`select ${id}`),
        unpinTradeShip: (id) => pressed.push(`unpin ${id}`),
      },
      vehicle: {
        order: unused,
        setStance: unused,
        seatRider: (id) => pressed.push(`seat ${id}`),
        leave: unused,
        unloadPeople: unused,
        loadVehicle: unused,
        unloadVehicle: unused,
        setWanted: unused,
        clearWanted: unused,
      },
      cue: unused,
    },
    () => model,
  );
  document.body.append(section.element);
  section.update(model);
  return { pressed, element: section.element };
}

/** The crew section of a ship pinned to the trader, or of one nobody pinned. */
function crewOf(pinned: boolean) {
  const { pressed, element } = crewSection({
    ...warmVehicleModel([]),
    tradePin: pinned ? { entity: TRADER, name: 'Ragnar' } : null,
  });
  const merchant = element.lastElementChild;
  if (!(merchant instanceof HTMLElement)) throw new Error('expected the merchant row');
  return { pressed, merchant };
}

it("names the pinned ship's merchant, selects it from the link and unpins it from the button", () => {
  const { pressed, merchant } = crewOf(true);
  expect(merchant.hidden).toBe(false);
  expect(merchant.querySelector('.on-ledger__link')?.textContent).toBe('Ragnar');
  merchant.querySelector<HTMLElement>('.on-ledger__link')?.click();
  merchant.querySelector<HTMLElement>('.on-round')?.click();
  expect(pressed).toEqual([`select ${TRADER}`, `unpin ${TRADER}`]);
});

describe('a catapult', () => {
  const LEAD: VehicleRiderModel = {
    entity: 2,
    name: 'Arngrim',
    job: 'Soldier',
    inside: true,
    look: 'soldier',
  };
  const MATE: VehicleRiderModel = { ...LEAD, entity: 3, name: 'Gudthor' };
  const catapultWith = (commander: VehicleRiderModel, mate: VehicleRiderModel | null): VehiclePanelModel => {
    const model = warmVehicleModel([]);
    return {
      ...model,
      vehicleClass: 'siege',
      tradePin: null,
      crew: {
        ...model.crew,
        commander,
        seats: [mate],
        count: mate === null ? 1 : 2,
        capacity: 2,
        deck: null,
        assign: true,
        unload: null,
        unloadPassengers: null,
      },
    };
  };
  const secondSeat = (element: HTMLElement): HTMLElement => {
    const wells = [...element.querySelectorAll<HTMLElement>('.on-seats .on-seat-well')];
    const [well] = wells;
    if (well === undefined || wells.length !== 1) throw new Error('expected one ordinary seat');
    return well;
  };

  it('shows both men beside the commander line, and each press selects its man', () => {
    const { pressed, element } = crewSection(catapultWith(LEAD, MATE));
    expect(element.textContent).toContain('2 / 2');
    expect(element.textContent).toContain(LEAD.job);
    secondSeat(element).click();
    element.querySelector<HTMLElement>('.on-seat-well--helm')?.click();
    expect(pressed).toEqual([`select ${MATE.entity}`, `select ${LEAD.entity}`]);
  });

  it('offers the free second seat', () => {
    const model = catapultWith(LEAD, null);
    const { pressed, element } = crewSection(model);
    secondSeat(element).click();
    expect(pressed).toEqual([`seat ${model.entityId}`]);
  });

  it('marks a man who is out of it, and the puller of a cart', () => {
    const marked = (model: VehiclePanelModel): boolean[] =>
      [...crewSection(model).element.querySelectorAll('.on-seat-well')].map((well) =>
        well.classList.contains('on-seat-well--outside'),
      );
    const away = catapultWith(LEAD, { ...MATE, inside: false });
    expect(marked(away)).toEqual([false, true]);
    const hauler = { entity: LEAD.entity, name: LEAD.name, hold: 'pulled' } as const;
    expect(marked({ ...catapultWith(LEAD, MATE), hauler })).toEqual([true, false]);
  });

  it('says that a lone commander is out for a meal', () => {
    const { element } = crewSection(catapultWith({ ...LEAD, inside: false, away: true }, null));
    expect(element.textContent).toContain(messages().hud.vehiclePanel.eating);
  });
});

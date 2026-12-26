import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { BUILDING_TEMPLE } from '@open-northland/content/catalog/ids/index';
import { JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { messages } from '@open-northland/i18n';
import {
  type components,
  type PlayerCommand,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { OWN_BUTTONS } from '../../../src/hud/dom/map-buttons/rows.js';
import { type RiteButtonsDeps, riteButtons } from '../../../src/view/script/rite-buttons.js';
import { buildingEntity, snapshotOf } from '../../support/sandbox.js';

const SEAT = 0;
const RIVAL = 1;
const COIN = 8;
const GRACE = 300;
const COSTS = { divineCare: 400, goldenAge: 300 };
const [TEMPLE, OTHER_TEMPLE, RIVAL_TEMPLE] = [1, 2, 3];
const LEFT_TICKS = 61 * TICKS_PER_SECOND;

const content = {
  goods: [{ typeId: COIN, id: 'coin', name: 'Coin' }],
  tribes: [
    {
      typeId: BYZANTINE,
      templeRites: {
        goodType: COIN,
        gracePerUnit: 50,
        graceMax: 2500,
        divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
        goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 95 },
      },
    },
  ],
  houseNation: () => BYZANTINE,
} as unknown as NonNullable<ReturnType<RiteButtonsDeps['content']>>;

const temple = (id: number, player: number) =>
  buildingEntity(id, BUILDING_TEMPLE, {
    tribe: BYZANTINE,
    components: { Owner: { player }, TempleRites: {} },
  });
/** A priest of the temple `workplace`, set to `tasks`, or to all of them without. */
const priest = (id: number, workplace: number, tasks?: components.PriestTaskSet) => ({
  id,
  components: {
    Settler: { jobType: JOB_PRIEST, tribe: BYZANTINE },
    JobAssignment: { workplace },
    ...(tasks === undefined ? {} : { PriestTasks: tasks }),
  },
});
const pool = {
  id: 8,
  components: {
    SeatGrace: { seats: [SEAT, RIVAL].map((player) => ({ player, amount: GRACE, costs: COSTS })) },
  },
};

function setup(entities: Parameters<typeof snapshotOf>[0], seat: number | null = SEAT) {
  const snapshot: WorldSnapshot = snapshotOf([...entities, pool]);
  const sent: PlayerCommand[] = [];
  const buttons = riteButtons({
    content: () => content,
    snapshot: () => snapshot,
    seat: () => seat,
    submit: (command) => sent.push(command),
  })();
  return { buttons, sent, of: (id: number) => buttons.find((button) => button.row.button === id) };
}

describe('riteButtons', () => {
  const copy = messages().hud.buildingPanel.rites;

  it("gives none without the seat's own temple, nor to a viewer who plays no seat", () => {
    expect(setup([temple(RIVAL_TEMPLE, RIVAL)]).buttons).toEqual([]);
    expect(setup([temple(TEMPLE, SEAT)], null).buttons).toEqual([]);
  });

  it('shows how far the grace covers a rite, and calls the one it pays for', () => {
    const { of, sent } = setup([temple(TEMPLE, SEAT)]);
    const care = of(OWN_BUTTONS.divineCare);
    const age = of(OWN_BUTTONS.goldenAge);
    expect(care?.row).toMatchObject({
      payable: false,
      own: { status: '75%', ready: false, store: { label: copy.grace, held: GRACE, max: 2500 } },
      cost: [{ good: copy.graceUnits, amount: COSTS.divineCare, onHand: GRACE }],
    });
    expect(age?.row).toMatchObject({ payable: true, own: { status: '', ready: true } });
    age?.press();
    expect(sent).toEqual([{ kind: 'callRite', player: SEAT, rite: 'goldenAge' }]);
  });

  it('says to have grace gathered only while the seat has priests and none gathers it', () => {
    const temples = [temple(TEMPLE, SEAT), temple(OTHER_TEMPLE, SEAT), temple(RIVAL_TEMPLE, RIVAL)];
    const blesses = { bless: true, grace: false };
    const hintWith = (...priests: ReturnType<typeof priest>[]) =>
      setup([...temples, ...priests]).of(OWN_BUTTONS.divineCare)?.row.hint;
    expect(hintWith()).not.toContain(copy.nobodyGathersHint);
    expect(hintWith(priest(4, TEMPLE, blesses), priest(5, RIVAL_TEMPLE))).toContain(copy.nobodyGathersHint);
    expect(hintWith(priest(4, TEMPLE, blesses), priest(5, OTHER_TEMPLE))).not.toContain(
      copy.nobodyGathersHint,
    );
  });

  it('counts down a rite that works and holds its next one back, covered or not', () => {
    const runs = [{ player: SEAT, rite: 'goldenAge', nation: BYZANTINE, until: LEFT_TICKS }];
    const { of } = setup([temple(TEMPLE, SEAT), { id: 9, components: { RunningRites: { runs } } }]);
    expect(of(OWN_BUTTONS.goldenAge)?.row.own).toMatchObject({ status: '1:01', ready: false });
  });
});

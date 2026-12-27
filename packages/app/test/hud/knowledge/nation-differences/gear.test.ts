import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { BuildingType, type ContentSet, GoodType, VehicleType } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  GOOD,
  knowledgeContent,
  VIKING,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { tribeWeapons, weaponName } from '../../../../src/hud/knowledge/entry-blocks.js';
import { gearDifferences } from '../../../../src/hud/knowledge/nation-differences/gear.js';
import { verdictOf } from '../../../../src/hud/knowledge/nation-differences/model.js';

const NATION_SLUG: Readonly<Record<number, string>> = {
  [VIKING]: 'viking',
  [FRANK]: 'frank',
  [BYZANTINE]: 'byzantine',
};
const NATIONS = Object.keys(NATION_SLUG).map(Number);

/** The fixture's spear as each of three nations has it, all swinging the one clip. */
function spears(rows: Readonly<Record<number, Partial<ContentSet['weapons'][number]>>>): ContentSet {
  const content = knowledgeContent();
  const spear = content.weapons.find((weapon) => weapon.id === 'wooden_spear');
  const viking = content.tribes.find((tribe) => tribe.typeId === VIKING);
  if (spear === undefined || viking === undefined) throw new Error('fixture lacks the spear or its nation');
  return {
    ...content,
    tribes: NATIONS.map((typeId) => ({ ...viking, typeId, id: NATION_SLUG[typeId] ?? '' })),
    weapons: NATIONS.map((tribeType) => ({ ...spear, tribeType, ...rows[tribeType] })),
  };
}

const CATAPULT_JOB = 54;
const CATAPULT_MAIN_TYPE = 7;
const STONE_DAMAGE = 1000;
const ENGINE_HITPOINTS = 3600;
const OWN_SHOT_PCT = 115;
const ENGINE = { common: 70, own: 71 } as const;
const SHIP = 72;

/** A ship the Vikings sail with more people, and a catapult the Byzantines build in place of the common. */
function vehicles(): ContentSet {
  const content = spears({});
  const [spear] = content.weapons;
  if (spear === undefined) throw new Error('fixture lacks the spear');
  const goods = [...content.goods.map((good) => good.typeId), ENGINE.common, ENGINE.own];
  const houses = [...content.buildings.map((house) => house.typeId), ENGINE.common, ENGINE.own];
  const engine = (id: string, typeId: number, traits: object) => ({
    good: GoodType.parse({ typeId, id }),
    vehicle: VehicleType.parse({ typeId, id, jobId: CATAPULT_JOB, hitpoints: ENGINE_HITPOINTS, ...traits }),
  });
  const engines = [
    engine('catapult', ENGINE.common, {}),
    engine('catapult_byzantine', ENGINE.own, { shotDamagePct: OWN_SHOT_PCT }),
  ];
  const yard = (id: string, typeId: number, iron: number) =>
    BuildingType.parse({
      typeId,
      id,
      kind: 'vehicle',
      construction: [
        { goodType: GOOD.wood, amount: 9 },
        ...(iron === 0 ? [] : [{ goodType: GOOD.iron, amount: iron }]),
      ],
    });
  return {
    ...content,
    goods: [...content.goods, ...engines.map(({ good }) => good)],
    buildings: [
      ...content.buildings,
      yard('catapult', ENGINE.common, 0),
      yard('catapult_byzantine', ENGINE.own, 2),
    ],
    vehicles: [
      ...engines.map(({ vehicle }) => vehicle),
      VehicleType.parse({
        typeId: SHIP,
        id: 'ship_big',
        jobId: SHIP,
        stockSlots: 20,
        passengerSlots: 10,
        hitpoints: ENGINE_HITPOINTS,
        tribes: { [VIKING]: { passengerSlots: 15 } },
      }),
    ],
    tribes: content.tribes.map((tribe) => {
      const refused = tribe.typeId === BYZANTINE ? ENGINE.common : ENGINE.own;
      const kept = (types: readonly number[]) => types.filter((type) => type !== refused);
      const job = [...(tribe.permissions?.job ?? []), CATAPULT_JOB];
      return { ...tribe, permissions: { job, good: kept(goods), house: kept(houses) } };
    }),
    weapons: NATIONS.map((tribeType) => ({
      ...spear,
      id: 'catapult',
      tribeType,
      jobType: CATAPULT_JOB,
      mainType: CATAPULT_MAIN_TYPE,
      damage: { '0': STONE_DAMAGE },
    })),
  };
}

const amountsOf = (content: ContentSet) =>
  gearDifferences(createKnowledgeBase(content)).map((row) => ({
    standard: row.standard.amount,
    frank: row.values.get(FRANK)?.amount,
    change: row.values.get(FRANK)?.change,
    folded: row.folded.map((target) => target.values.get(FRANK)?.amount),
  }));

describe('the gear of the nations', () => {
  it('folds the other targets a blow differs on under the bare one', () => {
    const damage = { '0': 100, '1': 50 };
    const rows = amountsOf(
      spears({
        [VIKING]: { damage },
        [FRANK]: { damage: { '0': 150, '1': 75 } },
        [BYZANTINE]: { damage },
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ standard: 100, frank: 150, change: '+50%' });
    expect(rows[0]?.folded).toContain(75);
  });

  it('keeps a row of its own for a target that alone sets a nation apart', () => {
    const rows = amountsOf(
      spears({
        [VIKING]: { damage: { '0': 100, '1': 50 } },
        [FRANK]: { damage: { '0': 150, '1': 50 } },
        [BYZANTINE]: { damage: { '0': 100, '1': 80 } },
      }),
    );
    expect(rows.map((row) => row.standard)).toEqual([100, 50]);
  });

  it('states the speed of a missile', () => {
    const shot = { damage: { '0': 100 }, munitionType: 1 };
    const rows = amountsOf(
      spears({
        [VIKING]: { ...shot, speed: 8 },
        [FRANK]: { ...shot, speed: 4 },
        [BYZANTINE]: { ...shot, speed: 8 },
      }),
    );
    expect(rows).toEqual([{ standard: 8, frank: 4, change: '−50%', folded: [] }]);
  });

  it('sets a vehicle and its cost beside the common one, a dearer build as a drawback', () => {
    const { rows: names } = messages().knowledge.entry.nation;
    const base = createKnowledgeBase(vehicles());
    const iron = base.goodByType.get(GOOD.iron)?.name ?? '';
    const told = gearDifferences(base).map((row) => ({
      label: row.label,
      amounts: NATIONS.map((tribe) => row.values.get(tribe)?.amount),
      verdicts: NATIONS.map((tribe) => verdictOf(row, tribe)),
    }));
    expect(told).toEqual([
      { label: names.vehicleSeats, amounts: [15, 10, 10], verdicts: ['better', 'same', 'same'] },
      { label: names.shotDamage, amounts: [100, 100, OWN_SHOT_PCT], verdicts: ['same', 'same', 'better'] },
      {
        label: names.buildCost.replace('{good}', iron),
        amounts: [0, 0, 2],
        verdicts: ['same', 'same', 'worse'],
      },
    ]);
  });

  it("prices a nation's own catapult by the yard that nation builds", () => {
    const YARD_IRON = 7;
    const content = vehicles();
    const priced: ContentSet = {
      ...content,
      buildingSets: [...content.buildingSets, { id: 'byzantine', nation: BYZANTINE }],
      buildingLooks: [
        ...content.buildingLooks,
        {
          set: 'byzantine',
          typeId: ENGINE.own,
          record: { tribeId: BYZANTINE, editName: 'byzantine catapult' },
          stageLevels: [0],
          construction: [{ goodType: GOOD.iron, amount: YARD_IRON }],
        },
      ],
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === BYZANTINE ? { ...tribe, buildingSet: 'byzantine' } : tribe,
      ),
    };
    const ironOf = (set: ContentSet) => {
      const base = createKnowledgeBase(set);
      const iron = base.goodByType.get(GOOD.iron)?.name ?? '';
      const row = gearDifferences(base).find(
        ({ group, label }) => group === 'vehicles' && label.includes(iron),
      );
      return row?.values.get(BYZANTINE)?.amount;
    };
    expect(ironOf(content)).toBe(2);
    expect(ironOf(priced)).toBe(YARD_IRON);
  });

  it('lists the catapult a nation builds in its weapon table, at the damage of its own shot', () => {
    const base = createKnowledgeBase(vehicles());
    const shotOf = (tribe: number) =>
      tribeWeapons(base, tribe).map((row) => [weaponName(base, row, tribe), row.damage['0']]);
    const nameOf = (id: string) => base.vehicles.find((vehicle) => vehicle.id === id)?.name;
    expect(shotOf(VIKING)).toEqual([[nameOf('catapult'), STONE_DAMAGE]]);
    expect(shotOf(BYZANTINE)).toEqual([[nameOf('catapult_byzantine'), (STONE_DAMAGE * OWN_SHOT_PCT) / 100]]);
  });
});

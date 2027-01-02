import {
  GOOD_AMULET_STRENGTH,
  GOOD_BOW_LONG,
  GOOD_FOOD_SIMPLE,
  GOOD_JAVELIN,
  GOOD_MEAD,
  GOOD_PARCHMENT,
  GOOD_PROVISIONS,
  GOOD_SHOES,
  GOOD_SWORD_SHORT,
  GOOD_TOOL_IRON,
} from '@open-northland/content/catalog/ids/economy/goods';
import { WORKER_SLOT_JOB_BASE } from '@open-northland/content/catalog/ids/economy/jobs';
import {
  JOB_CARRIER,
  JOB_CIVILIST,
  JOB_COLLECTOR,
  JOB_HERO,
  JOB_HUNTER,
  JOB_SCOUT,
  JOB_SOLDIER,
  JOB_TRADER,
} from '@open-northland/content/catalog/jobs';
import { type EntitySnapshot, systems } from '@open-northland/sim';
import {
  AUDIENCE_SWITCH_IDS,
  GIVE_SWITCH_GOODS,
  GIVE_SWITCH_IDS,
  type GiveSwitchId,
  WEAPON_LINE_SWITCH_IDS,
} from '@open-northland/world/game/assistant-grant-ids';
import {
  assistantShortagesOf,
  giveSwitchGearOf,
  heldWeaponsOf,
  switchCarriersOf,
} from '@open-northland/world/game/assistant-shortages';
import { HUMAN_PLAYER, PRIMARY_TRIBE } from '@open-northland/world/game/rules';
import { describe, expect, it } from 'vitest';
import { createSceneSim } from '../../src/scenes/index.js';
import { sandboxScene } from '../../src/scenes/sandbox/index.js';
import { snapshotOf } from '../support/sandbox.js';

/** How many of a seat's men each give switch would still dress, off the per-change gear tallies: the
 *  switch's pool (every grown man, the working trades for a tool) less the holders of any of its goods,
 *  in all and by group. */

const RIVAL_PLAYER = 1;
type Slot = { goodType: number; degreeOfUse: number; holds?: Slot[] } | null;
type Gear = { boots: Slot; tool: Slot; weapon: Slot; armor: Slot; misc: Slot[] };
const NO_GEAR: Gear = { boots: null, tool: null, weapon: null, armor: null, misc: [null, null, null, null] };
const held = (goodType: number): Slot => ({ goodType, degreeOfUse: 0 });
/** Provisions packed of `goods`. */
const packed = (...goods: number[]): Slot => ({
  goodType: GOOD_PROVISIONS,
  degreeOfUse: 0,
  holds: goods.map(held),
});

function man(
  id: number,
  jobType: number | null,
  gear: Partial<Gear> = {},
  components: Readonly<Record<string, unknown>> = {},
  player = HUMAN_PLAYER,
): EntitySnapshot {
  return {
    id,
    components: {
      Settler: { tribe: PRIMARY_TRIBE, jobType },
      Person: { person: true },
      Owner: { player },
      Equipment: { ...NO_GEAR, ...gear },
      ...components,
    },
  };
}

const content = createSceneSim(sandboxScene).content;
const HUNTER_TRACK = content.jobExperience.find((track) => track.jobType === JOB_HUNTER)?.typeId ?? 0;
/** Raw skill that reads 95 percent on any track. */
const SKILL_XP_AT_95_PCT = 9_090;
const FULL_FIGHT = {
  SettlerProgress: {
    experience: [[systems.FIGHT_EXPERIENCE_TYPE.PERSONAL, systems.FIGHT_EXPERIENCE_FULL_UNITS]],
  },
};

describe('assistantShortagesOf', () => {
  it('counts the grown men of the seat without the switch goods, by group', () => {
    const snapshot = snapshotOf([
      man(1, JOB_COLLECTOR),
      man(2, JOB_COLLECTOR, { boots: held(GOOD_SHOES) }),
      man(3, JOB_SOLDIER),
      man(4, JOB_SOLDIER, { misc: [held(GOOD_AMULET_STRENGTH), null, null, null] }),
      man(5, JOB_COLLECTOR, {}, {}, RIVAL_PLAYER), // another seat's man
      man(6, JOB_CIVILIST, {}, { Female: { female: true } }), // wears nothing
      man(7, JOB_COLLECTOR, {}, { Age: { ticks: 0, asOf: null } }), // a child
      man(8, JOB_HERO), // keeps the arms its job carries
      man(9, null), // jobless: the ladder never plans him
      man(10, JOB_CIVILIST, { boots: held(GOOD_SHOES) }),
    ]);
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER);
    expect(shortages.giveBoots).toEqual({ lacking: 3, byGroup: { civilians: 0, workers: 1, soldiers: 2 } });
    expect(shortages.giveStrengthAmulet).toEqual({
      lacking: 4,
      byGroup: { civilians: 1, workers: 2, soldiers: 1 },
    });
    expect(shortages.giveMead).toEqual({ lacking: 5, byGroup: { civilians: 1, workers: 2, soldiers: 2 } });
    // A battle draught is the soldiers' alone.
    const soldiersAlone = { lacking: 2, byGroup: { civilians: 0, workers: 0, soldiers: 2 } };
    expect(shortages.giveBerserkerBrew).toEqual(soldiersAlone);
    expect(shortages.giveAgility).toEqual(soldiersAlone);
    expect(shortages.givePoison).toEqual(soldiersAlone);
    expect(shortages.giveDesertCloak).toEqual(soldiersAlone);
    expect(shortages.giveGreekFire.lacking).toBe(0); // no use without a bow
    // No soldier is sent for beer: a soldier's company bar does not fall.
    expect(shortages.giveBeer).toEqual({ lacking: 3, byGroup: { civilians: 1, workers: 2, soldiers: 0 } });
  });

  it("leaves out of a battle draught's count the soldiers whose weapon its line turns off", () => {
    const snapshot = snapshotOf([
      man(1, JOB_SOLDIER, { weapon: held(GOOD_BOW_LONG) }),
      man(2, JOB_SOLDIER, { weapon: held(GOOD_SWORD_SHORT) }),
      man(3, JOB_SOLDIER),
    ]);
    const off = (id: string) => (id === 'giveAgility' ? [GOOD_SWORD_SHORT] : []);
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER, off);
    expect(shortages.giveAgility.byGroup.soldiers).toBe(1); // nor does it help the bowman
    expect(shortages.giveMead.byGroup.soldiers).toBe(3);
  });

  it("counts for a battle draught only the soldiers whose weapon it does something for, as each man's own gear reads", () => {
    const men = [
      man(1, JOB_SOLDIER, { weapon: held(GOOD_BOW_LONG) }),
      man(2, JOB_SOLDIER, { weapon: held(GOOD_SWORD_SHORT) }),
      man(3, JOB_SOLDIER, { weapon: held(GOOD_SWORD_SHORT), misc: [held(GOOD_JAVELIN), null, null, null] }),
      man(4, JOB_SOLDIER, { misc: [held(GOOD_MEAD), held(GOOD_MEAD), held(GOOD_MEAD), held(GOOD_MEAD)] }),
      man(5, JOB_COLLECTOR, { misc: [held(GOOD_PARCHMENT), null, null, null] }),
      man(6, JOB_CIVILIST, { boots: held(GOOD_SHOES) }),
      man(7, JOB_HERO),
      man(8, JOB_CIVILIST, {}, { Female: { female: true } }),
      man(9, JOB_COLLECTOR, {}, { Age: { ticks: 0, asOf: null } }),
    ];
    const gear = men.map((e) =>
      giveSwitchGearOf(snapshotOf([e]), content, e, (e.components.Settler as { jobType: number }).jobType),
    );
    const lacking = (id: GiveSwitchId): number[] =>
      gear.flatMap(({ lacks }, at) => (lacks.includes(id) ? [men[at]?.id ?? 0] : []));
    expect(lacking('giveBerserkerBrew')).toEqual([2, 3]);
    expect(lacking('giveGreekFire')).toEqual([1]);
    expect(lacking('giveJavelins')).toEqual([2]);
    expect(lacking('giveMead')).toEqual([1, 2, 3, 5, 6]);
    expect(gear[4]?.holds).toEqual(['giveParchment']);
    // The residents window lists by the men, the assistant counts by the tallies.
    const shortages = assistantShortagesOf(snapshotOf(men), content, HUMAN_PLAYER);
    for (const id of GIVE_SWITCH_IDS) expect(lacking(id), id).toHaveLength(shortages[id].lacking);
  });

  it('counts a workshop trade of the fallback catalogue, whose job ids are the highest, as his own gear reads', () => {
    const workshopJobs = content.jobs.map((job) => job.typeId).filter((job) => job >= WORKER_SLOT_JOB_BASE);
    expect(workshopJobs).not.toHaveLength(0);
    for (const job of workshopJobs) {
      const e = man(1, job);
      const shortages = assistantShortagesOf(snapshotOf([e]), content, HUMAN_PLAYER);
      const counted = GIVE_SWITCH_IDS.filter((id) => shortages[id].lacking > 0);
      expect(counted, `job ${job}`).toEqual(giveSwitchGearOf(snapshotOf([e]), content, e, job).lacks);
    }
  });

  it('takes what his provisions hold for the goods a man carries', () => {
    const e = man(1, JOB_SOLDIER, { misc: [packed(GOOD_FOOD_SIMPLE), null, null, null] });
    const { lacks, holds } = giveSwitchGearOf(snapshotOf([e]), content, e, JOB_SOLDIER);
    expect(holds).toEqual(['giveFood']);
    expect(lacks).not.toContain('giveFood');
    expect(lacks).toContain('giveMead');
  });

  it('names the weapons the men of the seat hold', () => {
    const snapshot = snapshotOf([
      man(1, JOB_SOLDIER, { weapon: held(GOOD_BOW_LONG) }),
      man(2, JOB_SOLDIER),
      man(3, JOB_SOLDIER, { weapon: held(GOOD_SWORD_SHORT) }, {}, RIVAL_PLAYER),
    ]);
    expect([...heldWeaponsOf(snapshot, HUMAN_PLAYER)]).toEqual([GOOD_BOW_LONG]);
    expect(heldWeaponsOf(snapshot, null).size).toBe(0);
  });

  it('counts for a thrown good the soldiers whose weapon its line serves, the bowmen only once it names them', () => {
    const snapshot = snapshotOf([
      man(1, JOB_SOLDIER, { weapon: held(GOOD_BOW_LONG) }),
      man(2, JOB_SOLDIER, { weapon: held(GOOD_SWORD_SHORT) }),
      man(3, JOB_SOLDIER, { weapon: held(GOOD_SWORD_SHORT), misc: [held(GOOD_JAVELIN), null, null, null] }),
      man(4, JOB_SOLDIER),
      man(5, JOB_COLLECTOR),
    ]);
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER);
    expect(shortages.giveJavelins).toEqual({
      lacking: 1,
      byGroup: { civilians: 0, workers: 0, soldiers: 1 },
    });
    expect(shortages.giveThrowingAxes).toEqual({
      lacking: 2,
      byGroup: { civilians: 0, workers: 0, soldiers: 2 },
    });
    const served = assistantShortagesOf(snapshot, content, HUMAN_PLAYER, () => [GOOD_SWORD_SHORT]);
    expect(served.giveJavelins.byGroup.soldiers).toBe(1); // the bowman, and no bare-handed soldier
    const bowman = man(1, JOB_SOLDIER, { weapon: held(GOOD_BOW_LONG) });
    expect(giveSwitchGearOf(snapshotOf([bowman]), content, bowman, JOB_SOLDIER).lacks).not.toContain(
      'giveJavelins',
    );
    expect(giveSwitchGearOf(snapshotOf([bowman]), content, bowman, JOB_SOLDIER, () => []).lacks).toContain(
      'giveJavelins',
    );
  });

  it('pools a tool switch over the working trades alone, all of them workers', () => {
    const snapshot = snapshotOf([
      man(1, JOB_COLLECTOR),
      man(2, JOB_COLLECTOR, { tool: held(GOOD_TOOL_IRON) }),
      man(3, JOB_SOLDIER),
      man(4, JOB_SCOUT),
      man(5, JOB_CIVILIST),
    ]);
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER);
    // The iron-tooled collector's slot is taken, so he lacks the wooden tool no more than the iron one.
    const one = { lacking: 1, byGroup: { civilians: 0, workers: 1, soldiers: 0 } };
    expect(shortages.giveIronTools).toEqual(one);
    expect(shortages.giveWoodenTools).toEqual(one);
    expect(shortages.giveBoots.lacking).toBe(5);
  });

  it('pools the parchment over soldiers, civilians and the trades that learn, a scout aside', () => {
    const snapshot = snapshotOf([
      man(1, JOB_HUNTER),
      man(2, JOB_HUNTER, { misc: [held(GOOD_PARCHMENT), null, null, null] }),
      man(3, JOB_COLLECTOR),
      man(4, JOB_CARRIER),
      man(5, JOB_TRADER), // the fallback catalogue has no track for his trade
      man(6, JOB_SOLDIER),
      man(7, JOB_SCOUT),
      man(8, JOB_CIVILIST),
      man(9, JOB_SOLDIER, {}, FULL_FIGHT), // has learned all a fight teaches
      man(10, JOB_COLLECTOR, {}, FULL_FIGHT), // still learns at work
    ]);
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER);
    expect(shortages.giveParchment).toEqual({
      lacking: 6,
      byGroup: { civilians: 1, workers: 4, soldiers: 1 },
    });
    expect(shortages.giveMead.byGroup.soldiers).toBe(2);
    const veteran = man(9, JOB_SOLDIER, {}, FULL_FIGHT);
    expect(giveSwitchGearOf(snapshot, content, veteran, JOB_SOLDIER).lacks).not.toContain('giveParchment');
  });

  it('leaves the men past the experience limit out of the parchment, in the count and in their own gear', () => {
    const skilled = (id: number, xp: number, gear: Partial<Gear> = {}) =>
      man(id, JOB_HUNTER, gear, { SettlerProgress: { experience: [], skill: [[HUNTER_TRACK, xp]] } });
    const men = [man(1, JOB_HUNTER), skilled(2, SKILL_XP_AT_95_PCT)];
    const workersLacking = (limit?: number): number =>
      assistantShortagesOf(snapshotOf(men), content, HUMAN_PLAYER, undefined, limit).giveParchment.byGroup
        .workers;
    expect(workersLacking(90)).toBe(1);
    expect(workersLacking()).toBe(2);
    // Past the limit he wants no second parchment either.
    const carrier = skilled(3, SKILL_XP_AT_95_PCT, { misc: [held(GOOD_PARCHMENT), null, null, null] });
    const pairs = assistantShortagesOf(snapshotOf([carrier]), content, HUMAN_PLAYER, undefined, 90, () => 2);
    expect(pairs.giveParchment.lacking).toBe(0);
    const lacks = (limit?: number): boolean =>
      giveSwitchGearOf(
        snapshotOf(men),
        content,
        skilled(2, SKILL_XP_AT_95_PCT),
        JOB_HUNTER,
        undefined,
        limit,
      ).lacks.includes('giveParchment');
    expect(lacks(90)).toBe(false);
    expect(lacks()).toBe(true);
  });

  it('gives every carried good that more than one group takes its group switches', () => {
    const men = snapshotOf([man(1, JOB_COLLECTOR), man(2, JOB_SOLDIER), man(3, JOB_CIVILIST)]);
    const shortages = assistantShortagesOf(men, content, HUMAN_PLAYER);
    const shared = GIVE_SWITCH_IDS.filter(
      (id) =>
        id !== 'giveBoots' && Object.values(shortages[id].byGroup).filter((count) => count > 0).length > 1,
    );
    expect([...shared].sort()).toEqual([...AUDIENCE_SWITCH_IDS].sort());
    expect(shared).toContain('giveParchment');
  });

  it('counts nobody whose slot is taken: full misc rows, boots of another kind', () => {
    const FUR_BOOTS = GOOD_SHOES + 1; // any other boots good: the slot is taken whatever it holds
    const snapshot = snapshotOf([
      man(1, JOB_COLLECTOR, { boots: held(FUR_BOOTS) }),
      man(2, JOB_COLLECTOR, {
        misc: [held(GOOD_MEAD), held(GOOD_AMULET_STRENGTH), held(GOOD_MEAD), held(GOOD_MEAD)],
      }),
      man(3, JOB_COLLECTOR, { misc: [held(GOOD_MEAD), null, null, null] }),
    ]);
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER);
    expect(shortages.giveBoots.lacking).toBe(2);
    expect(shortages.giveHealingPotions.lacking).toBe(2); // the full row needs nothing more
    expect(shortages.giveMead.lacking).toBe(1);
    expect(shortages.giveStrengthAmulet.lacking).toBe(2);
  });

  it('counts soldiers alone for food, by what their provisions hold', () => {
    const snapshot = snapshotOf([
      man(1, JOB_COLLECTOR),
      man(2, JOB_CIVILIST),
      man(3, JOB_SOLDIER),
      man(4, JOB_SOLDIER, { misc: [packed(GOOD_FOOD_SIMPLE, GOOD_MEAD), null, null, null] }),
      man(5, JOB_SOLDIER, { misc: [packed(GOOD_FOOD_SIMPLE, GOOD_FOOD_SIMPLE), null, null, null] }),
    ]);
    const soldiersLacking = (soldiers: number) => ({
      lacking: soldiers,
      byGroup: { civilians: 0, workers: 0, soldiers },
    });
    const shortages = assistantShortagesOf(snapshot, content, HUMAN_PLAYER);
    expect(shortages.giveFood).toEqual(soldiersLacking(1));
    expect(shortages.giveMead).toEqual({
      lacking: 4,
      byGroup: { civilians: 1, workers: 1, soldiers: 2 },
    });
    // With two pieces to a man, the one who has a single piece lacks the other.
    const unitsOf = (id: GiveSwitchId): number => (id === 'giveFood' ? 2 : 1);
    const pairs = assistantShortagesOf(snapshot, content, HUMAN_PLAYER, undefined, undefined, unitsOf);
    expect(pairs.giveFood).toEqual(soldiersLacking(2));
    expect(pairs.giveMead).toEqual(shortages.giveMead);
  });
});

describe('WEAPON_LINE_SWITCH_IDS', () => {
  it('lists the give switches whose goods have a weapon line in the content', () => {
    const lined = new Set(
      content.goods.filter((good) => systems.hasWeaponLine(good.equip)).map(({ id }) => id),
    );
    const switches = GIVE_SWITCH_IDS.filter((id) => GIVE_SWITCH_GOODS[id].some((good) => lined.has(good)));
    expect([...WEAPON_LINE_SWITCH_IDS].sort()).toEqual([...switches].sort());
  });
});

describe('switchCarriersOf', () => {
  it('counts who carries a good among the men it does something for, the soldiers apart', () => {
    const bag = (...goods: number[]): Pick<Gear, 'misc'> => ({ misc: [...goods.map(held), null, null] });
    const snapshot = snapshotOf([
      man(1, JOB_SOLDIER, bag(GOOD_MEAD, GOOD_MEAD)),
      man(2, JOB_SOLDIER, { misc: [packed(GOOD_FOOD_SIMPLE, GOOD_MEAD), held(GOOD_MEAD), null, null] }),
      man(3, JOB_SOLDIER, { misc: [packed(GOOD_FOOD_SIMPLE, GOOD_MEAD), null, null, null] }),
      man(4, JOB_SOLDIER),
      man(5, JOB_COLLECTOR, { ...bag(GOOD_PARCHMENT), boots: held(GOOD_SHOES), tool: held(GOOD_TOOL_IRON) }),
      man(6, JOB_CIVILIST, bag(GOOD_MEAD)),
      man(7, JOB_SCOUT),
      man(8, JOB_HERO),
      man(9, JOB_CIVILIST, {}, { Female: { female: true } }),
      man(10, JOB_COLLECTOR, {}, { Age: { ticks: 0, asOf: null } }),
      man(11, JOB_COLLECTOR, bag(GOOD_MEAD), {}, RIVAL_PLAYER),
    ]);
    const switches = ['giveMead', 'giveBoots', 'giveIronTools', 'giveParchment'] as const;
    const carriers = switchCarriersOf(snapshot, content, HUMAN_PLAYER, switches);
    expect(Object.fromEntries(carriers)).toEqual({
      giveMead: { soldiers: { carrying: 3, men: 4 }, settlers: { carrying: 1, men: 3 } },
      giveBoots: { soldiers: { carrying: 0, men: 4 }, settlers: { carrying: 1, men: 3 } },
      // Neither a soldier, a scout nor a man without a trade works with a tool.
      giveIronTools: { soldiers: { carrying: 0, men: 0 }, settlers: { carrying: 1, men: 1 } },
      // A scout learns nothing from a parchment.
      giveParchment: { soldiers: { carrying: 0, men: 4 }, settlers: { carrying: 1, men: 2 } },
    });
  });
});

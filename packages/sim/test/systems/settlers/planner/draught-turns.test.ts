import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  AssistantDraughtOrders,
  addPerson,
  Equipment,
  ensureEquipment,
  Owner,
  Position,
  Stance,
  Stockpile,
  setNeedsEnabled,
  setSettlerJob,
  writeEquipSlot,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx, Simulation } from '../../../../src/index.js';
import { defaultStance, WEAPON_MAIN_TYPE } from '../../../../src/systems/readviews/index.js';
import { armedContent } from '../../../fixtures/content/armed.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { grassCellMap, waterColumnMap } from '../../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const SOLDIER = 31;
const PLAYER = 0;
/** The weapon goods this suite appends, each with the class a soldier holding it is played as. */
const LONG_SWORD = 70;
const SHORT_SWORD = 71;
const LONG_SWORDSMAN = 72;
const SHORT_SWORDSMAN = 73;
const WARD_POTION = 74;
const LONG_BOW = 75;
const BOWMAN = 76;
const JAVELIN = 77;
const ARROW = 1;
const LONG_DAMAGE = 60;
const SHORT_DAMAGE = 30;
/** Enough ticks for a scan beat plus a fetch across the small map. */
const ERRAND_TICKS = 600;
const MAP_W = 16;
const MAP_H = 6;
/** The column a river test floods, between the store's bank and the far one. */
const RIVER_X = 6;
const NEAR_BANK_X = 8;
const FAR_BANK_X = 2;

function sword(typeId: number, goodType: number, jobType: number, damage: number) {
  return {
    typeId,
    id: `test_sword_${typeId}`,
    tribeType: VIKING,
    jobType,
    goodType,
    mainType: WEAPON_MAIN_TYPE.SWORD,
    minRange: 1,
    maxRange: 2,
    damage: { '0': damage },
  };
}

function lineContent(): ContentSet {
  const base = armedContent();
  return parseContentSet(
    withLooks({
      ...base,
      goods: [
        ...base.goods,
        { typeId: LONG_SWORD, id: 'test_long_sword', weight: 1, equip: { category: 'weapon' } },
        { typeId: SHORT_SWORD, id: 'test_short_sword', weight: 1, equip: { category: 'weapon' } },
        {
          typeId: WARD_POTION,
          id: 'test_ward_potion',
          weight: 0,
          equip: {
            category: 'misc',
            wears: true,
            uses: 2,
            agility: { seconds: 10, dodgeChancePct: 50, hasteSeconds: 5, walkPacePct: 130 },
          },
        },
        { typeId: LONG_BOW, id: 'test_long_bow', weight: 1, equip: { category: 'weapon' } },
        {
          typeId: JAVELIN,
          id: 'test_javelin',
          weight: 0,
          equip: {
            category: 'misc',
            wears: true,
            uses: 3,
            thrown: {
              minRange: 3,
              maxRange: 7,
              cooldownSeconds: 10,
              munitionType: ARROW,
              clip: 'spear',
              speed: 8,
              damage: { '0': LONG_DAMAGE },
            },
          },
        },
      ],
      jobs: [
        ...base.jobs,
        { typeId: LONG_SWORDSMAN, id: 'test_long_swordsman', plays: { profession: SOLDIER, armed: true } },
        { typeId: SHORT_SWORDSMAN, id: 'test_short_swordsman', plays: { profession: SOLDIER, armed: true } },
        { typeId: BOWMAN, id: 'test_bowman', plays: { profession: SOLDIER, armed: true } },
      ],
      weapons: [
        ...base.weapons,
        sword(LONG_SWORD, LONG_SWORD, LONG_SWORDSMAN, LONG_DAMAGE),
        sword(SHORT_SWORD, SHORT_SWORD, SHORT_SWORDSMAN, SHORT_DAMAGE),
        {
          ...sword(LONG_BOW, LONG_BOW, BOWMAN, SHORT_DAMAGE),
          mainType: WEAPON_MAIN_TYPE.BOW,
          munitionType: ARROW,
        },
      ],
    }),
  );
}

function setup(stock: number, { river = false, good = WARD_POTION, secondWeapon = LONG_SWORD } = {}) {
  const map = river ? waterColumnMap(MAP_W, MAP_H, RIVER_X) : grassCellMap(MAP_W, MAP_H);
  const sim = new Simulation({ seed: 1, content: lineContent(), map });
  setNeedsEnabled(sim.world, false);
  const man = (y: number, x = FAR_BANK_X): Entity => {
    const e = sim.world.create();
    sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
    const sated = fx.fromInt(0);
    addPerson(sim.world, e, {
      tribe: VIKING,
      jobType: WOODCUTTER,
      hunger: sated,
      fatigue: sated,
      piety: sated,
      enjoyment: sated,
    });
    sim.world.add(e, Owner, { player: PLAYER });
    return e;
  };
  const soldier = (y: number, weapon: number, x = FAR_BANK_X): Entity => {
    const e = man(y, x);
    setSettlerJob(sim.world, e, SOLDIER);
    sim.world.add(e, Stance, { mode: defaultStance(sim.world, sim.content, e), anchorCell: null });
    ensureEquipment(sim.world, e);
    writeEquipSlot(sim.world, e, 'weapon', 0, { goodType: weapon, degreeOfUse: fx.fromInt(0) });
    return e;
  };
  // The short sword is made first, so the pass weighs him first.
  const short = soldier(1, SHORT_SWORD, river ? NEAR_BANK_X : FAR_BANK_X);
  const second = soldier(3, secondWeapon);
  const woodcutter = man(5);
  const pile = sim.world.create();
  sim.world.add(pile, Position, { x: fx.fromInt(12), y: fx.fromInt(3) });
  sim.world.add(pile, Stockpile, { amounts: new Map([[good, stock]]) });
  sim.world.add(pile, Owner, { player: PLAYER });
  sim.enqueueSetup({ kind: 'setAssistantGrant', player: PLAYER, goodType: good, enabled: true });
  const carries = (e: Entity): boolean =>
    sim.world.tryGet(e, Equipment)?.misc.some((slot) => slot?.goodType === good) === true;
  const line = (order: readonly number[], off: readonly number[] = []): void =>
    sim.enqueueSetup({
      kind: 'setAssistantDraughtOrder',
      player: PLAYER,
      goodType: good,
      order,
      off,
    });
  return { sim, short, second, woodcutter, carries, line };
}

describe('weapon line turns', () => {
  it('serves the stronger weapon first by default, and no one who is not a fighter', () => {
    const { sim, short, second: long, woodcutter, carries } = setup(1);
    sim.run(ERRAND_TICKS);
    expect([carries(long), carries(short), carries(woodcutter)]).toEqual([true, false, false]);
  });

  it('serves the weapon the line puts first while the stock is short', () => {
    const { sim, short, second: long, carries, line } = setup(1);
    line([SHORT_SWORD, LONG_SWORD]);
    sim.run(ERRAND_TICKS);
    expect([carries(short), carries(long)]).toEqual([true, false]);
  });

  it('serves every place once the stock covers them all', () => {
    const { sim, short, second: long, woodcutter, carries } = setup(3);
    sim.run(2 * ERRAND_TICKS);
    expect([carries(long), carries(short), carries(woodcutter)]).toEqual([true, true, false]);
  });

  it('never serves a weapon the line leaves off', () => {
    const { sim, short, second: long, carries, line } = setup(3);
    line([LONG_SWORD, SHORT_SWORD], [SHORT_SWORD]);
    sim.run(2 * ERRAND_TICKS);
    expect([carries(long), carries(short)]).toEqual([true, false]);
  });

  it('holds no unit back for an earlier place that cannot reach the store', () => {
    const { sim, short, second: long, carries } = setup(1, { river: true });
    sim.run(ERRAND_TICKS);
    expect([carries(short), carries(long)]).toEqual([true, false]);
  });

  it('keeps the default line when a command names other goods', () => {
    const { sim, line } = setup(1);
    line([LONG_SWORD]);
    sim.run(1);
    expect(sim.assistantDraughtOrders(PLAYER)).toContainEqual({
      goodType: WARD_POTION,
      order: [LONG_SWORD, SHORT_SWORD],
      off: [],
    });
  });

  it('hands a thrown good to no bowman until the line turns his bow on', () => {
    const bowman = { good: JAVELIN, secondWeapon: LONG_BOW };
    const byDefault = setup(3, bowman);
    expect(byDefault.sim.assistantDraughtOrders(PLAYER)).toContainEqual({
      goodType: JAVELIN,
      order: [LONG_SWORD, SHORT_SWORD, LONG_BOW],
      off: [LONG_BOW],
    });
    byDefault.sim.run(2 * ERRAND_TICKS);
    const { short, second, woodcutter } = byDefault;
    expect([short, second, woodcutter].map(byDefault.carries)).toEqual([true, false, false]);

    const turnedOn = setup(1, bowman);
    turnedOn.line([LONG_BOW, LONG_SWORD, SHORT_SWORD]);
    turnedOn.sim.run(ERRAND_TICKS);
    expect([turnedOn.short, turnedOn.second].map(turnedOn.carries)).toEqual([false, true]);
  });

  it('keeps every weapon of a thrown good on once the player turns them on, and drops the entry at default', () => {
    const { sim, line } = setup(0, { good: JAVELIN });
    const order = [LONG_SWORD, SHORT_SWORD, LONG_BOW];
    const lineOf = () => sim.assistantDraughtOrders(PLAYER).find((held) => held.goodType === JAVELIN);
    line(order);
    sim.run(1);
    expect(lineOf()?.off).toEqual([]);
    line(order, [LONG_BOW]);
    sim.run(1);
    expect(lineOf()?.off).toEqual([LONG_BOW]);
    expect([...sim.world.query(AssistantDraughtOrders)]).toEqual([]);
  });
});

import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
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
/** Two sword goods this suite appends, each with the class a soldier holding it is played as. */
const LONG_SWORD = 70;
const SHORT_SWORD = 71;
const LONG_SWORDSMAN = 72;
const SHORT_SWORDSMAN = 73;
const WARD_POTION = 74;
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

function draughtContent(): ContentSet {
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
      ],
      jobs: [
        ...base.jobs,
        { typeId: LONG_SWORDSMAN, id: 'test_long_swordsman', plays: { profession: SOLDIER, armed: true } },
        { typeId: SHORT_SWORDSMAN, id: 'test_short_swordsman', plays: { profession: SOLDIER, armed: true } },
      ],
      weapons: [
        ...base.weapons,
        sword(LONG_SWORD, LONG_SWORD, LONG_SWORDSMAN, LONG_DAMAGE),
        sword(SHORT_SWORD, SHORT_SWORD, SHORT_SWORDSMAN, SHORT_DAMAGE),
      ],
    }),
  );
}

function setup(stock: number, river = false) {
  const map = river ? waterColumnMap(MAP_W, MAP_H, RIVER_X) : grassCellMap(MAP_W, MAP_H);
  const sim = new Simulation({ seed: 1, content: draughtContent(), map });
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
  const long = soldier(3, LONG_SWORD);
  const woodcutter = man(5);
  const pile = sim.world.create();
  sim.world.add(pile, Position, { x: fx.fromInt(12), y: fx.fromInt(3) });
  sim.world.add(pile, Stockpile, { amounts: new Map([[WARD_POTION, stock]]) });
  sim.world.add(pile, Owner, { player: PLAYER });
  sim.enqueueSetup({ kind: 'setAssistantGrant', player: PLAYER, goodType: WARD_POTION, enabled: true });
  const carries = (e: Entity): boolean =>
    sim.world.tryGet(e, Equipment)?.misc.some((slot) => slot?.goodType === WARD_POTION) === true;
  const line = (order: readonly number[], off: readonly number[] = []): void =>
    sim.enqueueSetup({
      kind: 'setAssistantDraughtOrder',
      player: PLAYER,
      goodType: WARD_POTION,
      order,
      off,
    });
  return { sim, short, long, woodcutter, carries, line };
}

describe('battle draught turns', () => {
  it('serves the stronger weapon first by default, and no one who is not a fighter', () => {
    const { sim, short, long, woodcutter, carries } = setup(1);
    sim.run(ERRAND_TICKS);
    expect([carries(long), carries(short), carries(woodcutter)]).toEqual([true, false, false]);
  });

  it('serves the weapon the line puts first while the stock is short', () => {
    const { sim, short, long, carries, line } = setup(1);
    line([SHORT_SWORD, LONG_SWORD]);
    sim.run(ERRAND_TICKS);
    expect([carries(short), carries(long)]).toEqual([true, false]);
  });

  it('serves every place once the stock covers them all', () => {
    const { sim, short, long, woodcutter, carries } = setup(3);
    sim.run(2 * ERRAND_TICKS);
    expect([carries(long), carries(short), carries(woodcutter)]).toEqual([true, true, false]);
  });

  it('never serves a weapon the line leaves off', () => {
    const { sim, short, long, carries, line } = setup(3);
    line([LONG_SWORD, SHORT_SWORD], [SHORT_SWORD]);
    sim.run(2 * ERRAND_TICKS);
    expect([carries(long), carries(short)]).toEqual([true, false]);
  });

  it('holds no unit back for an earlier place that cannot reach the store', () => {
    const { sim, short, long, carries } = setup(1, true);
    sim.run(ERRAND_TICKS);
    expect([carries(short), carries(long)]).toEqual([true, false]);
  });

  it('keeps the default line when a command names other goods', () => {
    const { sim, line } = setup(1);
    line([LONG_SWORD]);
    sim.run(1);
    expect(sim.assistantDraughtOrders(PLAYER)).toEqual([
      { goodType: WARD_POTION, order: [LONG_SWORD, SHORT_SWORD], off: [] },
    ]);
  });
});

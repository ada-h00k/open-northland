import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Equipment } from '../../../../src/components/index.js';
import { ZERO } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import type { Simulation } from '../../../../src/index.js';
import { AI_PROFILES } from '../../../../src/systems/computer-player/difficulty.js';
import {
  SHOP_INPUT_RESERVE,
  WEAPON_ORDER_STOCK_MARGIN,
  weaponOrderChanges,
} from '../../../../src/systems/computer-player/workforce/recruit-weapons.js';
import { WEAPON_MAIN_TYPE } from '../../../../src/systems/readviews/index.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { aiSim, armedContent, ctxOf, makeAiSeat, SEAT, SWORD, SWORDSMAN, VIKING } from '../support.js';

const LONG_SWORD = 42;
const LONG_SWORDSMAN = 35;
const PLENTY = 20;

const LONG_FIRST = [LONG_SWORD, SWORD];
const SHORT_FIRST = [SWORD, LONG_SWORD];

/** {@link armedContent} with a long sword beside the short one. */
function twoSwordsContent(): ContentSet {
  const base = armedContent();
  return parseContentSet({
    ...base,
    goods: [...base.goods, { typeId: LONG_SWORD, id: 'sword_long', weight: 1 }],
    jobs: [...base.jobs, { typeId: LONG_SWORDSMAN, id: 'soldier_sword_long', baseJob: 31 }],
    weapons: [
      ...base.weapons,
      {
        typeId: 8,
        id: 'viking_sword_long',
        tribeType: VIKING,
        jobType: LONG_SWORDSMAN,
        mainType: WEAPON_MAIN_TYPE.SWORD,
        goodType: LONG_SWORD,
        minRange: 1,
        maxRange: 2,
        damage: { '0': 3800 },
      },
    ],
  });
}

describe('the sword a recruit of a viking seat shops for first', () => {
  /** {@link aiSim}'s viking seat, whose lean is one short sword in two. */
  function vikingSeat(): Simulation {
    const sim = aiSim(1, twoSwordsContent());
    makeAiSeat(sim, SEAT);
    sim.step();
    return sim;
  }

  function men(sim: Simulation, longs: number, shorts: number): Entity[] {
    return Array.from({ length: longs + shorts }, (_, i) => {
      const e = settlerAt(sim, { jobType: SWORDSMAN });
      const weapon = { goodType: i < longs ? LONG_SWORD : SWORD, degreeOfUse: ZERO };
      sim.world.add(e, Equipment, { boots: null, tool: null, weapon, armor: null, misc: [] });
      return e;
    });
  }

  /** The order a decision leaves standing with `field` men, `swords` short ones in store and the goods the
   *  seat's workshops take. */
  function decided(sim: Simulation, field: Entity[], swords = PLENTY, taken: number[] = []) {
    const stock = new Map([
      [SWORD, swords],
      [LONG_SWORD, PLENTY],
    ]);
    const changes = weaponOrderChanges(
      sim.world,
      { ...ctxOf(sim, sim.tick), content: sim.content },
      SEAT,
      AI_PROFILES.hard,
      { units: (good) => stock.get(good) ?? 0 },
      () => new Set(taken),
      () => field,
    );
    for (const change of changes) {
      sim.enqueueSetup({ kind: 'setAssistantWeaponOrder', player: SEAT, ...change });
    }
    sim.step();
    return sim.assistantWeaponOrder(SEAT, 'trainSword');
  }

  it('is the kind the field lacks, held while the mix lies within its slack', () => {
    const sim = vikingSeat();
    expect(decided(sim, men(sim, 0, 0))).toEqual(LONG_FIRST);
    expect(decided(sim, men(sim, 6, 0))).toEqual(SHORT_FIRST);
    expect(decided(sim, men(sim, 6, 6))).toEqual(SHORT_FIRST);
    expect(decided(sim, men(sim, 6, 12))).toEqual(LONG_FIRST);
    expect(decided(sim, men(sim, 6, 6))).toEqual(LONG_FIRST);
  });

  it('leaves a workshop its last short swords, and takes them up again once they are stocked past those', () => {
    const sim = vikingSeat();
    const field = men(sim, 6, 0);
    expect(decided(sim, field)).toEqual(SHORT_FIRST);
    expect(decided(sim, field, SHOP_INPUT_RESERVE)).toEqual(SHORT_FIRST);
    const mint = [SWORD];
    expect(decided(sim, field, SHOP_INPUT_RESERVE, mint)).toEqual(LONG_FIRST);
    expect(decided(sim, field, SHOP_INPUT_RESERVE + 1, mint)).toEqual(LONG_FIRST);
    expect(decided(sim, field, SHOP_INPUT_RESERVE + WEAPON_ORDER_STOCK_MARGIN, mint)).toEqual(SHORT_FIRST);
  });

  it('goes back to the default with the military module', () => {
    const sim = vikingSeat();
    expect(decided(sim, men(sim, 6, 0))).toEqual(SHORT_FIRST);
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true, modules: { military: false } });
    sim.step();
    expect(sim.assistantWeaponOrder(SEAT, 'trainSword')).toEqual(LONG_FIRST);
  });
});

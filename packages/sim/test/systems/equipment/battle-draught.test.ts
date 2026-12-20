import { parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import { draughtWeaponGoods } from '../../../src/systems/equipment/battle-draught.js';
import { WEAPON_MAIN_TYPE } from '../../../src/systems/readviews/index.js';
import { AXE_SOLDIER, armedContent } from '../../fixtures/content/armed.js';
import { withLooks } from '../../fixtures/content/looks.js';

const VIKING = 1;
/** A sword and a bow good this suite appends, with their weapon rows. */
const SWORD = 70;
const BOW = 71;
const SWORD_WEAPON = 70;
const BOW_WEAPON = 71;
const ARROW = 1;
/** A rage draught, an arrow ward and a burning-shots good this suite appends. */
const RAGE = 72;
const WARD = 73;
const FIRE = 74;
const DAMAGE = 40;
const USES = 2;

function lineContent() {
  const base = armedContent();
  const weapon = (typeId: number, goodType: number, mainType: number) => ({
    typeId,
    id: `test_weapon_${typeId}`,
    tribeType: VIKING,
    jobType: AXE_SOLDIER,
    goodType,
    mainType,
    minRange: 1,
    maxRange: 2,
    damage: { '0': DAMAGE },
  });
  const misc = (typeId: number, effect: object) => ({
    typeId,
    id: `test_draught_${typeId}`,
    weight: 0,
    equip: { category: 'misc', wears: true, uses: USES, ...effect },
  });
  return parseContentSet(
    withLooks({
      ...base,
      goods: [
        ...base.goods,
        { typeId: SWORD, id: 'test_sword', weight: 1, equip: { category: 'weapon' } },
        { typeId: BOW, id: 'test_bow', weight: 1, equip: { category: 'weapon' } },
        misc(RAGE, {
          rage: {
            seconds: 10,
            attackPacePct: 150,
            walkPacePct: 120,
            damageTakenPct: 50,
            spentSeconds: 4,
            spentAttackPacePct: 80,
            spentWalkPacePct: 60,
          },
        }),
        misc(WARD, { arrowWard: { seconds: 10, chancePct: 50, soundType: 80 } }),
        misc(FIRE, { burningShots: true }),
      ],
      weapons: [
        ...base.weapons,
        weapon(SWORD_WEAPON, SWORD, WEAPON_MAIN_TYPE.SWORD),
        { ...weapon(BOW_WEAPON, BOW, WEAPON_MAIN_TYPE.BOW), munitionType: ARROW },
      ],
    }),
  );
}

it('lists the weapons a battle draught works for: a rage the melee ones, burning shots those that shoot', () => {
  const content = lineContent();
  expect(draughtWeaponGoods(content, RAGE)).toEqual([SWORD]);
  expect(draughtWeaponGoods(content, WARD)).toEqual([SWORD, BOW]);
  expect(draughtWeaponGoods(content, FIRE)).toEqual([BOW]);
});

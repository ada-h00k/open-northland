import { parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import { defaultWeaponLine } from '../../../src/systems/equipment/weapon-line.js';
import { WEAPON_MAIN_TYPE } from '../../../src/systems/readviews/index.js';
import { AXE_SOLDIER, armedContent } from '../../fixtures/content/armed.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { COLD_FIRE } from '../../fixtures/fire.js';

const VIKING = 1;
/** A sword and a bow good this suite appends, with their weapon rows. */
const SWORD = 70;
const BOW = 71;
const SWORD_WEAPON = 70;
const BOW_WEAPON = 71;
const ARROW = 1;
/** A rage draught, an agility draught, a burning-shots good, a poison, a thrown good and a hiding cloak this suite
 *  appends. */
const RAGE = 72;
const AGILITY = 73;
const FIRE = 74;
const POISON = 75;
const JAVELIN = 76;
const CLOAK = 77;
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
        misc(AGILITY, { agility: { seconds: 10, dodgeChancePct: 50, hasteSeconds: 5, walkPacePct: 130 } }),
        misc(FIRE, { burningShots: COLD_FIRE }),
        misc(POISON, { poisonOnHit: { damagePct: 50, seconds: 5, healingPct: 50 } }),
        misc(JAVELIN, {
          thrown: {
            minRange: 3,
            maxRange: 7,
            cooldownSeconds: 10,
            munitionType: ARROW,
            clip: 'spear',
            speed: 8,
            damage: { '0': DAMAGE },
          },
        }),
        {
          typeId: CLOAK,
          id: 'test_cloak',
          weight: 0,
          equip: { category: 'misc', wears: false, hidesAfterSeconds: 10 },
        },
      ],
      weapons: [
        ...base.weapons,
        weapon(SWORD_WEAPON, SWORD, WEAPON_MAIN_TYPE.SWORD),
        { ...weapon(BOW_WEAPON, BOW, WEAPON_MAIN_TYPE.BOW), munitionType: ARROW },
      ],
    }),
  );
}

it('lists the weapons a battle draught works for: a rage and an agility the melee ones, burning shots those that shoot, a poison all', () => {
  const content = lineContent();
  expect(defaultWeaponLine(content, RAGE)).toEqual({ order: [SWORD], off: [] });
  expect(defaultWeaponLine(content, AGILITY)).toEqual({ order: [SWORD], off: [] });
  expect(defaultWeaponLine(content, FIRE)).toEqual({ order: [BOW], off: [] });
  expect(defaultWeaponLine(content, POISON)).toEqual({ order: [SWORD, BOW], off: [] });
});

it('lists every weapon for a thrown good, those that shoot off, and none for a good without a line', () => {
  const content = lineContent();
  expect(defaultWeaponLine(content, JAVELIN)).toEqual({ order: [SWORD, BOW], off: [BOW] });
  expect(defaultWeaponLine(content, SWORD)).toEqual({ order: [], off: [] });
});

it('serves those who shoot before the rest with a good that hides who keeps still', () => {
  expect(defaultWeaponLine(lineContent(), CLOAK)).toEqual({ order: [BOW, SWORD], off: [] });
});

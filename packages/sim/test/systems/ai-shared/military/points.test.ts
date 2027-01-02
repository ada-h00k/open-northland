import { type ContentSet, IR_VERSION, parseContentSet, type WeaponType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Equipment, Health } from '../../../../src/components/index.js';
import { ZERO } from '../../../../src/core/fixed.js';
import { Simulation } from '../../../../src/index.js';
import { fighterPoints, unitPoints } from '../../../../src/systems/ai-shared/military/points.js';
import { HUMAN_HITPOINTS } from '../../../../src/systems/lifecycle/unit-health.js';
import { ARMOR_MATERIAL, WEAPON_MAIN_TYPE } from '../../../../src/systems/readviews/index.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';

const VIKING = 1;

const ATTACK_ATOMIC = 81;
const ATTACK_EVENT = 25;
const SHORT_SWORDSMAN = 34;
const SHORT_BOWMAN = 40;

const POISON = 50;
const GREEK_FIRE = 51;
const BERSERKER_BREW = 52;
const AGILITY = 53;
const JAVELIN = 54;
const BALM = 55;
const FIRE_AMULET = 56;
/** A jar of Greek fire whose shots may light the man they hit as well. */
const LIGHTING_JAR = 57;

/** The viking sword, spear and bow rows with the real columns (material 0 bare, 1 wool, 2 leather, 3 chain,
 *  4 plate) and the ticks of their trades' attack clips. */
const WEAPONS = [
  {
    job: 32,
    id: 'wooden_spear',
    mainType: WEAPON_MAIN_TYPE.SPEAR,
    good: 39,
    clip: 27,
    damage: [2400, 1200, 1530, 360, 360],
  },
  {
    job: 33,
    id: 'iron_spear',
    mainType: WEAPON_MAIN_TYPE.SPEAR,
    good: 40,
    clip: 27,
    damage: [3800, 1900, 2420, 950, 2090],
  },
  {
    job: SHORT_SWORDSMAN,
    id: 'short_sword',
    mainType: WEAPON_MAIN_TYPE.SWORD,
    good: 41,
    clip: 12,
    damage: [1280, 640, 815, 320, 320],
  },
  {
    job: 35,
    id: 'long_sword',
    mainType: WEAPON_MAIN_TYPE.SWORD,
    good: 42,
    clip: 29,
    damage: [3800, 1900, 2420, 2090, 950],
  },
  {
    job: SHORT_BOWMAN,
    id: 'short_bow',
    mainType: WEAPON_MAIN_TYPE.BOW,
    good: 37,
    clip: 12,
    damage: [385, 185, 245, 100, 100],
  },
  {
    job: 41,
    id: 'long_bow',
    mainType: WEAPON_MAIN_TYPE.BOW,
    good: 38,
    clip: 28,
    damage: [700, 355, 475, 315, 315],
  },
] as const;

const columns = (damage: readonly number[]) => Object.fromEntries(damage.map((d, i) => [String(i), d]));
/** What the short sword's shield keeps off its bearer. */
const SHIELD = { damageTakenPct: 85, arrowBlock: { chancePct: 35, soundType: 80 } };

function soldierContent(): ContentSet {
  const misc = (typeId: number, effect: object) => ({
    typeId,
    id: `battle_good_${typeId}`,
    equip: { category: 'misc', wears: true, uses: 2, ...effect },
  });
  return parseContentSet(
    withLooks({
      manifest: { version: IR_VERSION, generatedFrom: { data: 'synthetic-test-fixture' }, locale: 'eng' },
      goods: [
        ...WEAPONS.map((w) => ({ typeId: w.good, id: w.id })),
        misc(POISON, { poisonOnHit: { damagePct: 35, seconds: 4, healingPct: 50 } }),
        misc(GREEK_FIRE, { burningShots: true }),
        misc(LIGHTING_JAR, {
          burningShots: true,
          shotFire: {
            chancePct: 20,
            fire: {
              damage: 0,
              ignitePct: 30,
              small: { burn: 150, seconds: 4 },
              big: { burn: 1500, seconds: 4 },
              unmailedPct: 200,
              house: { small: { burn: 80, seconds: 4 }, big: { burn: 800, seconds: 4 } },
              vehicle: { small: { burn: 20, seconds: 4 }, big: { burn: 200, seconds: 4 } },
            },
          },
        }),
        misc(BERSERKER_BREW, {
          rage: {
            seconds: 60,
            attackPacePct: 130,
            walkPacePct: 130,
            damageTakenPct: 75,
            spentSeconds: 15,
            spentAttackPacePct: 75,
            spentWalkPacePct: 75,
          },
        }),
        misc(AGILITY, { agility: { seconds: 30, dodgeChancePct: 70, hasteSeconds: 5, walkPacePct: 130 } }),
        misc(JAVELIN, {
          thrown: {
            clip: 'spear',
            minRange: 3,
            maxRange: 7,
            speed: 6,
            munitionType: 3,
            cooldownSeconds: 10,
            damage: columns([3000, 1500, 1900, 750, 750]),
          },
        }),
        misc(BALM, { mend: { kind: 'balm', hitpointsPerSecond: 100, seconds: 60, belowPct: 80 } }),
        misc(FIRE_AMULET, {
          fireOnHit: {
            damage: 15,
            ignitePct: 30,
            small: { burn: 150, seconds: 4 },
            big: { burn: 1500, seconds: 4 },
            unmailedPct: 200,
            house: { small: { burn: 80, seconds: 4 }, big: { burn: 800, seconds: 4 } },
            vehicle: { small: { burn: 20, seconds: 4 }, big: { burn: 200, seconds: 4 } },
          },
        }),
      ],
      jobs: [
        { typeId: 31, id: 'soldier_unarmed' },
        ...WEAPONS.map((w) => ({ typeId: w.job, id: `soldier_${w.id}`, baseJob: 31 })),
      ],
      buildings: [],
      atomicAnimations: WEAPONS.map((w) => ({
        id: `attack_${w.id}`,
        name: `attack_${w.id}`,
        length: w.clip,
        events: [{ at: 5, type: ATTACK_EVENT, value: 1 }],
      })),
      tribes: [
        {
          typeId: VIKING,
          id: 'viking',
          kind: 'civilization',
          atomicBindings: WEAPONS.map((w) => ({
            jobType: w.job,
            atomicId: ATTACK_ATOMIC,
            animation: `attack_${w.id}`,
          })),
        },
      ],
      weapons: WEAPONS.map((w) => ({
        typeId: w.job,
        id: w.id,
        tribeType: VIKING,
        jobType: w.job,
        mainType: w.mainType,
        goodType: w.good,
        minRange: 1,
        maxRange: 2,
        damage: columns(w.damage),
        ...(w.mainType === WEAPON_MAIN_TYPE.BOW ? { munitionType: 1, speed: 8 } : {}),
        ...(w.id === 'short_sword' ? SHIELD : {}),
      })),
    }),
  );
}

function weaponOf(content: ContentSet, id: string): WeaponType {
  const weapon = content.weapons.find((w) => w.id === id);
  if (weapon === undefined) throw new Error(`setup: no ${id}`);
  return weapon;
}

describe('fighter points', () => {
  const content = soldierContent();
  const shortSword = weaponOf(content, 'short_sword');
  const longSword = weaponOf(content, 'long_sword');

  it('scores a man in chain with a long sword above one in a tunic with a short sword', () => {
    const veteran = fighterPoints(content, longSword, ARMOR_MATERIAL.CHAIN);
    const recruit = fighterPoints(content, shortSword, ARMOR_MATERIAL.WOOL);
    expect(veteran).toBeGreaterThan(recruit);
  });

  it('orders the armours as the owner ranks them: none, leather, tunic, then chain and plate equal', () => {
    const wearing = (material: number) => fighterPoints(content, shortSword, material);
    expect(fighterPoints(content, shortSword, ARMOR_MATERIAL.NONE)).toBeLessThan(
      wearing(ARMOR_MATERIAL.LEATHER),
    );
    expect(wearing(ARMOR_MATERIAL.LEATHER)).toBeLessThan(wearing(ARMOR_MATERIAL.WOOL));
    expect(wearing(ARMOR_MATERIAL.WOOL)).toBeLessThan(wearing(ARMOR_MATERIAL.CHAIN));
    expect(wearing(ARMOR_MATERIAL.CHAIN)).toBe(wearing(ARMOR_MATERIAL.PLATE));
  });

  it('counts the battle goods in a man bag that work with his weapon', () => {
    const sim = new Simulation({ seed: 1, content });
    const pointsOf = (jobType: number, good: number | null): number => {
      const e = settlerAt(sim, { jobType });
      sim.world.add(e, Health, { hitpoints: HUMAN_HITPOINTS, max: HUMAN_HITPOINTS });
      const bag = good === null ? null : { goodType: good, degreeOfUse: ZERO };
      sim.world.add(e, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc: [bag] });
      return unitPoints(sim.world, ctxOf(sim), e);
    };
    const gains = (jobType: number): number[] => {
      const plain = pointsOf(jobType, null);
      return [POISON, GREEK_FIRE, BERSERKER_BREW, AGILITY, JAVELIN, BALM, FIRE_AMULET].filter(
        (good) => pointsOf(jobType, good) > plain,
      );
    };
    expect(gains(SHORT_SWORDSMAN)).toEqual([POISON, BERSERKER_BREW, AGILITY, JAVELIN, BALM, FIRE_AMULET]);
    expect(gains(SHORT_BOWMAN)).toEqual([POISON, GREEK_FIRE, BALM, FIRE_AMULET]);
    expect(pointsOf(SHORT_BOWMAN, LIGHTING_JAR)).toBeGreaterThan(pointsOf(SHORT_BOWMAN, GREEK_FIRE));
  });
});

import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import { BYZANTINE, EGYPTIAN, SARACEN } from '@open-northland/content/catalog/civilizations';
import {
  JOB_BUILDER,
  JOB_COLLECTOR,
  JOB_FISHER,
  JOB_SCOUT,
  JOB_SMITH,
  JOB_SOLDIER,
  JOB_SOLDIER_SWORD,
} from '@open-northland/content/catalog/jobs';
import { type ContentSet, GoodType } from '@open-northland/data';
import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  HOUSE,
  knowledgeContent,
  VIKING,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { FACTS, factText } from '../../../../src/hud/knowledge/facts/index.js';
import { CARRY_STEP_EXTRA_SECONDS } from '../../../../src/hud/knowledge/facts/work.js';

const GOOD = {
  stone: 3,
  wood: 5,
  iron: 6,
  gold: 7,
  coin: 8,
  crockery: 28,
  tool_iron: 32,
  armor_chain: 35,
  armor_plate: 36,
  spear_iron: 40,
  sword_short: 41,
  sword_long: 42,
  mead: 43,
} as const;

const GET_TRAINING_EVENT = 29;
const CHANGE_GOLD_EVENT = 30;
const COMMON_DRILL_POINTS = 25;
const BYZANTINE_DRILL_POINTS = 35;
const SWORD_DRAIN_UNITS = 30;
const CLIP_TICKS = 40;

const clip = (name: string, events: readonly { type: number; value: number }[]) => ({
  id: name,
  name,
  length: CLIP_TICKS,
  interruptible: false,
  events: events.map((event) => ({ at: 1, extended: false, ...event })),
});

const drillClip = (name: string, points: number) =>
  clip(name, [
    { type: CHANGE_GOLD_EVENT, value: -1 },
    { type: GET_TRAINING_EVENT, value: points },
  ]);

/** The thin Knowledge content with the five nations' bonus lines and the clips two of them live in. */
function nationContent(): ContentSet {
  const content = knowledgeContent();
  const hunger = systems.ATOMIC_EVENT_CHANNEL.HUNGER;
  const binding = (jobType: number, atomicId: number, animation: string) => ({
    jobType,
    atomicId,
    animation,
  });
  const viking = content.tribes.find((tribe) => tribe.typeId === VIKING);
  const frank = content.tribes.find((tribe) => tribe.typeId === FRANK);
  if (viking === undefined || frank === undefined) throw new Error('fixture lacks a nation');
  return {
    ...content,
    goods: [
      ...content.goods,
      ...GoodType.array().parse(
        Object.entries(GOOD)
          .filter(([, typeId]) => !content.goods.some((good) => good.typeId === typeId))
          .map(([id, typeId]) => ({ typeId, id })),
      ),
    ],
    tribes: [
      ...content.tribes.filter((tribe) => tribe !== viking && tribe !== frank),
      {
        ...viking,
        atomicBindings: [
          ...viking.atomicBindings,
          binding(JOB_SOLDIER_SWORD, ATTACK_ATOMIC, 'viking_sword_attack'),
          binding(JOB_SOLDIER, systems.COIN_DRILL_ATOMIC_ID, 'viking_soldier_train'),
        ],
        nation: {
          carryUnits: {},
          productionBonusTenths: { [GOOD.mead]: 5 },
          workPacePct: [
            { jobType: JOB_FISHER, pct: 125, goodTypes: [] },
            { jobType: JOB_COLLECTOR, pct: 125, goodTypes: [GOOD.wood] },
          ],
          carryFreeGoods: { [JOB_COLLECTOR]: [GOOD.wood] },
          experienceCurvePct: {},
          fightExperiencePct: 200,
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
      {
        ...frank,
        atomicBindings: [binding(JOB_SOLDIER_SWORD, ATTACK_ATOMIC, 'frank_sword_attack')],
        nation: {
          carryUnits: {},
          productionBonusTenths: { [GOOD.sword_short]: 5, [GOOD.armor_plate]: 5 },
          workPacePct: [],
          carryFreeGoods: {},
          experienceCurvePct: { [JOB_SMITH]: 200 },
          huntCadaverPct: 150,
          childFoodExtra: 1,
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
      {
        ...frank,
        typeId: BYZANTINE,
        id: 'byzantine',
        atomicBindings: [binding(JOB_SOLDIER, systems.COIN_DRILL_ATOMIC_ID, 'byzantine_soldier_train')],
        nation: {
          carryUnits: {},
          productionBonusTenths: { [GOOD.coin]: 5 },
          workPacePct: [],
          carryFreeGoods: {},
          experienceCurvePct: {},
          childFoodExtra: 1,
          soldierDrillLimit: 100,
          fightExperiencePct: 50,
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
      {
        ...frank,
        typeId: SARACEN,
        id: 'saracen',
        nation: {
          carryUnits: {},
          productionBonusTenths: {},
          workPacePct: [],
          carryFreeGoods: {},
          experienceCurvePct: {},
          jobSightNodes: { [JOB_SCOUT]: 36 },
          soldierWalkDrainPct: 50,
          houseAnyGround: [HOUSE.well],
        },
      },
      {
        ...frank,
        typeId: EGYPTIAN,
        id: 'egypt',
        nation: {
          carryUnits: {},
          productionBonusTenths: { [GOOD.crockery]: 5 },
          workPacePct: [
            { jobType: JOB_BUILDER, pct: 125, goodTypes: [] },
            { jobType: JOB_COLLECTOR, pct: 150, goodTypes: [GOOD.stone, GOOD.iron, GOOD.gold] },
          ],
          carryFreeGoods: { [JOB_COLLECTOR]: [GOOD.stone, GOOD.iron, GOOD.gold] },
          experienceCurvePct: {},
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
    ],
    atomicAnimations: [
      ...content.atomicAnimations,
      clip('viking_sword_attack', []),
      clip('frank_sword_attack', [{ type: hunger, value: -SWORD_DRAIN_UNITS }]),
      drillClip('viking_soldier_train', COMMON_DRILL_POINTS),
      drillClip('byzantine_soldier_train', BYZANTINE_DRILL_POINTS),
    ],
  };
}

const OPTIONAL_FACT_NAMES = Object.keys(FACTS).filter((name) => FACTS[name]?.optional === true);

describe('nation facts', () => {
  it('read every bonus the nations carry', () => {
    const base = createKnowledgeBase(nationContent());
    const read = (name: string) => factText(name, base);
    expect({
      fish: read('nation.viking.fishPacePct'),
      wood: read('nation.viking.woodPacePct'),
      woodCarry: read('nation.viking.woodCarrySaved'),
      fishCarry: read('nation.viking.fishCarrySaved'),
      mead: read('nation.viking.meadBonus'),
      vikingFight: read('nation.viking.fightXpFactor'),
      vikingCombat: read('nation.viking.combatPct'),
      cadaver: read('nation.frank.cadaverPct'),
      sword: read('nation.frank.swordShortBonus'),
      spear: read('nation.frank.spearIronBonus'),
      curve: read('nation.frank.workshopCurveFactor'),
      frankChild: read('nation.frank.childFood'),
      coin: read('nation.byzantine.coinBonus'),
      drillLimit: read('nation.byzantine.drillLimit'),
      coinPoints: read('nation.byzantine.coinPoints'),
      byzantineFight: read('nation.byzantine.fightXpFactor'),
      scout: read('nation.saracen.scoutSight'),
      march: read('nation.saracen.soldierWalkDrainPct'),
      saracenWell: read('nation.saracen.wellAnyGround') !== undefined,
      egyptWell: read('nation.egypt.wellAnyGround') !== undefined,
      build: read('nation.egypt.buildPacePct'),
      gold: read('nation.egypt.goldPacePct'),
      crockery: read('nation.egypt.crockeryBonus'),
    }).toEqual({
      fish: '25',
      wood: '25',
      woodCarry: factText('step.carryExtra', base),
      fishCarry: undefined,
      mead: '0,5',
      vikingFight: '2',
      vikingCombat: '0',
      cadaver: '50',
      sword: '0,5',
      spear: undefined,
      curve: '2',
      frankChild: '3',
      coin: '0,5',
      drillLimit: '100',
      coinPoints: String(BYZANTINE_DRILL_POINTS),
      byzantineFight: '0,5',
      scout: '36',
      march: '50',
      saracenWell: true,
      egyptWell: false,
      build: '25',
      gold: '50',
      crockery: '0,5',
    });
    expect(CARRY_STEP_EXTRA_SECONDS).toBeGreaterThan(0);
  });

  it('read nothing for nations without traits, so their article blocks hide', () => {
    const base = createKnowledgeBase(knowledgeContent());
    expect(OPTIONAL_FACT_NAMES.filter((name) => factText(name, base) !== undefined)).toEqual([]);
  });
});

import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import { BYZANTINE, EGYPTIAN, SARACEN } from '@open-northland/content/catalog/civilizations';
import {
  JOB_BUILDER,
  JOB_CIVILIST,
  JOB_COLLECTOR,
  JOB_FISHER,
  JOB_SCOUT,
  JOB_SMITH,
  JOB_SOLDIER,
  JOB_SOLDIER_SWORD,
} from '@open-northland/content/catalog/jobs';
import { type ContentSet, GoodType } from '@open-northland/data';
import { systems } from '@open-northland/sim';
import { FRANK, HOUSE, knowledgeContent, VIKING } from '../../../content/test/support/knowledge-content.js';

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
export const BYZANTINE_DRILL_POINTS = 35;
const SWORD_DRAIN_UNITS = 30;
/** 5% of Energy and 3% of Stamina a minute over {@link CLIP_TICKS}, rounded as in the data pack. */
const VIKING_SWORD_HUNGER_UNITS = 28;
const VIKING_SWORD_REST_UNITS = 17;
const CLIP_TICKS = 40;
const MAKE_LOVE_ATOMIC = 78;
/** Longer than the time of a tribe that binds no clip of its own. */
export const SLOW_COUPLE_TICKS = 480;
const ARROW_IN_ARMOUR_SOUND = 77;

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
export function nationContent(): ContentSet {
  const content = knowledgeContent();
  const { HUNGER: hunger, REST: rest } = systems.ATOMIC_EVENT_CHANNEL;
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
          workPacePct: [
            { jobType: JOB_FISHER, pct: 125, goodTypes: [] },
            { jobType: JOB_COLLECTOR, pct: 125, goodTypes: [GOOD.wood] },
          ],
          carryFreeGoods: { [JOB_COLLECTOR]: [GOOD.wood] },
          carryPairs: [],
          experienceMaxPct: {},
          fightExperiencePct: 200,
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
      {
        ...frank,
        atomicBindings: [
          binding(JOB_SOLDIER_SWORD, ATTACK_ATOMIC, 'frank_sword_attack'),
          binding(JOB_CIVILIST, MAKE_LOVE_ATOMIC, 'frank_civilist_make_love'),
        ],
        nation: {
          workPacePct: [],
          carryFreeGoods: {},
          carryPairs: [],
          experienceMaxPct: { [JOB_SMITH]: 125 },
          huntCadaverPct: 150,
          slaughterYieldPct: 60,
          jobSightNodes: {},
          houseAnyGround: [],
        },
        soldier: {
          damageTakenPct: { '0': 92, '1': 92, '2': 92, '3': 92, '4': 92 },
          arrowBlock: { chancePct: 10, soundType: ARROW_IN_ARMOUR_SOUND },
          stepTicks: 1,
        },
      },
      {
        ...frank,
        typeId: BYZANTINE,
        id: 'byzantine',
        practiceHouses: [HOUSE.school],
        templeRites: {
          goodType: GOOD.coin,
          gracePerUnit: 50,
          graceMax: 2500,
          divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
          goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 95 },
        },
        atomicBindings: [binding(JOB_SOLDIER, systems.COIN_DRILL_ATOMIC_ID, 'byzantine_soldier_train')],
        nation: {
          workPacePct: [],
          carryFreeGoods: {},
          carryPairs: [],
          experienceMaxPct: {},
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
        mixedHerd: { alongPct: [100, 40, 15], limit: 22 },
        soldier: { damageTakenPct: { '3': 110, '4': 110 }, stepTicks: -1 },
        nation: {
          workPacePct: [],
          carryFreeGoods: {},
          carryPairs: [],
          experienceMaxPct: {},
          jobSightNodes: { [JOB_SCOUT]: 31 },
          houseAnyGround: [HOUSE.well],
        },
      },
      {
        ...frank,
        typeId: EGYPTIAN,
        id: 'egypt',
        nation: {
          workPacePct: [
            { jobType: JOB_BUILDER, pct: 125, goodTypes: [] },
            { jobType: JOB_COLLECTOR, pct: 150, goodTypes: [GOOD.stone, GOOD.iron, GOOD.gold] },
          ],
          carryFreeGoods: { [JOB_COLLECTOR]: [GOOD.stone, GOOD.iron, GOOD.gold] },
          carryPairs: [JOB_BUILDER],
          experienceMaxPct: {},
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
    ],
    atomicAnimations: [
      ...content.atomicAnimations,
      clip('viking_sword_attack', [
        { type: hunger, value: -VIKING_SWORD_HUNGER_UNITS },
        { type: rest, value: -VIKING_SWORD_REST_UNITS },
      ]),
      { ...clip('frank_civilist_make_love', []), length: SLOW_COUPLE_TICKS },
      clip('frank_sword_attack', [
        { type: hunger, value: -SWORD_DRAIN_UNITS },
        { type: rest, value: -SWORD_DRAIN_UNITS },
      ]),
      drillClip('viking_soldier_train', COMMON_DRILL_POINTS),
      drillClip('byzantine_soldier_train', BYZANTINE_DRILL_POINTS),
    ],
  };
}

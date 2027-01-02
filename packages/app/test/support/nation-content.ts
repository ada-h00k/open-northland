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
import { systems, TICKS_PER_SECOND } from '@open-northland/sim';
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
export const COMMON_DRILL_POINTS = 20;
export const BYZANTINE_DRILL_POINTS = 45;
/** What a minute of swinging the sword takes of each bar on top of the time, in percent. */
export const SWORD_DRAIN_PCT = 6;
export const VIKING_SWORD_DRAIN_PCT = { hunger: 3, rest: 1 } as const;
const CLIPS_PER_MINUTE = 10;
const CLIP_TICKS = (60 * TICKS_PER_SECOND) / CLIPS_PER_MINUTE;
const PERCENT = 100;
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

/** The event of a clip that takes `pct` of the bar of `channel` a minute. */
const drain = (channel: number, pct: number) => ({
  type: channel,
  value: -(pct * systems.NEED_RESERVE_UNITS) / (PERCENT * CLIPS_PER_MINUTE),
});

const drillClip = (name: string, points: number) =>
  clip(name, [
    { type: CHANGE_GOLD_EVENT, value: -1 },
    { type: GET_TRAINING_EVENT, value: points },
  ]);

/** The thin Knowledge content with the five nations' bonus lines and the clips two of them live in. The
 *  numbers are invented, round and far from the data pack's: no balance pass moves them. */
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
            { jobType: JOB_FISHER, pct: 140, goodTypes: [] },
            { jobType: JOB_COLLECTOR, pct: 160, goodTypes: [GOOD.wood] },
          ],
          carryFreeGoods: { [JOB_COLLECTOR]: [GOOD.wood] },
          carryPairs: [],
          experienceMaxPct: {},
          fightExperiencePct: 300,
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
          experienceMaxPct: { [JOB_SMITH]: 140 },
          huntCadaverPct: 170,
          slaughterYieldPct: 20,
          jobSightNodes: {},
          houseAnyGround: [],
        },
        soldier: {
          damageTakenPct: { '0': 70, '1': 70, '2': 70, '3': 70, '4': 70 },
          arrowBlock: { chancePct: 30, soundType: ARROW_IN_ARMOUR_SOUND },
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
          gracePerUnit: 40,
          graceMax: 3000,
          divineCare: { seconds: 60, leftPct: 20, graceAtTen: 50 },
          goldenAge: { seconds: 180, bonusTenths: 3, graceAtTen: 80 },
        },
        atomicBindings: [binding(JOB_SOLDIER, systems.COIN_DRILL_ATOMIC_ID, 'byzantine_soldier_train')],
        nation: {
          workPacePct: [],
          carryFreeGoods: {},
          carryPairs: [],
          experienceMaxPct: {},
          soldierDrillLimit: 80,
          fightExperiencePct: 40,
          jobSightNodes: {},
          houseAnyGround: [],
        },
      },
      {
        ...frank,
        typeId: SARACEN,
        id: 'saracen',
        mixedHerd: { alongPct: [90, 50, 10], limit: 30 },
        soldier: { damageTakenPct: { '3': 130, '4': 130 }, stepTicks: -1 },
        nation: {
          workPacePct: [],
          carryFreeGoods: {},
          carryPairs: [],
          experienceMaxPct: {},
          jobSightNodes: { [JOB_SCOUT]: 50 },
          houseAnyGround: [HOUSE.well],
        },
      },
      {
        ...frank,
        typeId: EGYPTIAN,
        id: 'egypt',
        nation: {
          workPacePct: [
            { jobType: JOB_BUILDER, pct: 130, goodTypes: [] },
            { jobType: JOB_COLLECTOR, pct: 180, goodTypes: [GOOD.stone, GOOD.iron, GOOD.gold] },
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
        drain(hunger, VIKING_SWORD_DRAIN_PCT.hunger),
        drain(rest, VIKING_SWORD_DRAIN_PCT.rest),
      ]),
      { ...clip('frank_civilist_make_love', []), length: SLOW_COUPLE_TICKS },
      clip('frank_sword_attack', [drain(hunger, SWORD_DRAIN_PCT), drain(rest, SWORD_DRAIN_PCT)]),
      drillClip('viking_soldier_train', COMMON_DRILL_POINTS),
      drillClip('byzantine_soldier_train', BYZANTINE_DRILL_POINTS),
    ],
  };
}

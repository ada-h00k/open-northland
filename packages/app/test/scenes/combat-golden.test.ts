import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import {
  CORE_INVARIANTS,
  checkInvariants,
  components,
  type Entity,
  fx,
  type MilitaryMode,
  type Simulation,
  systems,
} from '@open-northland/sim';
import { ARMED, type SoldierSpawn, spawnSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { createSceneSim } from '../../src/scenes/runtime.js';
import { goodBySlug } from '../../src/scenes/sandbox-queries.js';
import type { SceneWorld } from '../../src/scenes/types.js';

/**
 * The combat golden: one seeded fight over the sandbox catalog's extracted `weapons.ini` and
 * `armortypes.ini` rows, pinning the final state hash and the ordered hit trace. The hash says that combat
 * changed; the trace says which blow changed and when, with the hitpoints it left.
 *
 * Each lane pairs a blue striker with a red civilian ordered to DEFEND. Civilians hold their ground,
 * turn and return fist blows. The lanes cover short sword against wool and chain, long sword against
 * leather and plate, iron spear against plate, and both bows at range. Melee attackers approach from
 * different sides, so facing, interruptions and rising fight experience affect subsequent blows.
 * Far off, a swordsman wearing strength and critical-hit amulets fights a rival with the defence amulet,
 * while a wounded civilian regenerates alone. The trace also includes regeneration between blows.
 */

const BLUE = 0;
const LANE_RED = 1;
const DUEL_RED = 2;

const MAP_W = 64;
const MAP_H = 60;

/** The lanes' victims stand in one column. Eight cells (sixteen nodes) between lanes puts each victim past
 *  an idle civilian's twelve-node walk to a chat partner, so none leaves its lane. */
const TARGET_X = 10;
const LANE_PITCH = 8;
const FIRST_LANE_Y = 3;
/** Where a striker starts, in cells from its victim: the side it strikes from. */
const FROM_EAST = { dx: 2, dy: 0 } as const;
const FROM_WEST = { dx: -2, dy: 0 } as const;
const FROM_NORTH_EAST = { dx: 1, dy: -2 } as const;
/** Inside each bow's band, past its dead zone. */
const SHORT_BOW_STANDOFF = { dx: -6, dy: 0 } as const;
const LONG_BOW_STANDOFF = { dx: -8, dy: 0 } as const;

interface Lane {
  readonly striker: SoldierSpawn;
  readonly armor: string | null;
  readonly from: { readonly dx: number; readonly dy: number };
}
const LANES: readonly Lane[] = [
  { striker: ARMED.shortSword, armor: 'armor_wool', from: FROM_EAST },
  { striker: ARMED.longSword, armor: 'armor_leather', from: FROM_WEST },
  { striker: ARMED.shortSword, armor: 'armor_chain', from: FROM_EAST },
  { striker: ARMED.longSword, armor: 'armor_plate', from: FROM_NORTH_EAST },
  { striker: ARMED.ironSpear, armor: 'armor_plate', from: FROM_EAST },
  { striker: ARMED.shortBow, armor: 'armor_leather', from: SHORT_BOW_STANDOFF },
  { striker: ARMED.longBow, armor: 'armor_plate', from: LONG_BOW_STANDOFF },
];

/** Forty cells east of the lanes, past the alarm's reach, so neither fight answers the other. */
const DUEL_Y = 10;
const CHAMPION_X = 52;
const RIVAL_X = 55;
const CHAMPION_AMULETS = ['amulet_strength', 'amulet_crithit'];
const RIVAL_AMULETS = ['amulet_defense'];

const CONVALESCENT = { x: 58, y: 40 } as const;
const CONVALESCENT_WOUND_SHARE = 2;

const { Equipment, Health, MISC_EQUIP_SLOTS, Stance } = components;

function dress(sim: Simulation, e: Entity, armor: string | null, amulets: readonly string[]): void {
  const whole = fx.fromInt(0);
  const misc = Array.from({ length: MISC_EQUIP_SLOTS }, (_, slot) => {
    const slug = amulets[slot];
    return slug === undefined ? null : { goodType: goodBySlug(sim, slug), degreeOfUse: whole };
  });
  // A soldier keeps the weapon he was made holding, which plays him as its class.
  const weapon = sim.world.tryGet(e, Equipment)?.weapon;
  sim.world.add(e, Equipment, {
    boots: null,
    tool: null,
    weapon: weapon === null || weapon === undefined ? null : { ...weapon },
    armor: armor === null ? null : { goodType: goodBySlug(sim, armor), degreeOfUse: whole },
    misc,
  });
}

function setStance(sim: Simulation, e: Entity, mode: MilitaryMode): void {
  const stance = sim.world.mut(e, Stance);
  stance.mode = mode;
  stance.anchorCell = null;
}

/** A fighter that stands where it is once its order is done, instead of joining another lane. */
function holdGround(sim: Simulation, e: Entity): void {
  setStance(sim, e, systems.MILITARY_MODE.IGNORE);
}

/** A civilian ordered to defend his ground fights back with his tribe’s bare hands. */
function standAndDefend(sim: Simulation, e: Entity): void {
  setStance(sim, e, systems.MILITARY_MODE.DEFEND);
}

function build(sim: Simulation): void {
  for (const [i, lane] of LANES.entries()) {
    const y = FIRST_LANE_Y + i * LANE_PITCH;
    const victim = spawnSettlerDirect(sim, JOB_CIVILIST, TARGET_X, y, LANE_RED);
    dress(sim, victim, lane.armor, []);
    standAndDefend(sim, victim);
    const striker = spawnSettlerDirect(sim, lane.striker, TARGET_X + lane.from.dx, y + lane.from.dy, BLUE);
    holdGround(sim, striker);
    sim.enqueueSetup({ kind: 'attackUnit', entity: striker, target: victim });
  }
  const champion = spawnSettlerDirect(sim, ARMED.shortSword, CHAMPION_X, DUEL_Y, BLUE);
  dress(sim, champion, null, CHAMPION_AMULETS);
  const rival = spawnSettlerDirect(sim, ARMED.shortSword, RIVAL_X, DUEL_Y, DUEL_RED);
  dress(sim, rival, null, RIVAL_AMULETS);

  const convalescent = spawnSettlerDirect(sim, JOB_CIVILIST, CONVALESCENT.x, CONVALESCENT.y, BLUE);
  holdGround(sim, convalescent);
  const health = sim.world.mut(convalescent, Health);
  health.hitpoints = Math.trunc(health.max / CONVALESCENT_WOUND_SHARE);
}

const COMBAT_GOLDEN: SceneWorld = { seed: 17, terrain: grassTerrain(MAP_W, MAP_H), build };

interface CombatRun {
  readonly hash: string;
  /** `tick:kind:striker>target:hitpoints left`, a miss as `tick:miss:shooter`, a death as `tick:died:entity`. */
  readonly trace: readonly string[];
  readonly invariantViolations: readonly string[];
}

function hitpointsOf(sim: Simulation, e: Entity): string {
  const health = sim.world.tryGet(e, Health);
  return health === undefined ? 'gone' : String(health.hitpoints);
}

function runCombat(ticks: number): CombatRun {
  const sim = createSceneSim(COMBAT_GOLDEN);
  const trace: string[] = [];
  const invariantViolations: string[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.step();
    for (const ev of sim.events.current()) {
      if (ev.kind === 'combatHit') {
        trace.push(`${sim.tick}:hit:${ev.attacker}>${ev.target}:${hitpointsOf(sim, ev.target)}`);
      } else if (ev.kind === 'projectileHit') {
        trace.push(`${sim.tick}:shot:${ev.shooter}>${ev.target}:${hitpointsOf(sim, ev.target)}`);
      } else if (ev.kind === 'projectileMissed') {
        trace.push(`${sim.tick}:miss:${ev.shooter}`);
      } else if (ev.kind === 'settlerDied') {
        trace.push(`${sim.tick}:died:${ev.entity}`);
      }
    }
    if (invariantViolations.length === 0) {
      const v = checkInvariants(sim.world, sim.content, CORE_INVARIANTS);
      if (v.length > 0) invariantViolations.push(`tick ${sim.tick}: ${v.join('; ')}`);
    }
  }
  return { hash: sim.hashState(), trace, invariantViolations };
}

describe('golden: a seeded fight over the extracted weapon and armor rows', () => {
  const TICKS = 400;
  let run: CombatRun | undefined;
  const combat = (): CombatRun => (run ??= runCombat(TICKS));

  // Entities: each lane's victim then its striker, lane by lane (1/2 short sword on wool, 3/4 long sword
  // on leather, 5/6 short sword on chain, 7/8 long sword on plate, 9/10 iron spear on plate, 11/12 short
  // bow on leather, 13/14 long bow on plate), then 15 the amuleted champion, 16 its rival, 17 the
  // convalescent. Hitpoints are read after the tick, so a victim between blows shows its regeneration.
  // Civilians now return 400-point fist blows, changing facing, hit interruptions and subsequent rolls.
  // The champion's first 1344 is 1600 x14/10 cut to 60% by the defence amulet, its second a critical
  // double of that, raised a little by fight experience; the rival's first 1600 is the plain short-sword
  // blow on bare cloth.
  const GOLDEN_TRACE: readonly string[] = [
    '19:miss:12',
    '26:hit:2>1:4200',
    '26:hit:3>4:4600',
    '26:hit:5>6:4600',
    '26:hit:6>5:4601',
    '27:hit:10>9:2910',
    '27:hit:1>2:4602',
    '27:hit:7>8:4600',
    '29:shot:12>11:4600',
    '30:hit:9>10:4602',
    '33:hit:8>7:3958',
    '33:miss:14',
    '34:hit:4>3:2344',
    '34:hit:16>15:3400',
    '35:hit:15>16:2988',
    '38:hit:2>1:3413',
    '38:hit:6>5:4214',
    '40:shot:12>11:4212',
    '42:hit:3>4:4217',
    '42:hit:5>6:4217',
    '43:hit:1>2:4219',
    '43:hit:7>8:4217',
    '46:hit:9>10:4219',
    '46:hit:16>15:1813',
    '47:hit:15>16:1661',
    '50:hit:2>1:2626',
    '50:hit:6>5:3827',
    '51:shot:12>11:3825',
    '54:hit:10>9:849',
    '58:hit:3>4:3834',
    '58:hit:5>6:3834',
    '58:hit:16>15:226',
    '58:miss:14',
    '59:hit:1>2:3836',
    '59:hit:7>8:3834',
    '59:hit:15>16:gone',
    '59:died:16',
    '61:shot:12>11:3438',
    '62:hit:8>7:2945',
    '62:hit:2>1:1840',
    '62:hit:6>5:3441',
    '62:hit:9>10:3837',
    '63:hit:4>3:gone',
    '63:died:3',
    '72:shot:12>11:3053',
    '74:hit:2>1:1054',
    '74:hit:5>6:3452',
    '74:hit:6>5:3055',
    '75:hit:1>2:3454',
    '75:hit:7>8:3452',
    '78:hit:9>10:3454',
    '81:hit:10>9:gone',
    '81:died:9',
    '83:shot:12>11:2668',
    '84:shot:14>13:4640',
    '86:hit:2>1:267',
    '86:hit:6>5:2668',
    '90:hit:5>6:3069',
    '91:hit:8>7:1932',
    '91:hit:1>2:3072',
    '91:hit:7>8:3071',
    '98:hit:2>1:gone',
    '98:hit:6>5:2281',
    '98:hit:11>12:4401',
    '98:died:1',
    '106:hit:5>6:2686',
    '107:hit:7>8:2689',
    '109:shot:14>13:4307',
    '110:hit:6>5:1895',
    '113:shot:12>11:2305',
    '120:hit:8>7:919',
    '122:hit:5>6:2304',
    '122:hit:6>5:1509',
    '123:hit:7>8:2308',
    '130:hit:11>12:3834',
    '134:hit:6>5:1123',
    '135:shot:14>13:3977',
    '138:hit:5>6:1922',
    '139:hit:7>8:1926',
    '144:shot:12>11:1945',
    '145:hit:13>14:4502',
    '146:hit:6>5:738',
    '149:hit:8>7:gone',
    '149:died:7',
    '154:hit:5>6:1540',
    '158:hit:6>5:353',
    '162:hit:11>12:3265',
    '170:hit:5>6:1158',
    '170:hit:6>5:gone',
    '170:died:5',
    '175:shot:12>11:1587',
    '290:hit:11>12:2893',
    '290:shot:14>13:3779',
    '300:hit:13>14:4157',
    '304:shot:12>11:1330',
    '384:hit:11>12:2385',
    '398:shot:12>11:1040',
  ];

  it('holds every core invariant on every tick', () => {
    expect(combat().invariantViolations).toEqual([]);
  });

  it('matches the golden final state hash', () => {
    // Moves on any intentional combat change, including a new shape of the stored swing that leaves the
    // hit trace alone; name the change in the commit that moves it.
    expect(combat().hash).toBe('3452130e');
  });

  it('matches the golden hit trace', () => {
    expect(combat().trace).toEqual(GOLDEN_TRACE);
  });
});

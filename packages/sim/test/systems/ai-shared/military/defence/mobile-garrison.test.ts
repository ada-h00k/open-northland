import { describe, expect, it } from 'vitest';
import {
  Building,
  type ComputerDifficulty,
  JobAssignment,
  Owner,
  Settler,
} from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../src/index.js';
import { COMPUTER_DECISION_INTERVAL_TICKS } from '../../../../../src/systems/ai-shared/cadence.js';
import { homeBuildings } from '../../../../../src/systems/ai-shared/home-roster.js';
import { ROADS_SURVEYED_TICKS } from '../../../../../src/systems/ai-shared/military/approach/enemy-roads.js';
import {
  keepsMobileGarrison,
  mobileGarrisonOrders,
  seatRaiders,
} from '../../../../../src/systems/ai-shared/military/defence/index.js';
import { garrisonSlots } from '../../../../../src/systems/ai-shared/military/defence/posts.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';
import {
  ctxOf,
  HQ_TYPE,
  makeAiSeat,
  SCOUT,
  SEAT,
  TOWER_TYPE,
  VIKING,
} from '../../../computer-player/support.js';

const RIVAL = SEAT + 1;
const BOWMAN = 40;
const HOME = { x: 60, y: 40 };
/** The back tower goes up first, so only the danger can put it last. */
const BACK = { x: 38, y: 40 };
const FRONT = { x: 100, y: 40 };
const RIVAL_HOME = { x: 220, y: 40 };
/** Where an army on its way in from the rival is some forty nodes short of the front tower's bows, and farther
 *  from its door than any archer. */
const COMING_IN = { x: 168, y: 40 };
/** In reach of the front tower's bows, on a road to the base that keeps clear of them. */
const PAST_THE_TOWER = { x: 78, y: 70 };
const BY_THE_BASE = { x: HOME.x - 14, y: HOME.y + 14 };
/** Nearer the front tower's door than {@link PAST_THE_TOWER} and in sight of it. */
const BY_THE_TOWER = { x: 92, y: 50 };
/** South of the base, on a road that keeps clear of both towers, the back one nearer. */
const FROM_THE_SOUTH = { x: 48, y: 78 };
const SOUTH_OF_THE_BASE = { x: 52, y: 60 };
/** South of the base, some fifty nodes from the back tower: in reach of neither one's bows. */
const ABOUT_THE_BACK_TOWER = { x: 66, y: 78 };
/** Twice as far out on the same road, in sight of a scout only. */
const FAR_OUT = { x: 200, y: 40 };
/** Under the front tower's walls, nearer its door than the archers by the headquarters. */
const AT_THE_TOWER = { x: 110, y: 46 };

/** The seat between two towers of its own, its rival out east past the later one, `archers` standing at `stand`
 *  and `enemies` at `at`. */
function town(
  archers: number,
  enemies = 0,
  at = COMING_IN,
  difficulty: ComputerDifficulty = 'hard',
  stand = BY_THE_BASE,
) {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(260, 80) });
  const place = (type: number, spot: { x: number; y: number }, owner = SEAT): Entity => {
    const before = new Set(sim.world.query(Building));
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(sim.content, type, VIKING), ...spot, owner });
    sim.step();
    const placed = [...sim.world.query(Building)].find((e) => !before.has(e));
    if (placed === undefined) throw new Error('setup: a building was refused');
    return placed;
  };
  place(HQ_TYPE, HOME);
  place(HQ_TYPE, RIVAL_HOME, RIVAL);
  const back = place(TOWER_TYPE, BACK);
  const front = place(TOWER_TYPE, FRONT);
  makeAiSeat(sim, SEAT, { military: false }, difficulty);
  // The computer's first decision scans the map brief every start is read from.
  for (let i = 0; i < COMPUTER_DECISION_INTERVAL_TICKS; i++) sim.step();
  const band = (men: number, x: number, y: number, owner: number): void => {
    for (let i = 0; i < men; i++)
      sim.enqueueSetup({ kind: 'spawnSettler', jobType: BOWMAN, x: x + 2 * i, y, tribe: VIKING, owner });
  };
  band(archers, stand.x, stand.y, SEAT);
  band(enemies, at.x, at.y, RIVAL);
  sim.step();
  const men = [...sim.world.query(Settler)].filter((e) => sim.world.get(e, Owner).player === SEAT);
  const orders = (ready: readonly Entity[] = men, inAction: readonly Entity[] = []) => {
    const ctx = ctxOf(sim, ROADS_SURVEYED_TICKS);
    const { terrain, world } = sim;
    if (terrain === undefined) throw new Error('setup: no terrain');
    const owned = homeBuildings(world, ctx, SEAT);
    const raiders = seatRaiders(world, ctx, terrain, SEAT);
    const { commands } = mobileGarrisonOrders(world, ctx, terrain, SEAT, owned, ready, inAction, raiders);
    return {
      posted: commands.flatMap((c) => (c.kind === 'assignWorker' ? [c.building] : [])),
      out: commands.flatMap((c) => (c.kind === 'unassignWorker' ? [c.entity] : [])),
    };
  };
  const slots = [...garrisonSlots(sim.world, ctxOf(sim), front).values()].reduce((a, b) => a + b, 0);
  return { sim, back, front, men, orders, slots };
}

describe('mobileGarrisonOrders', () => {
  it('keeps a lone watchman on the enemy road while nobody comes', () => {
    const { front, orders } = town(4);
    expect(orders()).toEqual({ posted: [front], out: [] });
  });

  it('sends every archer the front tower holds as an army walks in, and none to the back', () => {
    const { front, orders, slots } = town(slotsOfFront() + 2, 6);
    const { posted } = orders();
    expect(posted).toHaveLength(slots);
    expect(new Set(posted)).toEqual(new Set([front]));
  });

  it('sends the archers who have far to go early, and lets those by the tower wait', () => {
    const postedAgainst = (stand: { x: number; y: number }) => {
      const { sim, front, men, orders } = town(3, 6, FAR_OUT, 'hard', stand);
      const at = { x: FAR_OUT.x - 10, y: FAR_OUT.y };
      sim.enqueueSetup({ kind: 'spawnSettler', jobType: SCOUT, ...at, tribe: VIKING, owner: SEAT });
      sim.step();
      return orders(men).posted.map((tower) => tower === front);
    };
    expect(postedAgainst(BY_THE_BASE)).toEqual([true, true, true]);
    expect(postedAgainst(BY_THE_TOWER)).toEqual([]);
  });

  it('gives the first tower a crew before the next, the watchman there among it', () => {
    const { sim, back, front, men, orders } = town(4, 0, COMING_IN, 'hard', PAST_THE_TOWER);
    const watchman = men[0];
    if (watchman === undefined) throw new Error('setup: no archer');
    const second = { x: FRONT.x - 14, y: FRONT.y };
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, TOWER_TYPE, VIKING),
      ...second,
      owner: SEAT,
    });
    sim.step();
    const next = [...sim.world.query(Building)].find((e) => e > front && ![back, front].includes(e));
    if (next === undefined) throw new Error('setup: no second tower');
    sim.world.add(watchman, JobAssignment, { workplace: next });
    for (let i = 0; i < 6; i++)
      sim.enqueueSetup({
        kind: 'spawnSettler',
        jobType: BOWMAN,
        x: COMING_IN.x + 2 * i,
        y: COMING_IN.y,
        tribe: VIKING,
        owner: RIVAL,
      });
    sim.step();
    const { posted, out } = orders(men.slice(1));
    expect(posted).toEqual(Array(4).fill(front));
    expect(out).toEqual([watchman]);
    // With a man in each and none free they join in the first.
    const first = men[1];
    if (first === undefined) throw new Error('setup: one archer');
    sim.world.add(first, JobAssignment, { workplace: front });
    expect(orders([])).toEqual({ posted: [front], out: [watchman] });
  });

  it('answers a raid with a few men', () => {
    const { front, orders } = town(6, 4);
    expect(orders().posted).toEqual([front, front]);
  });

  it('takes two raids at one tower for an army', () => {
    const { sim, front, slots, orders } = town(slotsOfFront(), 4);
    for (let i = 0; i < 4; i++)
      sim.enqueueSetup({
        kind: 'spawnSettler',
        jobType: BOWMAN,
        x: COMING_IN.x + 2 * i,
        y: COMING_IN.y + 20,
        tribe: VIKING,
        owner: RIVAL,
      });
    sim.step();
    expect(orders().posted).toEqual(Array(slots).fill(front));
  });

  it('calls the archers in from the field against an army, not against a raid', () => {
    const army = town(3, 6);
    expect(army.orders([], army.men).posted).toEqual([army.front, army.front, army.front]);
    const raid = town(3, 4);
    expect(raid.orders([], raid.men).posted).toEqual([]);
  });

  it('sends nobody who would meet the enemy at the door', () => {
    expect(town(6, 6, AT_THE_TOWER).orders().posted).toEqual([]);
  });

  it('mans the tower an army stands beside, though its road to the base passes that tower by', () => {
    const { front, orders } = town(4, 6, PAST_THE_TOWER, 'hard', BY_THE_TOWER);
    expect(orders().posted).toEqual([front, front, front, front]);
  });

  it('mans the towers an army passes by on its road but may turn on, the nearest to it first', () => {
    const { back, front, men, orders, slots } = town(
      slotsOfFront() + 2,
      6,
      FROM_THE_SOUTH,
      'hard',
      SOUTH_OF_THE_BASE,
    );
    expect(orders([], men).posted).toEqual([...Array(slots).fill(back), front, front]);
  });

  it('turns round the archers who walk by an order of the seat', () => {
    const { sim, front, men, orders } = town(3, 6);
    for (const entity of men) sim.enqueueSetup({ kind: 'moveUnit', entity, x: HOME.x - 20, y: HOME.y });
    sim.step();
    expect(orders().posted).toEqual([front, front, front]);
  });

  it('calls the crews out once no enemy is about, but for the watch', () => {
    const { sim, front, men, orders } = town(4);
    for (const man of men) sim.world.add(man, JobAssignment, { workplace: front });
    expect(orders([])).toEqual({ posted: [], out: men.slice(1) });
  });

  it('keeps a crew in while an enemy is about, though he is on no road past its tower', () => {
    const { sim, back, men, orders } = town(4, 3, ABOUT_THE_BACK_TOWER);
    for (const man of men) sim.world.add(man, JobAssignment, { workplace: back });
    expect(orders([]).out).toEqual([]);
  });

  it('moves the men behind the base to the tower the army meets, once no archer is free', () => {
    const { sim, back, front, men, orders } = town(2, 6);
    for (const man of men) sim.world.add(man, JobAssignment, { workplace: back });
    expect(orders([])).toEqual({ posted: [front, front], out: men });
  });
});

describe('keepsMobileGarrison', () => {
  it('leaves the levels below hard their standing crews', () => {
    const mobile = (difficulty: ComputerDifficulty) =>
      keepsMobileGarrison(town(0, 0, COMING_IN, difficulty).sim.world, SEAT);
    expect(['easy', 'medium', 'hard'].map((d) => mobile(d as ComputerDifficulty))).toEqual([
      false,
      false,
      true,
    ]);
  });
});

function slotsOfFront(): number {
  return town(0).slots;
}

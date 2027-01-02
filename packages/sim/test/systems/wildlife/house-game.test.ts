import { GROUND_CLIMATES, hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  DrawnGame,
  FULL_GAME_BAR,
  GameBar,
  GameSign,
  GameTrail,
  HaulFlag,
  HUNTER_WORK_FLAG_RADIUS,
  JobAssignment,
  Position,
  Settler,
  SettlerProgress,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { nodeOfPosition, positionOfNode, type Simulation, TICKS_PER_MINUTE } from '../../../src/index.js';
import { HEX_HEADING, hexHeadingBetween } from '../../../src/nav/halfcell.js';
import { huntingGround } from '../../../src/systems/conflict/hunting/index.js';
import { mintFlagMarker } from '../../../src/systems/economy/work-flag.js';
import { stampResourceFootprintData } from '../../../src/systems/index.js';
import { EXPERIENCE_MASTERY_XP } from '../../../src/systems/progression/experience-counters.js';
import { entityNode } from '../../../src/systems/spatial/nodes.js';
import {
  gameFoundPct,
  houseGameSystem,
  SPOTTED_FARTHEST_NODES,
  SPOTTED_NEAREST_NODES,
  workGameSign,
} from '../../../src/systems/wildlife/house-game.js';
import {
  TOWN_SIGN_PCT,
  TRAIL_BUILDING_CLEARANCE_NODES,
  WILD_GROUND_NODES,
} from '../../../src/systems/wildlife/trail-survey.js';
import { nextTickCtxOf } from '../../fixtures/context.js';
import {
  COW,
  DESERT_PREY,
  HARVEST_CADAVER,
  HOUSE_GAME,
  HUNTER_GENERAL_TRACK,
  houseAt,
  hunterAt,
  hunterHouseSim,
  SNARE_GFX,
  TRACK_GFX,
  TRACK_LANDSCAPE,
  townRound,
  WAREHOUSE,
} from '../../fixtures/hunter-house.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const P0 = 0;
const P1 = 1;
const MAP_CELLS = 48;
const HOUSE = { hx: 48, hy: 48 } as const;
/** How far from his house's door a hunter works here. */
const OUT = 26;
const SNARE = 0;
const TRACK = 1;
/** So many signs to an animal that none comes within a test. */
const LONG_HUNT = { ...HOUSE_GAME, signsPerAnimal: 100 };

function standing(game = HOUSE_GAME, map = grassCellMap(MAP_CELLS, MAP_CELLS)) {
  const sim = hunterHouseSim(game, map);
  const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
  return { sim, house, hunter: hunterAt(sim, HOUSE.hx + OUT, HOUSE.hy, house) };
}

/** One clip of `hunter` over a sign of kind `sign` where he stands. */
function work(sim: Simulation, hunter: Entity, sign = TRACK, bends = 0): void {
  const ctx = nextTickCtxOf(sim);
  if (ctx.terrain === undefined) throw new Error('the fixture has a map');
  if (!sim.world.has(hunter, GameTrail))
    sim.world.add(hunter, GameTrail, {
      spot: entityNode(sim.world, ctx.terrain, hunter),
      sign,
      bends,
      back: false,
    });
  workGameSign(sim.world, ctx, hunter);
}

function nodeOf(sim: Simulation, e: Entity): { hx: number; hy: number } {
  const { x, y } = sim.world.get(e, Position);
  const { hx, hy } = nodeOfPosition(x, y);
  return { hx, hy };
}

const bar = (sim: Simulation, hunter: Entity): number => sim.world.tryGet(hunter, GameBar)?.filled ?? 0;
const signs = (sim: Simulation): Entity[] => [...sim.world.query(GameSign)];
const found = (sim: Simulation): Entity[] => [...sim.world.query(DrawnGame)];

describe('the game of a hunters’ house', () => {
  it('leaves each sign on the ground and fills the hunter’s bar until an animal stands by, his signs gone', () => {
    const { sim, hunter } = standing();
    for (let set = 1; set < HOUSE_GAME.signsPerAnimal; set++) {
      work(sim, hunter);
      expect(signs(sim)).toHaveLength(set);
      expect(bar(sim, hunter)).toBe((set * FULL_GAME_BAR) / HOUSE_GAME.signsPerAnimal);
      expect(found(sim)).toEqual([]);
    }
    work(sim, hunter);
    const [animal, ...others] = found(sim);
    if (animal === undefined) throw new Error('nothing was found');
    expect(others).toEqual([]);
    expect(sim.world.get(animal, DrawnGame).hunter).toBe(hunter);
    expect(sim.world.get(animal, Settler).tribe).toBe(COW);
    expect(signs(sim)).toEqual([]);
    expect(bar(sim, hunter)).toBe(0);
  });

  it('sets a snare in as many bends as its kind takes, and draws each kind its own way', () => {
    const { sim, hunter } = standing(LONG_HUNT);
    const [snare] = HOUSE_GAME.signs;
    for (let bend = 1; bend < (snare?.times ?? 0); bend++) {
      work(sim, hunter, SNARE);
      expect(signs(sim)).toEqual([]);
    }
    work(sim, hunter, SNARE);
    work(sim, hunter, TRACK);
    expect(signs(sim).map((e) => sim.world.get(e, GameSign).gfxIndex)).toEqual([SNARE_GFX, TRACK_GFX]);
  });

  it('lies a little way off where he looked last when he looks round for it, or at his feet with no room', () => {
    const { NW, NE } = HEX_HEADING;
    const headings = [NW, NE];
    const looked = [{ landscapeType: TRACK_LANDSCAPE, atomic: HARVEST_CADAVER, times: 1, headings }];
    const { sim, house, hunter } = standing({ ...LONG_HUNT, signs: looked });
    const at = { hx: HOUSE.hx + OUT, hy: HOUSE.hy };
    const LOOKS = 20;
    for (let sign = 0; sign < LOOKS; sign++) work(sim, hunter, 0, sign);
    const lying = signs(sim).map((e) => nodeOf(sim, e));
    expect(lying).toHaveLength(LOOKS);
    lying.forEach(({ hx, hy }, sign) => {
      expect(hexHeadingBetween(at.hx, at.hy, hx, hy)).toBe(headings[sign % headings.length]);
      expect(hexDistanceBetween(at.hx, at.hy, hx, hy)).toBeGreaterThanOrEqual(SPOTTED_NEAREST_NODES);
      expect(hexDistanceBetween(at.hx, at.hy, hx, hy)).toBeLessThanOrEqual(SPOTTED_FARTHEST_NODES);
    });

    const cornered = hunterAt(sim, HOUSE.hx, 0, house);
    work(sim, cornered, 0);
    expect(signs(sim).map((e) => nodeOf(sim, e))).toContainEqual({ hx: HOUSE.hx, hy: 0 });
  });

  it('lies on open ground only, and on no other sign', () => {
    const headings = [HEX_HEADING.NW];
    const looked = [{ landscapeType: TRACK_LANDSCAPE, atomic: HARVEST_CADAVER, times: 1, headings }];
    const { sim, hunter } = standing({ ...LONG_HUNT, signs: looked });
    const at = { hx: HOUSE.hx + OUT, hy: HOUSE.hy };
    const off = (dx: number, dy: number): number => hexDistanceBetween(at.hx, at.hy, at.hx + dx, at.hy + dy);
    const steps = Array.from(
      { length: 2 * SPOTTED_FARTHEST_NODES + 1 },
      (_, i) => i - SPOTTED_FARTHEST_NODES,
    );
    const walk = steps
      .flatMap((dy) => steps.map((dx) => ({ dx, dy })))
      .filter(({ dx, dy }) => off(dx, dy) >= SPOTTED_NEAREST_NODES);
    const free = walk.find(
      ({ dx, dy }) =>
        off(dx, dy) === SPOTTED_FARTHEST_NODES &&
        hexHeadingBetween(at.hx, at.hy, at.hx + dx, at.hy + dy) === HEX_HEADING.NW,
    );
    if (free === undefined) throw new Error('some node lies north-west');
    const wood = sim.world.create();
    sim.world.add(wood, Position, positionOfNode(at.hx, at.hy));
    stampResourceFootprintData(sim.world, wood, {
      walk: walk.filter((cell) => cell !== free),
      build: [],
      work: [],
    });
    work(sim, hunter, 0);
    work(sim, hunter, 0);
    expect(signs(sim).map((e) => nodeOf(sim, e))).toEqual([{ hx: at.hx + free.dx, hy: at.hy + free.dy }, at]);
  });

  it('is every hunter’s own work: a colleague neither fills his bar nor takes his signs', () => {
    const { sim, house, hunter } = standing();
    const colleague = hunterAt(sim, HOUSE.hx - OUT, HOUSE.hy, house);
    work(sim, colleague);
    const [his] = signs(sim);
    while (found(sim).length === 0) work(sim, hunter);
    expect(found(sim).map((e) => sim.world.get(e, DrawnGame).hunter)).toEqual([hunter]);
    expect(signs(sim)).toEqual([his]);
    expect(bar(sim, colleague)).toBeGreaterThan(0);
  });

  it('gives each hunter less the more of them the player has, in whichever house, and another player his own', () => {
    const { sim, hunter } = standing(LONG_HUNT);
    const alone = standing(LONG_HUNT);
    work(alone.sim, alone.hunter);
    const second = houseAt(sim, HOUSE.hx, HOUSE.hy + 30, P0);
    hunterAt(sim, HOUSE.hx, HOUSE.hy + 32, second);
    const other = houseAt(sim, 18, 18, P1);
    const his = hunterAt(sim, HOUSE.hx, 14, other);
    work(sim, hunter);
    work(sim, his);
    const whole = bar(alone.sim, alone.hunter);
    expect(bar(sim, his)).toBe(whole);
    expect(bar(sim, hunter)).toBe((whole * gameFoundPct(LONG_HUNT, 2)) / 200);
    // A hunter past the list brings nothing more.
    expect(gameFoundPct(LONG_HUNT, 4)).toBe(gameFoundPct(LONG_HUNT, 3));
  });

  it('comes sooner to a hunter who has learned the trade', () => {
    const { sim, hunter } = standing(LONG_HUNT);
    work(sim, hunter);
    const novice = bar(sim, hunter);
    sim.world.mut(hunter, SettlerProgress).skill = new Map([[HUNTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP]]);
    work(sim, hunter);
    expect(bar(sim, hunter) - novice).toBe((novice * (100 + LONG_HUNT.skillPct)) / 100);
  });

  it('is worth less near a building, by how near it stands, and never nothing', () => {
    const near = (gap: number): number => {
      const { sim, hunter } = standing(LONG_HUNT);
      houseAt(sim, HOUSE.hx + OUT, HOUSE.hy + gap, P1, WAREHOUSE);
      work(sim, hunter);
      return bar(sim, hunter);
    };
    const wild = near(WILD_GROUND_NODES);
    expect(near(WILD_GROUND_NODES / 2)).toBe((wild * (100 + TOWN_SIGN_PCT)) / 200);
    expect(near(1)).toBeGreaterThan((wild * TOWN_SIGN_PCT) / 100);
  });

  it('is found out of the town, on the side of the sign away from it', () => {
    const { sim, hunter } = standing({ ...HOUSE_GAME, signsPerAnimal: 1 });
    const town = { hx: HOUSE.hx + OUT, hy: HOUSE.hy + 12 };
    houseAt(sim, town.hx, town.hy, P0, WAREHOUSE);
    while (found(sim).length < 2) work(sim, hunter);
    for (const e of found(sim)) {
      const { hx, hy } = nodeOfPosition(sim.world.get(e, Position).x, sim.world.get(e, Position).y);
      expect(hexDistanceBetween(hx, hy, town.hx, town.hy)).toBeGreaterThan(TRAIL_BUILDING_CLEARANCE_NODES);
    }
  });

  it('is his to hunt past his ground, until his flag moves', () => {
    const map = grassCellMap(2 * MAP_CELLS, 2 * MAP_CELLS);
    const { sim, house } = standing({ ...HOUSE_GAME, signsPerAnimal: 1 }, map);
    const town = { hx: 2 * MAP_CELLS, hy: 2 * MAP_CELLS } as const;
    townRound(sim, town.hx, town.hy, P0, HUNTER_WORK_FLAG_RADIUS);
    const hunter = hunterAt(sim, town.hx, town.hy, house);
    const flag = mintFlagMarker(sim.world, positionOfNode(town.hx, town.hy));
    sim.world.add(hunter, HaulFlag, { flag, radius: HUNTER_WORK_FLAG_RADIUS });
    const { terrain } = nextTickCtxOf(sim);
    if (terrain === undefined) throw new Error('the fixture has a map');
    const reach = (): number => huntingGround(sim.world, terrain, hunter)?.radius ?? 0;
    expect(reach()).toBe(HUNTER_WORK_FLAG_RADIUS);
    while (found(sim).length === 0) work(sim, hunter);
    const [animal] = found(sim);
    if (animal === undefined) throw new Error('nothing was found');
    const { hx, hy } = nodeOfPosition(sim.world.get(animal, Position).x, sim.world.get(animal, Position).y);
    const out = hexDistanceBetween(hx, hy, town.hx, town.hy);
    expect(out).toBeGreaterThan(HUNTER_WORK_FLAG_RADIUS);
    expect(reach()).toBeGreaterThan(out);
    sim.world.add(flag, Position, positionOfNode(town.hx + 2, town.hy));
    expect(reach()).toBe(HUNTER_WORK_FLAG_RADIUS);
  });

  it('is the animal of the country round it, whatever a strip of other ground says', () => {
    const DESERT = GROUND_CLIMATES.indexOf('desert');
    const column = (HOUSE.hx + OUT) / 2;
    const preyOn = (desertAt: (cell: number) => boolean): number | undefined => {
      const climates = Array.from({ length: MAP_CELLS * MAP_CELLS }, (_, i) =>
        desertAt(i % MAP_CELLS) ? DESERT : 0,
      );
      const { sim, hunter } = standing(
        { ...HOUSE_GAME, signsPerAnimal: 1 },
        { ...grassCellMap(MAP_CELLS, MAP_CELLS), climates },
      );
      while (found(sim).length === 0) work(sim, hunter);
      const [animal] = found(sim);
      return animal === undefined ? undefined : sim.world.get(animal, Settler).tribe;
    };
    expect(preyOn(() => true)).toBe(DESERT_PREY);
    expect(preyOn((cell) => Math.abs(cell - column) <= 1)).toBe(COW);
  });

  it('waits with a full bar while the animals he found before still roam about', () => {
    const { sim, hunter } = standing({ ...HOUSE_GAME, signsPerAnimal: 1 });
    for (let set = 0; set < 10; set++) work(sim, hunter);
    const roaming = found(sim);
    expect(roaming).toHaveLength(2);
    expect(bar(sim, hunter)).toBe(FULL_GAME_BAR);
    const [caught] = roaming;
    if (caught !== undefined) sim.world.destroy(caught);
    work(sim, hunter);
    expect(found(sim)).toHaveLength(2);
  });

  it('comes at the very sign the house names, though the number does not divide the bar', () => {
    const signsPerAnimal = 12;
    const { sim, hunter } = standing({ ...HOUSE_GAME, signsPerAnimal });
    for (let set = 1; set < signsPerAnimal; set++) work(sim, hunter);
    expect(found(sim)).toEqual([]);
    work(sim, hunter);
    expect(found(sim)).toHaveLength(1);
  });

  it('comes on, the animals he left behind out of his ground lost to him', () => {
    const { sim, hunter } = standing({ ...HOUSE_GAME, signsPerAnimal: 1 });
    while (found(sim).length < 2) work(sim, hunter);
    for (const e of found(sim)) sim.world.add(e, Position, positionOfNode(2, 2));
    work(sim, hunter);
    expect(found(sim)).toHaveLength(3);
  });

  it('loses the signs that have lain too long, and those of a hunter who hunts for no house any more', () => {
    const { sim, house, hunter } = standing(LONG_HUNT);
    const leaver = hunterAt(sim, HOUSE.hx - OUT, HOUSE.hy, house);
    work(sim, hunter);
    work(sim, leaver);
    sim.world.remove(leaver, JobAssignment);
    for (let i = 0; i < 12; i++) houseGameSystem(sim.world, nextTickCtxOf(sim));
    expect(signs(sim).map((e) => sim.world.get(e, GameSign).hunter)).toEqual([hunter]);
    for (let i = 0; i < 10 * TICKS_PER_MINUTE; i++) houseGameSystem(sim.world, nextTickCtxOf(sim));
    expect(signs(sim)).toEqual([]);
  });
});

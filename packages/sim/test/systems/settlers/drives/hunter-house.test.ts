import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Building,
  Carrying,
  CurrentAtomic,
  DrawnGame,
  Engagement,
  FORBIDDEN_ZONE_BRUSH_MAX,
  FULL_GAME_BAR,
  GameBar,
  GameSign,
  GameTrail,
  GroundDrop,
  Health,
  HUNTER_WORK_FLAG_RADIUS,
  HuntFocus,
  IdleStand,
  KilledBy,
  MoveGoal,
  PathFollow,
  Position,
  Production,
  Resource,
  SettlerProgress,
  Stockpile,
  setCustomRules,
  setStockAmount,
  type WalkDirection,
  WalkFacing,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  CORE_INVARIANTS,
  checkInvariants,
  nodeOfPosition,
  playerCommand,
  positionOfNode,
  type Simulation,
  TICKS_PER_SECOND,
} from '../../../../src/index.js';
import { HEX_HEADING, type HexHeading } from '../../../../src/nav/halfcell.js';
import { runFromBlow } from '../../../../src/systems/conflict/flee.js';
import { HUNT_SEARCH_REST_TICKS } from '../../../../src/systems/conflict/hunting/index.js';
import { forbiddenZoneOf } from '../../../../src/systems/forbidden-zone/index.js';
import { anchorOnlyFootprint, stampResourceFootprintData } from '../../../../src/systems/index.js';
import { hexHeadingOfWalk, walkOfHexHeading } from '../../../../src/systems/movement/turning.js';
import { TRAIL_FARTHEST_NODES, TRAIL_NEAREST_NODES } from '../../../../src/systems/wildlife/trail-survey.js';
import { nextTickCtxOf } from '../../../fixtures/context.js';
import {
  COW_PLUCKS,
  DRESSED,
  GAME,
  GAME_CAPACITY,
  HARVEST_CADAVER,
  HOUSE_GAME,
  HUNTER_GENERAL_TRACK,
  houseAt,
  hunterAt,
  hunterHouseSim,
  LEATHER,
  MEAT,
  preyAt,
  SNARE_GFX,
  STORE,
  TOWN_STEP,
  TRACK_LANDSCAPE,
  townRound,
  WARE_CAPACITY,
  wallRound,
} from '../../../fixtures/hunter-house.js';
import { grassCellMap } from '../../../fixtures/terrain.js';

const P0 = 0;
const HOUSE = { hx: 40, hy: 40 } as const;
const PREY_WALK = 8;
/** A house near the map's west edge, with open ground past its hunters' reach to the east. */
const FAR_HOUSE = { hx: 12, hy: 40 } as const;
const DOUBLE_COST = 2;
const TOWN_MAP_CELLS = 100;
/** A town wider than a flag's ground. */
const TOWN_REACH = 50;
/** No sign leads to an animal within a test. */
const NO_GAME = { ...HOUSE_GAME, signsPerAnimal: 1_000_000 };

function stock(sim: Simulation, house: Entity, good: number): number {
  return sim.world.get(house, Stockpile).amounts.get(good) ?? 0;
}

function fillShelves(sim: Simulation, house: Entity): void {
  for (const ware of [MEAT, LEATHER]) setStockAmount(sim.world, house, ware, WARE_CAPACITY);
}

/** How far (map points) `e` stands from node `from`. */
function nodeDistance(sim: Simulation, e: Entity, from: { hx: number; hy: number }): number {
  const { x, y } = sim.world.get(e, Position);
  const { hx, hy } = nodeOfPosition(x, y);
  return hexDistanceBetween(hx, hy, from.hx, from.hy);
}

/** Step until `done`, checking the core invariants on the way. */
function runUntil(sim: Simulation, limit: number, done: () => boolean): void {
  for (let i = 0; i < limit; i++) {
    sim.step();
    expect(checkInvariants(sim.world, sim.content, CORE_INVARIANTS)).toEqual([]);
    if (done()) return;
  }
  throw new Error(`not done within ${limit} ticks`);
}

describe('the hunter of a hunters’ house', () => {
  it('brings his kill home whole in one walk and dresses it into every ware of the recipe', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);

    runUntil(sim, 600, () => sim.world.tryGet(hunter, Carrying)?.goodType === GAME);
    expect(sim.world.get(hunter, Carrying).amount).toBe(1);
    expect(sim.workStatus(hunter)).toEqual({ kind: 'hunting', trailPct: null });
    expect([...sim.world.query(Resource)]).toEqual([]);
    // The body taught him a work per good on it, as plucking it bare would have.
    const track = sim.content.jobExperience.find((t) => t.typeId === HUNTER_GENERAL_TRACK);
    expect(sim.world.get(hunter, SettlerProgress).experience.get(HUNTER_GENERAL_TRACK)).toBe(
      COW_PLUCKS * (track?.experienceFactor ?? 0),
    );

    runUntil(sim, 600, () => stock(sim, house, MEAT) > 0);
    expect(stock(sim, house, MEAT)).toBe(DRESSED);
    expect(stock(sim, house, LEATHER)).toBe(DRESSED);
    expect(stock(sim, house, GAME)).toBe(0);
  });

  it('dresses a body waiting at the house before he goes after the next animal', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    hunterAt(sim, HOUSE.hx + 2, HOUSE.hy, house);
    const prey = preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);

    runUntil(sim, 300, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.isAlive(prey)).toBe(true);
  });

  it('leaves the game alone while full shelves keep the last body undressed', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    fillShelves(sim, house);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const prey = preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);

    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.world.isAlive(prey)).toBe(true);
    expect(stock(sim, house, GAME)).toBe(1);
  });

  it('hunts on while the shelf is short of a batch the match rules made dearer', () => {
    const sim = hunterHouseSim(NO_GAME);
    setCustomRules(sim.world, { productionCostFactor: DOUBLE_COST });
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    for (let brought = 1; brought < DOUBLE_COST; brought++) {
      preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
      runUntil(sim, 900, () => stock(sim, house, GAME) === brought);
    }

    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => stock(sim, house, MEAT) > 0);
    expect(stock(sim, house, MEAT)).toBe(DRESSED);
    expect(stock(sim, house, GAME)).toBe(0);
  });

  it('dresses the body he has just brought in before he goes after the animal beside the house', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => sim.world.tryGet(hunter, Carrying)?.goodType === GAME);

    const next = preyAt(sim, HOUSE.hx - PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.tryGet(next, Health)?.hitpoints).toBe(sim.world.get(next, Health).max);
  });

  it('carries out the ware whose shelf is full, not the one that still has room', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    setStockAmount(sim.world, house, MEAT, DRESSED);
    setStockAmount(sim.world, house, LEATHER, WARE_CAPACITY);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    houseAt(sim, HOUSE.hx + 12, HOUSE.hy, P0, STORE);

    runUntil(sim, 300, () => sim.world.has(hunter, Carrying));
    expect(sim.world.get(hunter, Carrying).goodType).toBe(LEATHER);
    expect(stock(sim, house, LEATHER)).toBeGreaterThanOrEqual(WARE_CAPACITY - 1);
  });

  it('throws the surplus of a ware no store takes away, and dresses on for the other', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    setStockAmount(sim.world, house, LEATHER, WARE_CAPACITY);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);

    runUntil(sim, 300, () => stock(sim, house, MEAT) > 0);
    expect(stock(sim, house, MEAT)).toBe(DRESSED);
    expect(stock(sim, house, LEATHER)).toBe(WARE_CAPACITY);
    expect(stock(sim, house, GAME)).toBe(0);
  });

  it('throws no more away than lies there while a colleague’s batch is still to come', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 2);
    // Room for the colleague's batch, but not for one more beside it.
    const LEFT_OVER = WARE_CAPACITY - 2 * DRESSED + 1;
    setStockAmount(sim.world, house, LEATHER, LEFT_OVER);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    runUntil(sim, 10, () => sim.world.has(house, Production));
    hunterAt(sim, HOUSE.hx + 2, HOUSE.hy, house);

    runUntil(sim, 10, () => stock(sim, house, LEATHER) !== LEFT_OVER);
    expect(stock(sim, house, MEAT)).toBe(0);
    expect(stock(sim, house, LEATHER)).toBe(LEFT_OVER - 1);
    runUntil(sim, 300, () => stock(sim, house, MEAT) === 2 * DRESSED);
    expect(stock(sim, house, LEATHER)).toBe(WARE_CAPACITY);
  });

  it('leaves an animal no way leads to alone, and hunts on past a body lying there', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const penned = preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    wallRound(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    const body = sim.world.create();
    sim.world.add(body, Position, positionOfNode(HOUSE.hx, HOUSE.hy + 2 * PREY_WALK));
    sim.world.add(body, Resource, { goodType: MEAT, remaining: 1, harvestAtomic: HARVEST_CADAVER });
    stampResourceFootprintData(sim.world, body, anchorOnlyFootprint());
    sim.world.add(body, KilledBy, { by: hunter });
    wallRound(sim, HOUSE.hx, HOUSE.hy + 2 * PREY_WALK);
    preyAt(sim, HOUSE.hx - PREY_WALK, HOUSE.hy);

    runUntil(sim, 1500, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.get(penned, Health).hitpoints).toBe(sim.world.get(penned, Health).max);
    expect(sim.world.isAlive(body)).toBe(true);
  });

  it('leaves the animal another hunter tracked down to him', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    // Nearer and planned first, he would take it.
    const other = hunterAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy, house);
    const tracker = hunterAt(sim, HOUSE.hx - PREY_WALK, HOUSE.hy, house);
    const prey = preyAt(sim, HOUSE.hx + 2 * PREY_WALK, HOUSE.hy);
    sim.world.add(prey, DrawnGame, { hunter: tracker });

    runUntil(sim, 100, () => sim.world.tryGet(tracker, HuntFocus)?.target === prey);
    expect(sim.world.has(other, HuntFocus)).toBe(false);
  });

  it('lays his kill down when the shelf for bodies is full, and dresses what lies on it', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, GAME_CAPACITY);
    const hunter = hunterAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy, house);
    sim.world.add(hunter, Carrying, { goodType: GAME, amount: 1 });

    runUntil(sim, 600, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.has(hunter, Carrying)).toBe(false);
  });

  it('leaves a body dropped beyond his ground where it lies', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, FAR_HOUSE.hx, FAR_HOUSE.hy, P0);
    hunterAt(sim, FAR_HOUSE.hx, FAR_HOUSE.hy, house);
    const body = sim.world.create();
    sim.world.add(body, Position, positionOfNode(FAR_HOUSE.hx + HUNTER_WORK_FLAG_RADIUS + 10, FAR_HOUSE.hy));
    sim.world.add(body, Stockpile, { amounts: new Map([[GAME, 1]]) });
    sim.world.add(body, GroundDrop, { goodType: GAME });

    for (let i = 0; i < 400; i++) sim.step();
    expect(sim.world.get(body, Stockpile).amounts.get(GAME)).toBe(1);
  });

  it('sets his signs out past the town with nothing to hunt, never standing about', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    // The house looks its ground over on the first full second.
    runUntil(sim, 3 * TICKS_PER_SECOND, () => sim.world.has(hunter, MoveGoal));
    let looks = 0;
    let looking = false;
    for (let i = 0; i < 1500; i++) {
      sim.step();
      expect(sim.world.has(hunter, IdleStand)).toBe(false);
      const bends = sim.world.tryGet(hunter, CurrentAtomic)?.effect.kind === 'track';
      if (bends && !looking) {
        looks++;
        const from = nodeDistance(sim, hunter, HOUSE);
        expect(from).toBeGreaterThanOrEqual(TRAIL_NEAREST_NODES);
        expect(from).toBeLessThanOrEqual(TRAIL_FARTHEST_NODES);
      }
      looking = bends;
    }
    expect(looks).toBeGreaterThan(3);
    expect([...sim.world.query(GameSign)].length).toBeGreaterThan(2);
    expect(sim.workStatus(hunter)).toEqual({ kind: 'hunting', trailPct: 0 });
  });

  it("picks no spot for a sign in his player's forbidden zone", () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    // The whole ground east of the house is closed.
    const edge = HOUSE.hx + FORBIDDEN_ZONE_BRUSH_MAX + TRAIL_NEAREST_NODES / 2;
    const stamps = [0, 20, 40, 60, 80].map((y) => ({ x: edge, y }));
    const stroke = {
      kind: 'paintForbiddenZone',
      player: P0,
      stamps,
      radius: FORBIDDEN_ZONE_BRUSH_MAX,
      shape: 'square',
    } as const;
    sim.enqueue(playerCommand(P0, { ...stroke, closed: true }));
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    let picked = 0;
    let closed = 0;
    for (let i = 0; i < 3000; i++) {
      sim.step();
      const spot = sim.world.tryGet(hunter, GameTrail)?.spot ?? null;
      if (spot === null) continue;
      picked++;
      if (forbiddenZoneOf(sim.world, sim.content, terrain, P0)?.closes(spot) === true) closed++;
    }
    expect(picked).toBeGreaterThan(0);
    expect(closed).toBe(0);
  });

  it("walks round his player's forbidden zone to game beyond it, and shoots it from outside", () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    // Wider than his weapon's reach, so no stand on this side of it will do.
    const radius = 10;
    const middle = HOUSE.hx + radius + PREY_WALK;
    const cow = preyAt(sim, middle + radius + PREY_WALK / 2, HOUSE.hy);
    sim.world.mut(cow, Health).hitpoints = 1;
    sim.enqueue(
      playerCommand(P0, {
        kind: 'paintForbiddenZone',
        player: P0,
        stamps: [{ x: middle, y: HOUSE.hy }],
        radius,
        shape: 'circle',
        closed: true,
      }),
    );
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    let inside = 0;
    for (let i = 0; i < 1000 && sim.world.isAlive(cow); i++) {
      sim.step();
      const { x, y } = sim.world.get(hunter, Position);
      const { hx, hy } = nodeOfPosition(x, y);
      const zone = forbiddenZoneOf(sim.world, sim.content, terrain, P0);
      if (zone?.closes(terrain.nodeAt(hx, hy)) === true) inside++;
    }
    expect(sim.world.isAlive(cow)).toBe(false);
    expect(inside).toBe(0);
  });

  it('keeps his own beat: two hunters of one house never set out for the same spot', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const pair = [0, 2].map((dx) => hunterAt(sim, HOUSE.hx + dx, HOUSE.hy, house));
    let together = 0;
    for (let i = 0; i < 3000; i++) {
      sim.step();
      const [mine, his] = pair.map((hunter) => sim.world.tryGet(hunter, GameTrail)?.spot ?? null);
      if (mine !== null && mine === his) together++;
    }
    expect([...sim.world.query(GameSign)].length).toBeGreaterThan(4);
    expect(together).toBe(0);
  });

  it('sets about as many snares as he reads tracks, in no fixed turn', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const kinds = new Map<Entity, number>();
    const SIGNS = 40;
    while (kinds.size < SIGNS) {
      sim.step();
      for (const e of sim.world.query(GameSign)) kinds.set(e, sim.world.get(e, GameSign).gfxIndex);
    }
    const row = [...kinds].sort(([a], [b]) => a - b).map(([, kind]) => kind);
    const snares = row.filter((kind) => kind === SNARE_GFX).length;
    expect(snares).toBeGreaterThan(SIGNS / 3);
    expect(snares).toBeLessThan((2 * SIGNS) / 3);
    const again = row.filter((kind, i) => i > 0 && kind === row[i - 1]).length;
    expect(again).toBeGreaterThan(0);
  });

  it('looks round through the headings of a track, from the end nearer to the way he came', () => {
    const { W, NW, NE, E } = HEX_HEADING;
    const headings = [W, NW, NE, E];
    const signs = [
      { landscapeType: TRACK_LANDSCAPE, atomic: HARVEST_CADAVER, times: headings.length, headings },
    ];
    /** The headings he looked along at his first track, having come facing `came`. */
    const looksComing = (came: HexHeading): (HexHeading | undefined)[] => {
      const sim = hunterHouseSim({ ...NO_GAME, signs });
      const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
      const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
      const looks: (HexHeading | undefined)[] = [];
      let before: WalkDirection = walkOfHexHeading(came);
      runUntil(sim, 900, () => {
        const facing = sim.world.tryGet(hunter, WalkFacing)?.direction;
        const looking = sim.world.tryGet(hunter, CurrentAtomic)?.effect.kind === 'track';
        if (!looking) sim.world.add(hunter, WalkFacing, { direction: before, target: before });
        else if (facing !== undefined && facing !== before) {
          looks.push(hexHeadingOfWalk(facing));
          before = facing;
        }
        return [...sim.world.query(GameSign)].length > 0;
      });
      return looks;
    };
    expect(looksComing(HEX_HEADING.SW)).toEqual([W, NW, NE, E]);
    expect(looksComing(HEX_HEADING.SE)).toEqual([E, NE, NW, W]);
  });

  it('works a sign without standing between its clips, but lets a parked order take him off it', () => {
    const TIMES = 4;
    const signs = [{ landscapeType: TRACK_LANDSCAPE, atomic: HARVEST_CADAVER, times: TIMES, headings: [] }];
    const sim = hunterHouseSim({ ...NO_GAME, signs });
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const working = (): boolean => sim.world.tryGet(hunter, CurrentAtomic)?.effect.kind === 'track';
    const signsSet = (): number => [...sim.world.query(GameSign)].length;
    runUntil(sim, 900, working);
    let stood = 0;
    while (signsSet() === 0) {
      sim.step();
      if (!working() && signsSet() === 0) stood++;
    }
    expect(stood).toBe(0);

    runUntil(sim, 900, working);
    sim.enqueue(playerCommand(P0, { kind: 'moveUnit', entity: hunter, x: HOUSE.hx, y: HOUSE.hy }));
    runUntil(sim, 900, () => !working());
    expect(signsSet()).toBe(1);
  });

  it('runs from a blow as soon as the clip in hand ends, his sign unfinished', () => {
    const signs = [{ landscapeType: TRACK_LANDSCAPE, atomic: HARVEST_CADAVER, times: 4, headings: [] }];
    const sim = hunterHouseSim({ ...NO_GAME, signs });
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const working = (): boolean => sim.world.tryGet(hunter, CurrentAtomic)?.effect.kind === 'track';
    runUntil(sim, 900, working);
    const ctx = nextTickCtxOf(sim);
    if (ctx.terrain === undefined) throw new Error('the fixture has a map');
    const here = nodeOfPosition(sim.world.get(hunter, Position).x, sim.world.get(hunter, Position).y);
    runFromBlow(sim.world, ctx, ctx.terrain, hunter, ctx.terrain.nodeAt(here.hx - 1, here.hy));
    runUntil(sim, sim.world.get(hunter, CurrentAtomic).duration + 1, () => !working());
    expect([...sim.world.query(GameSign)]).toEqual([]);
    runUntil(sim, 2, () => sim.world.has(hunter, PathFollow));
  });

  it('is led to an animal by his signs, and hunts it', () => {
    const sim = hunterHouseSim(HOUSE_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    let shown = 0;
    runUntil(sim, 3000, () => {
      const status = sim.workStatus(hunter);
      if (status?.kind === 'hunting') shown = Math.max(shown, status.trailPct ?? 0);
      return [...sim.world.query(DrawnGame)].length > 0;
    });
    expect(shown).toBeGreaterThan(0);
    expect(nodeDistance(sim, hunter, HOUSE)).toBeGreaterThanOrEqual(TRAIL_NEAREST_NODES);
    runUntil(sim, 2500, () => stock(sim, house, MEAT) > 0);
  });

  it('keeps what his signs brought him while he goes after an animal that turned up', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    sim.world.add(hunter, GameBar, { filled: FULL_GAME_BAR / 2, lastSign: 0, wider: null });
    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.get(hunter, GameBar).filled).toBe(FULL_GAME_BAR / 2);
  });

  it('breaks off the walk to a trail for prey that turns up on the way', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    runUntil(sim, 60, () => sim.world.has(hunter, GameTrail) && sim.world.has(hunter, PathFollow));
    const prey = preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    runUntil(sim, 2 * HUNT_SEARCH_REST_TICKS, () => sim.world.has(hunter, Engagement));
    expect(sim.world.get(hunter, HuntFocus).target).toBe(prey);
    expect(sim.world.has(hunter, GameTrail)).toBe(false);
  });

  it('sets his signs by a flag of his own instead', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const flag = { hx: HOUSE.hx + 30, hy: HOUSE.hy };
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: hunter, x: flag.hx, y: flag.hy });
    runUntil(sim, 900, () => sim.world.tryGet(hunter, CurrentAtomic)?.effect.kind === 'track');
    expect(nodeDistance(sim, hunter, flag)).toBeLessThanOrEqual(TRAIL_NEAREST_NODES);
  });

  it('works a flag in the middle of a town too, and goes out of it for the animal', () => {
    const sim = hunterHouseSim(
      { ...HOUSE_GAME, signsPerAnimal: 1 },
      grassCellMap(TOWN_MAP_CELLS, TOWN_MAP_CELLS),
    );
    const town = { hx: TOWN_MAP_CELLS, hy: TOWN_MAP_CELLS } as const;
    const house = houseAt(sim, town.hx - TOWN_REACH - TOWN_STEP, town.hy, P0);
    townRound(sim, town.hx, town.hy, P0, TOWN_REACH);
    const hunter = hunterAt(sim, town.hx - 2, town.hy, house);
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: hunter, x: town.hx, y: town.hy });
    let prey: Entity | undefined;
    for (let i = 0; i < 1200 && prey === undefined; i++) {
      sim.step();
      [prey] = sim.world.query(DrawnGame);
    }
    if (prey === undefined) throw new Error('nothing was found');
    const at = nodeOfPosition(sim.world.get(prey, Position).x, sim.world.get(prey, Position).y);
    const gaps = [...sim.world.query(Building)].map((e) => nodeDistance(sim, e, at));
    expect(Math.min(...gaps)).toBeGreaterThan(TOWN_STEP);
    // One arrow brings it down, so that no chase takes him elsewhere.
    sim.world.mut(prey, Health).hitpoints = 1;
    for (let i = 0; i < 2000 && stock(sim, house, MEAT) === 0; i++) sim.step();
    expect(stock(sim, house, MEAT)).toBeGreaterThan(0);
  });

  it('names what keeps him idle: no ground to set a sign on, or a full shelf', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy + 2, house);
    sim.step();
    sim.world.add(hunter, GameTrail, { spot: null, sign: 0, bends: 0, back: false });
    sim.world.add(hunter, IdleStand, { standing: true });
    expect(sim.workStatus(hunter)).toEqual({ kind: 'noGameGround' });

    setStockAmount(sim.world, house, GAME, 1);
    fillShelves(sim, house);
    expect(sim.workStatus(hunter)).toMatchObject({ kind: 'outputFull' });
  });
});

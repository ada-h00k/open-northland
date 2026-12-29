import { COMPASS_POINTS } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { collectSpriteScene, IncrementalScene } from '../../../../src/data/scene/build/sprite-scene.js';
import { BOW_LAUNCH_HEIGHT_PX, SHOT_STRIKE_HEIGHT_PX } from '../../../../src/data/scene/projectiles/arc.js';
import { deckLaunch, postLaunch } from '../../../../src/data/scene/projectiles/launch.js';
import { ONE, tileToScreen } from '../../../../src/index.js';
import { entity, shotAt, snapshotOf } from '../../../support/fixtures.js';

/** Compass points: a quarter turn clockwise from north is east. */
const NORTH = 0;

const EAST = COMPASS_POINTS / 4;

describe('shot launch', () => {
  it('leaves a garrison shot from the half of its firing level that faces the mark', () => {
    const post = { x: -4, y: -150, halfWidth: 40 };
    const east = postLaunch(post, { x: 100, y: 0 }, 0);
    expect(east.dx).toBeCloseTo(post.x + post.halfWidth);
    expect(east.dy).toBeCloseTo(0);
    expect(east.height).toBe(-post.y);
    expect(postLaunch(post, { x: -100, y: 0 }, 0).dx).toBeCloseTo(post.x - post.halfWidth);
    for (const spread of [-1, -0.5, 0.5, 1]) {
      expect(postLaunch(post, { x: 100, y: 0 }, spread).dx).toBeGreaterThanOrEqual(post.x - 1e-9);
    }
  });

  it('spreads deck shots along the hull the ship faces, from the rail on the mark side', () => {
    const towardViewer = { x: 0, y: 100 };
    const bow = deckLaunch(EAST, towardViewer, 1);
    const stern = deckLaunch(EAST, towardViewer, -1);
    expect(bow.dx).toBeGreaterThan(0);
    expect(stern.dx).toBeCloseTo(-bow.dx);
    expect(bow.dy).toBeGreaterThan(0);
    expect(Math.abs(bow.dy)).toBeLessThan(Math.abs(bow.dx));

    const northBow = deckLaunch(NORTH, { x: 100, y: 0 }, 1);
    expect(northBow.dy).toBeLessThan(0);
    expect(northBow.dx).toBeGreaterThan(0);
    expect(Math.abs(northBow.dy)).toBeGreaterThan(Math.abs(northBow.dx));
  });

  it('keeps a deck shot leaving from its first spot when the ship turns and the bowman dies', () => {
    const ship = (heading: number) => entity(10, 1, 1, { Vehicle: { heading } });
    const bowman = { id: 11, components: { Rider: { vehicle: 10, boarding: false, leaving: null } } };
    const shot = shotAt(12, 1, 1, {
      source: 11,
      target: null,
      munitionType: 1,
      originX: ONE,
      originY: ONE,
      aimX: 9 * ONE,
      aimY: ONE,
      cover: null,
      impact: null,
    });
    const arrowAt = (snapshot: ReturnType<typeof snapshotOf>, incremental?: IncrementalScene) => {
      const arrow = collectSpriteScene(snapshot, {}, undefined, undefined, incremental).items.find(
        (d) => d.ref === 12,
      );
      return { x: arrow?.x, y: arrow?.y, lift: arrow?.lift };
    };
    const incremental = new IncrementalScene();
    const first = arrowAt(snapshotOf([ship(EAST), bowman, shot]), incremental);
    const later = snapshotOf([ship(NORTH), shot]);
    expect(arrowAt(later, incremental)).toEqual(first);
    // Read afresh, the same shot has lost its bowman and leaves from the bow height on the ship's anchor.
    expect(arrowAt(later).lift).toBeLessThan(first.lift ?? 0);
  });

  it('draws the arrow of the class his weapon plays the shooter as, kept after the shooter dies', () => {
    const long = { length: 1.3, thickness: 1.2 };
    const short = { length: 0.8, thickness: 1 };
    const SOLDIER = 31;
    const LONG_BOWMAN = 41;
    const LONG_BOW_GOOD = 42;
    const TRIBE = 2;
    const archer = entity(30, 1, 1, {
      Settler: { tribe: TRIBE, jobType: SOLDIER },
      Equipment: { weapon: { goodType: LONG_BOW_GOOD, degreeOfUse: 0 } },
    });
    const shot = shotAt(31, 1, 1, {
      source: 30,
      target: null,
      munitionType: 1,
      originX: ONE,
      originY: ONE,
      aimX: 9 * ONE,
      aimY: ONE,
      cover: null,
      impact: null,
    });
    const shapeIn = (snapshot: ReturnType<typeof snapshotOf>, incremental?: IncrementalScene) =>
      collectSpriteScene(
        snapshot,
        {
          shotShapes: (tribe, job) => (tribe === TRIBE && job === LONG_BOWMAN ? long : short),
          playedJobOf: (who) => (who.weaponGood === LONG_BOW_GOOD ? LONG_BOWMAN : who.jobType),
        },
        undefined,
        undefined,
        incremental,
      ).items.find((d) => d.ref === 31)?.shotShape;
    const incremental = new IncrementalScene();
    expect(shapeIn(snapshotOf([archer, shot]), incremental)).toBe(long);
    expect(shapeIn(snapshotOf([shot]), incremental)).toBe(long);
    expect(shapeIn(snapshotOf([shot]))).toBe(short);
  });

  it('flies a flatter munition on its own lob and from its own height, from the ground and off a deck alike', () => {
    const BOLT = 6;
    const peakFraction = 0.03;
    const launchHeight = BOW_LAUNCH_HEIGHT_PX - 6;
    const ship = entity(10, 1, 1, { Vehicle: { heading: EAST } });
    const aboard = { id: 11, components: { Rider: { vehicle: 10, boarding: false, leaving: null } } };
    const ashore = entity(12, 1, 1, { Settler: { tribe: 1 } });
    const liftHalfway = (source: number, munitionType: number) =>
      collectSpriteScene(
        snapshotOf([
          ship,
          aboard,
          ashore,
          shotAt(13, 5, 1, {
            source,
            target: null,
            munitionType,
            originX: ONE,
            originY: ONE,
            aimX: 9 * ONE,
            aimY: ONE,
            cover: null,
            impact: null,
          }),
        ]),
        {
          shotShapes: (_tribe, _job, munition) =>
            munition === BOLT
              ? { length: 1, thickness: 1, peakFraction, launchHeight }
              : { length: 1, thickness: 1 },
        },
      ).items.find((d) => d.ref === 13)?.lift ?? Number.NaN;
    const chord = tileToScreen(9, 1).x - tileToScreen(1, 1).x;
    const straight = (launchHeight + SHOT_STRIKE_HEIGHT_PX) / 2;
    expect(liftHalfway(12, BOLT)).toBeCloseTo(straight + chord * peakFraction);
    expect(liftHalfway(12, BOLT)).toBeLessThan(liftHalfway(12, 1));
    expect(liftHalfway(11, BOLT)).toBeLessThan(liftHalfway(11, 1));
  });

  it('sends a thrown good off from the hand of the facing its thrower draws, moving on its launch tick', () => {
    const LAUNCH_TICK = 10;
    const FLIGHT_TICKS = 4;
    const EAST_FACING = 4;
    const hands = Array.from({ length: 8 }, (_, facing) => ({ x: 10 * facing, y: -20 - facing }));
    const start = { x: ONE, y: 5 * ONE };
    // He drew back at a man to the east who walks off south, so the missile flies south of where he looks.
    const LOOKS_EAST = 0;
    const thrower = entity(40, 1, 5, {
      Settler: { tribe: 1 },
      WalkFacing: { direction: LOOKS_EAST, target: LOOKS_EAST },
    });
    const drawnAt = (tick: number, thrown: boolean, flightTicks = FLIGHT_TICKS) => {
      const Projectile = {
        source: 40,
        munitionType: 5,
        originX: start.x,
        originY: start.y,
        aimX: 3 * ONE,
        aimY: 13 * ONE,
        cover: null,
        impact: null,
        launchTick: LAUNCH_TICK,
        landTick: LAUNCH_TICK + flightTicks,
        ...(thrown ? { thrown: true } : {}),
      };
      const snapshot = snapshotOf([thrower, { id: 42, components: { Projectile } }], tick);
      const item = collectSpriteScene(snapshot, {
        shotShapes: () => ({ length: 1, thickness: 1, thrownFrom: hands }),
      }).items.find((d) => d.ref === 42);
      if (item === undefined) throw new Error('the shot is not drawn');
      return item;
    };
    const feet = tileToScreen(1, 5);
    const aim = tileToScreen(3, 13);
    const hand = hands[EAST_FACING];
    const loosed = drawnAt(LAUNCH_TICK, true);
    expect(loosed.releasedFrom).toEqual({ x: feet.x + (hand?.x ?? 0), y: feet.y + (hand?.y ?? 0) });
    const step = (aim.x - (loosed.releasedFrom?.x ?? 0)) / FLIGHT_TICKS;
    expect(loosed.x).toBeCloseTo((loosed.releasedFrom?.x ?? 0) + step);
    expect(drawnAt(LAUNCH_TICK + 1, true).x).toBeCloseTo(loosed.x + step);
    expect(drawnAt(LAUNCH_TICK + 1, true).releasedFrom).toBeUndefined();
    expect(drawnAt(LAUNCH_TICK + FLIGHT_TICKS - 1, true).x).toBeCloseTo(aim.x);
    // The shortest throw strikes on the next tick, so its launch tick flies the whole way.
    expect(drawnAt(LAUNCH_TICK, true, 1).x).toBeCloseTo(aim.x);
    expect(drawnAt(LAUNCH_TICK, false).releasedFrom).toBeUndefined();
  });
});

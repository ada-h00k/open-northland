import { describe, expect, it } from 'vitest';
import { firingPostLookup, lookSignAnchors } from '../../src/building-gfx/flag-points.js';
import type { LookSource } from '../../src/building-gfx/look-art.js';
import {
  GARRISON_FINIALS,
  PLACED_GARRISON_MASTS,
  TOWER_FIRING_POSTS,
} from '../../src/catalog/building-tweaks.js';
import type { ContentIr } from '../../src/ir/rows.js';

const WONDERS = 5;
const PYRAMID = 53;
const RECORD = 'wonder pyramid';

describe('lookSignAnchors', () => {
  const ir: ContentIr = {
    buildingFlagPoints: [
      { tribeId: WONDERS, typeId: PYRAMID, level: 0, x: 250, y: -156, editName: RECORD },
      { tribeId: WONDERS, typeId: PYRAMID, level: 1, x: 11, y: 37, editName: RECORD },
    ],
  };
  const PYRAMID_LOOK = 0;
  const BARE_LOOK = 1;
  const source = (stageLevels: number[], editName = RECORD): LookSource => ({
    typeId: PYRAMID,
    record: { tribeId: WONDERS, editName },
    stageLevels,
    level: 0,
  });
  const anchorsOf = lookSignAnchors(ir, [source([0, 1, 2]), source([0], 'wonder sphinx')]);

  it("plants the sign at the point the record authors on the stage's own body", () => {
    expect(anchorsOf(PYRAMID_LOOK, 0).flagPoint).toEqual({ x: 250, y: -156 });
    expect(anchorsOf(PYRAMID_LOOK, 1).flagPoint).toEqual({ x: 11, y: 37 });
  });

  it("takes the record's top point for a stage it authors none at, and for a level-less ask", () => {
    expect(anchorsOf(PYRAMID_LOOK, 2).flagPoint).toEqual({ x: 11, y: 37 });
    expect(anchorsOf(PYRAMID_LOOK, undefined).flagPoint).toEqual({ x: 11, y: 37 });
  });

  it("borrows no other record's point for a look whose record authors none", () => {
    expect(anchorsOf(BARE_LOOK, 0)).toEqual({});
  });

  it('flies a garrison flag from the placed mast of a tower record that authors none', () => {
    const SARACEN = 4;
    const VIKING = 1;
    const TOWER = 40;
    const SARACEN_TOWER = 'saracen tower';
    const authored = { tribeId: VIKING, typeId: TOWER, level: 0, x: -6, y: -239, editName: SARACEN_TOWER };
    const tower = (tribeId: number): LookSource => ({
      typeId: TOWER,
      record: { tribeId, editName: SARACEN_TOWER },
      stageLevels: [0],
      level: 0,
    });
    // The viking record reuses the name only to prove an authored mast outranks a placed one.
    const masts = lookSignAnchors({ buildingSoldierFlagPoints: [authored] }, [tower(SARACEN), tower(VIKING)]);
    expect(masts(0, 0).mastPoint).toEqual({
      ...PLACED_GARRISON_MASTS.get(SARACEN_TOWER),
      replaces: GARRISON_FINIALS.get(SARACEN_TOWER)?.[0],
    });
    expect(masts(1, 0).mastPoint).toEqual({
      x: authored.x,
      y: authored.y,
      replaces: GARRISON_FINIALS.get(SARACEN_TOWER)?.[0],
    });
  });

  it("measures each level's own body of a tower whose levels draw different ones", () => {
    const FRANK = 2;
    const [WATCHTOWER, STONE_TOWER] = [40, 41];
    const record = { tribeId: FRANK, editName: 'frank tower open_northland' };
    const mast = { tribeId: FRANK, x: -6, y: -285, editName: record.editName };
    const looks = [
      { typeId: WATCHTOWER, record, stageLevels: [0], level: 0 },
      { typeId: STONE_TOWER, record, stageLevels: [1], level: 1 },
    ];
    const ir = {
      buildingSoldierFlagPoints: [
        { ...mast, typeId: WATCHTOWER, level: 0 },
        { ...mast, typeId: STONE_TOWER, level: 1 },
      ],
    };
    const masts = lookSignAnchors(ir, looks);
    expect(masts(0, 0).mastPoint?.replaces).toBeUndefined();
    expect(masts(1, 1).mastPoint?.replaces).toEqual(GARRISON_FINIALS.get('frank tower')?.[0]);
  });

  it("fires from each level's own post and tucks the flag behind the merlons of the one that has them", () => {
    const BYZANTINE = 3;
    const LEVELS = [40, 41, 69];
    const record = { tribeId: BYZANTINE, editName: 'byzantine tower open_northland' };
    const looks = LEVELS.map((typeId, level) => ({ typeId, record, stageLevels: [level], level }));
    const ir = {
      buildingSoldierFlagPoints: LEVELS.map((typeId, level) => ({
        ...record,
        typeId,
        level,
        x: 10,
        y: -212,
      })),
    };
    const posts = firingPostLookup(looks);
    const authored = TOWER_FIRING_POSTS.get(record.editName);
    expect(new Set(authored).size).toBe(LEVELS.length);
    expect(LEVELS.map((_, look) => posts(look))).toEqual(authored);
    const masts = lookSignAnchors(ir, looks);
    expect(LEVELS.map((_, level) => masts(level, level).mastPoint?.behindFrom)).toEqual([
      undefined,
      -209,
      undefined,
    ]);
  });
});

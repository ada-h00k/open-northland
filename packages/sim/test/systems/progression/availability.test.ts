import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Building,
  discoverTechnology,
  grantScriptUnlock,
  setMapPermission,
  UnderConstruction,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { playerCommand, Simulation } from '../../../src/index.js';
import { ownedBuildings } from '../../../src/systems/ai-shared/seat-roster.js';
import { placing } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import {
  LOWER_TOWER_TYPE,
  SINGLE_TOWER_TYPE,
  singleTowerContent,
  TOP_TOWER_TYPE,
  topTowerContent,
  UPPER_TOWER_JOB,
  UPPER_TOWER_TYPE,
} from '../../fixtures/single-tower.js';
import { grassNodeMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const OTHER_NATION = 90;
const SEAT = 0;
const CIVILIST = 6;
const TOWER_AT = { x: 30, y: 16 };
const SITE = { x: 40, y: 16 };

/** A seat of the nation that only keeps the shared towers, with one of them standing and a settler near
 *  its next site. */
function keptTower(content = singleTowerContent()): { sim: Simulation; tower: Entity } {
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(64, 32) });
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, LOWER_TOWER_TYPE, VIKING),
    ...TOWER_AT,
    owner: SEAT,
    force: true,
  });
  sim.enqueueSetup({
    kind: 'spawnSettler',
    jobType: CIVILIST,
    x: SITE.x,
    y: SITE.y + 4,
    tribe: VIKING,
    owner: SEAT,
  });
  sim.step();
  const [tower] = ownedBuildings(sim.world, SEAT);
  if (tower === undefined) throw new Error('setup: the map tower does not stand');
  return { sim, tower };
}

/** The content whose single tower waits for the trade the upper one waits for. */
function lockedSingleTower(): ContentSet {
  const content = singleTowerContent();
  return parseContentSet({
    ...content,
    tribes: content.tribes.map((tribe) => ({
      ...tribe,
      ...(tribe.technology === undefined
        ? {}
        : {
            technology: {
              houses: tribe.technology.houses.map((row) =>
                row.house === SINGLE_TOWER_TYPE ? { ...row, jobs: [UPPER_TOWER_JOB] } : row,
              ),
            },
          }),
    })),
  });
}

const upgraded = (sim: Simulation, tower: Entity): boolean => {
  sim.enqueue(playerCommand(SEAT, { kind: 'upgradeBuilding', building: tower }));
  sim.step();
  return sim.world.has(tower, UnderConstruction);
};

/** The types of the seat's houses after it orders one of `buildingType` on open ground, the map's lines set
 *  by `lines`. */
const ordered = (buildingType: number, lines: (sim: Simulation) => void = () => {}): number[] => {
  const { sim } = keptTower();
  lines(sim);
  sim.enqueue(
    playerCommand(SEAT, {
      kind: 'placeBuilding',
      ...placing(sim.content, buildingType, VIKING),
      ...SITE,
    }),
  );
  sim.step();
  return ownedBuildings(sim.world, SEAT).map((e) => sim.world.get(e, Building).buildingType);
};

describe('a trade only another nation discovers', () => {
  it('stays closed with progression off, until a script line enables it', () => {
    const base = singleTowerContent();
    const need: ContentSet['tribes'][number]['jobRequirements'][number] = {
      target: 'job',
      targetId: UPPER_TOWER_JOB,
      requirement: 'need',
      amount: 1,
      experienceTypes: [],
    };
    const tribes = base.tribes.flatMap((tribe) =>
      tribe.typeId !== VIKING
        ? [tribe]
        : [
            { ...tribe, jobRequirements: [] },
            { ...tribe, typeId: OTHER_NATION, id: 'other_nation', jobRequirements: [need] },
          ],
    );
    const { sim } = keptTower({ ...base, tribes });
    sim.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
    sim.step();
    const status = () => sim.unlockStatus('job', UPPER_TOWER_JOB, VIKING, SEAT);
    expect(status()).toMatchObject({ allowed: true, enabled: false, foreign: true });
    expect(sim.unlockStatus('job', UPPER_TOWER_JOB, OTHER_NATION, SEAT).enabled).toBe(true);
    grantScriptUnlock(sim.world, 'enabled', SEAT, VIKING, 'job', UPPER_TOWER_JOB);
    expect(status().enabled).toBe(true);
  });
});

describe('a tower raised instead of ones its nation only keeps', () => {
  const OWN = [LOWER_TOWER_TYPE, SINGLE_TOWER_TYPE];
  const say = (typeId: number, allowed: boolean) => (sim: Simulation) =>
    setMapPermission(sim.world, { player: SEAT, tribe: VIKING, kind: 'house', typeId, allowed });

  it('follows the map ban on the first tower it stands in for, not one on the other', () => {
    expect(ordered(SINGLE_TOWER_TYPE, say(LOWER_TOWER_TYPE, false))).toEqual([LOWER_TOWER_TYPE]);
    expect(ordered(SINGLE_TOWER_TYPE, say(UPPER_TOWER_TYPE, false))).toEqual(OWN);
  });

  it('is opened again by the script line that allows the kept tower', () => {
    const lines = (sim: Simulation) => {
      say(LOWER_TOWER_TYPE, false)(sim);
      grantScriptUnlock(sim.world, 'allowed', SEAT, VIKING, 'house', LOWER_TOWER_TYPE);
    };
    expect(ordered(SINGLE_TOWER_TYPE, lines)).toEqual(OWN);
  });

  it('goes by the line that names it before one for the kept tower', () => {
    const lines = (sim: Simulation) => {
      say(LOWER_TOWER_TYPE, false)(sim);
      say(SINGLE_TOWER_TYPE, true)(sim);
    };
    expect(ordered(SINGLE_TOWER_TYPE, lines)).toEqual(OWN);
  });

  it('is discovered with the kept tower', () => {
    const { sim } = keptTower(lockedSingleTower());
    const enabled = () => sim.unlockStatus('house', SINGLE_TOWER_TYPE, VIKING, SEAT).enabled;
    expect(enabled()).toBe(false);
    grantScriptUnlock(sim.world, 'enabled', SEAT, VIKING, 'house', LOWER_TOWER_TYPE);
    expect(enabled()).toBe(true);
  });
});

describe('a house its nation only keeps', () => {
  it('is never started, while the one the nation raises is', () => {
    expect(ordered(LOWER_TOWER_TYPE)).toEqual([LOWER_TOWER_TYPE]);
    expect(ordered(SINGLE_TOWER_TYPE)).toEqual([LOWER_TOWER_TYPE, SINGLE_TOWER_TYPE]);
  });

  it('still rises to its next tier once the technology of that tier is met', () => {
    const { sim, tower } = keptTower();
    expect(sim.unlockStatus('house', UPPER_TOWER_TYPE, VIKING, SEAT)).toMatchObject({
      allowed: false,
      upgradeOnly: true,
      enabled: false,
    });
    expect(upgraded(sim, tower)).toBe(false);
    discoverTechnology(sim.world, SEAT, VIKING, 'job', UPPER_TOWER_JOB);
    sim.step();
    expect(sim.unlockStatus('house', UPPER_TOWER_TYPE, VIKING, SEAT)).toMatchObject({
      allowed: false,
      upgradeOnly: true,
      enabled: true,
    });
    expect(upgraded(sim, tower)).toBe(true);
  });

  it('is no tier a house rises to at the foot of its chain', () => {
    const { sim } = keptTower();
    expect(sim.unlockStatus('house', LOWER_TOWER_TYPE, VIKING, SEAT).upgradeOnly).toBeUndefined();
  });

  it('stays as it is where the map forbids the next tier', () => {
    const { sim, tower } = keptTower();
    sim.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
    setMapPermission(sim.world, {
      player: SEAT,
      tribe: VIKING,
      kind: 'house',
      typeId: UPPER_TOWER_TYPE,
      allowed: false,
    });
    sim.step();
    expect(sim.unlockStatus('house', UPPER_TOWER_TYPE, VIKING, SEAT).upgradeOnly).toBeUndefined();
    expect(upgraded(sim, tower)).toBe(false);
  });
});

describe('a level one nation alone has', () => {
  const FRANK = 2;
  const base = topTowerContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      tribes: [
        ...base.tribes,
        {
          typeId: FRANK,
          id: 'frank',
          kind: 'civilization',
          permissions: { job: [], good: [], house: [LOWER_TOWER_TYPE, UPPER_TOWER_TYPE] },
        },
      ],
      buildings: base.buildings.map((b) => ({
        ...b,
        nations: b.typeId === TOP_TOWER_TYPE ? [VIKING] : [VIKING, FRANK],
      })),
    }),
  );
  /** Whether the seat may build each level of the tower on a map with these lines. */
  const mayBuild = (lines: Readonly<Record<number, boolean>>) => {
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(64, 32) });
    for (const [typeId, allowed] of Object.entries(lines))
      setMapPermission(sim.world, {
        player: SEAT,
        tribe: VIKING,
        kind: 'house',
        typeId: Number(typeId),
        allowed,
      });
    return [LOWER_TOWER_TYPE, UPPER_TOWER_TYPE, TOP_TOWER_TYPE].map(
      (type) => sim.unlockStatus('house', type, VIKING, SEAT).allowed,
    );
  };

  it('is banned with the shared level it rises from, unless the map names it', () => {
    expect(mayBuild({})).toEqual([true, true, true]);
    expect(mayBuild({ [UPPER_TOWER_TYPE]: false })).toEqual([true, false, false]);
    expect(mayBuild({ [UPPER_TOWER_TYPE]: false, [TOP_TOWER_TYPE]: true })).toEqual([true, false, true]);
  });

  it('leaves the shared levels their own lines', () => {
    expect(mayBuild({ [LOWER_TOWER_TYPE]: false })).toEqual([false, true, true]);
  });
});

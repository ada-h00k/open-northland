import { describe, expect, it } from 'vitest';
import { extractBuildings, parseIniSections } from '../../../src/ini.js';
import { HOUSES_INI } from '../../fixtures/ini-sources.js';

describe('extractBuildings', () => {
  it('maps [logichousetype] records to validated BuildingType IR (logictype id, debugname slug)', () => {
    const buildings = extractBuildings(parseIniSections(HOUSES_INI), {
      file: 'DataCnmd/types/houses.ini',
      layer: 'mod',
    });
    const src = { file: 'DataCnmd/types/houses.ini', block: 'logichousetype', layer: 'mod' };
    expect(buildings).toEqual([
      {
        typeId: 30,
        id: 'wardenhall',
        kind: 'storage', // logicmaintype 1
        homeSize: 0,
        furnishedFamilies: 0,
        buildOnBioPattern: false,
        canEnableDefenceMode: true, // logicCanEnableDefenceMode 1
        refillsOwnStock: false,
        ignoreContinents: false,
        workers: [{ jobType: 51, count: 3 }],
        stock: [
          { goodType: 20, capacity: 90, input: false },
          { goodType: 22, capacity: 90, input: false },
        ],
        produces: [],
        recipes: [],
        construction: [], // build cost is overlaid from the graphics table, not the logic table
        shelterCapacity: 0, // the garrison size is authored balance, overlaid at the app boundary
        source: src,
      },
      {
        typeId: 31,
        id: 'burrow_nest_00',
        kind: 'home', // logicmaintype 2
        homeSize: 1, // logichomesize
        furnishedFamilies: 0,
        buildOnBioPattern: false,
        canEnableDefenceMode: false,
        refillsOwnStock: false,
        ignoreContinents: false,
        workers: [],
        stock: [{ goodType: 20, capacity: 4, input: true }],
        produces: [],
        recipes: [],
        construction: [],
        shelterCapacity: 0,
        source: src,
      },
      {
        typeId: 44,
        id: 'grind_lodge_00',
        kind: 'workplace', // logicmaintype 3
        homeSize: 0,
        furnishedFamilies: 0,
        buildOnBioPattern: true,
        canEnableDefenceMode: false,
        refillsOwnStock: false,
        ignoreContinents: false,
        workers: [{ jobType: 51, count: 1 }],
        stock: [],
        produces: [22, 20], // logicproduction output good ids, in file order
        recipes: [],
        construction: [],
        shelterCapacity: 0,
        source: src,
      },
      {
        typeId: 10,
        id: 'work_well_00',
        kind: 'workplace',
        homeSize: 0,
        furnishedFamilies: 0,
        buildOnBioPattern: true,
        collectAtomic: 44, // the engine's well pump for logictype 10, not an .ini key
        canEnableDefenceMode: false,
        refillsOwnStock: true, // the engine refills the well's water every game second, no worker needed
        ignoreContinents: false,
        workers: [{ jobType: 51, count: 1 }],
        stock: [{ goodType: 20, capacity: 1, input: false }],
        produces: [20],
        recipes: [],
        construction: [],
        shelterCapacity: 0,
        source: src,
      },
      {
        typeId: 11,
        id: 'work_hive_00',
        kind: 'workplace',
        homeSize: 0,
        furnishedFamilies: 0,
        buildOnBioPattern: true,
        collectAtomic: 45, // the engine's hive pick-up for logictype 11
        canEnableDefenceMode: false,
        refillsOwnStock: true,
        ignoreContinents: false,
        workers: [{ jobType: 51, count: 1 }],
        stock: [{ goodType: 22, capacity: 1, input: false }],
        produces: [22],
        recipes: [],
        construction: [],
        shelterCapacity: 0,
        source: src,
      },
    ]);
  });

  it('marks the engine prayer sites by logictype: 37 the temple, 1 the headquarters', () => {
    const buildings = extractBuildings(
      parseIniSections(
        [37, 1, 51]
          .map((type) => `[logichousetype]\ndebugname "house ${type}"\nlogictype ${type}\nlogicmaintype 3\n`)
          .join('\n'),
      ),
      { file: 'f.ini' },
    );
    expect(buildings.map((b) => [b.typeId, b.prayerSite])).toEqual([
      [37, 'temple'],
      [1, 'headquarters'],
      [51, undefined], // the Artemis wonder is a temple by name only
    ]);
  });

  it('reads the types a house stands in for in file order, and refuses a line of any other shape', () => {
    const house = (lines: string) =>
      extractBuildings(parseIniSections(`[logichousetype]\ndebugname "tower"\nlogictype 68\n${lines}`), {
        file: 'houses.ini',
      })[0];
    expect(house('logicstandsinfor 41\nlogicstandsinfor 40\n')?.standsInFor).toEqual([41, 40]);
    expect(house('')).not.toHaveProperty('standsInFor');
    expect(() => house('logicstandsinfor 40 41\n')).toThrow(/logicstandsinfor <type>/);
    expect(() => house('logicstandsinfor tower\n')).toThrow(/logicstandsinfor <type>/);
  });

  it('reads a sandstorm off its line, and refuses one with a field missing or one too many', () => {
    const house = (numbers: string) =>
      extractBuildings(
        parseIniSections(
          `[logichousetype]\ndebugname "work pyramid"\nlogictype 60\nlogicmaintype 3\nlogicsandstorm ${numbers}\n`,
        ),
        { file: 'houses.ini', layer: 'mod' },
      )[0]?.sandstorm;
    expect(house('82 20 60 30 10 15 31 50 51 52 65 66 32 90')).toEqual({
      chargeGood: 82,
      chargeFull: 20,
      radius: 60,
      coreRadius: 30,
      callRadius: 10,
      gatherSeconds: 15,
      seconds: 31,
      walkPacePct: 50,
      attackPacePct: 51,
      shotLossPct: 52,
      kin: { walkPacePct: 65, attackPacePct: 66 },
      wanderRadius: 32,
      wanderPace: 90,
    });
    expect(() => house('82 20 60 30 10 15 31 50 51 52 65 66 32')).toThrow(/logicsandstorm/);
    expect(() => house('82 20 60 30 10 15 31 50 51 52 65 66 35 32 90')).toThrow(/logicsandstorm/);
  });

  it('reads a market off its two pack keys, and refuses a line with a field missing', () => {
    const house = (lines: string) =>
      extractBuildings(
        parseIniSections(
          `[logichousetype]\ndebugname "work bazaar"\nlogictype 62\nlogicmaintype 3\n${lines}\n`,
        ),
        { file: 'houses.ini', layer: 'mod' },
      )[0]?.market;
    expect(house('logicstock 5 10 1')).toBeUndefined();
    expect(
      house(
        'logicmarket 600 10 150 40 250 480 10 2\nlogicmarketspoils 60 30 180 600\nlogicmarketgood 5 20 60 1\nlogicmarketgood 7 120 20 0',
      ),
    ).toEqual({
      purse: 600,
      pursePerPerson: 10,
      buyPct: 150,
      sellFloorPct: 40,
      buyCeilingPct: 250,
      recoverySeconds: 480,
      talkValue: 10,
      dealSeconds: 2,
      spoils: { soldier: 60, civilian: 30, building: 180, depth: 600 },
      goods: [
        { goodType: 5, value: 20, depth: 60, sellable: true },
        { goodType: 7, value: 120, depth: 20, sellable: false },
      ],
    });
    expect(() => house('logicmarket 600 10 150 40 250 480 10\nlogicmarketgood 5 20 60 1')).toThrow(
      /logicmarket/,
    );
    expect(() => house('logicmarket 600 10 150 40 250 480 10 2\nlogicmarketgood 5 20 60')).toThrow(
      /logicmarketgood/,
    );
    expect(() => house('logicmarket 600 10 150 40 250 480 10 2\nlogicmarketgood 5 20 60 2')).toThrow(
      /0 or 1/,
    );
    expect(() =>
      house('logicmarket 600 10 150 40 250 480 10 2\nlogicmarketspoils 60 30 180\nlogicmarketgood 5 20 60 1'),
    ).toThrow(/logicmarketspoils/);
  });

  it('reads the written-out recipe and the drawn game of a hunters` house', () => {
    const [hut] = extractBuildings(
      parseIniSections(
        '[logichousetype]\ndebugname "hunter hut"\nlogictype 61\nlogicmaintype 3\n' +
          'logicrecipeinput 84 1\nlogicrecipeoutput 21 3\nlogicrecipeoutput 9 2\n' +
          'logicgame 84 12 50\nlogicgamesign 106 33 4\nlogicgamesign 107 33 2 3 0\nlogicgametribe 11 12\n' +
          'logicgameground desert 14\nlogicgameground mountain 12 14\nlogicgamesharepct 100 80 50\n',
      ),
      { file: 'f.ini' },
    );
    expect(hut?.recipes).toMatchObject([
      {
        inputs: [{ goodType: 84, amount: 1 }],
        outputs: [
          { goodType: 21, amount: 3 },
          { goodType: 9, amount: 2 },
        ],
      },
    ]);
    expect(hut?.game).toEqual({
      good: 84,
      signsPerAnimal: 12,
      skillPct: 50,
      signs: [
        { landscapeType: 106, atomic: 33, times: 4, headings: [] },
        { landscapeType: 107, atomic: 33, times: 2, headings: [3, 0] },
      ],
      tribes: [11, 12],
      grounds: [
        { climate: 'desert', tribes: [14] },
        { climate: 'mountain', tribes: [12, 14] },
      ],
      hunterSharePct: [100, 80, 50],
    });
  });

  it.each(['logicrecipeinput 84', 'logicrecipeoutput 21 3 1'])('refuses the recipe line `%s`', (line) => {
    const ini = `[logichousetype]\nlogictype 61\nlogicrecipeoutput 9 2\n${line}\n`;
    expect(() => extractBuildings(parseIniSections(ini), { file: 'f.ini' })).toThrow(
      `\`${line}\` should read`,
    );
  });

  it('refuses a hunters` house whose game lines are short or name no known ground', () => {
    const house = (lines: string) => () =>
      extractBuildings(
        parseIniSections(`[logichousetype]\ndebugname "hunter hut"\nlogictype 61\nlogicmaintype 3\n${lines}`),
        { file: 'f.ini' },
      );
    const signs = 'logicgamesign 106 33 4\nlogicgametribe 11\nlogicgamesharepct 100\n';
    expect(house(`logicgame 84 12 50\n${signs}`)).not.toThrow();
    expect(house(`logicgame 84 12\n${signs}`)).toThrow(/bad `logicgame` lines in f.ini/);
    expect(house(`logicgame 84 12 50\n${signs}logicgameground jungle 14\n`)).toThrow(/bad `logicgame` lines/);
  });

  it('reads a vehicle yard`s spawned type and its off-continent site flag', () => {
    // The real ship yards: `logicmaintype 6`, the vehicle they spawn, and the flag that puts the site
    // on the water beside them. The handcart yard carries no flag.
    const yards = extractBuildings(
      parseIniSections(
        '[logichousetype]\ndebugname "ship_small"\nlogictype 44\nlogicmaintype 6\nlogicworker 24 3\n' +
          'logicignorecontinentsflag 1\nlogicvehicletype 3\n' +
          '[logichousetype]\ndebugname "handcart"\nlogictype 42\nlogicmaintype 6\nlogicvehicletype 1\n',
      ),
      { file: 'f.ini' },
    );
    expect(yards.map((b) => [b.kind, b.vehicleType, b.ignoreContinents])).toEqual([
      ['vehicle', 3, true],
      ['vehicle', 1, false],
    ]);
  });
});

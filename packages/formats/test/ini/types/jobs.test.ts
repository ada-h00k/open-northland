import { describe, expect, it } from 'vitest';
import { extractJobExperience, extractJobs, extractTribes, parseIniSections } from '../../../src/ini.js';
import {
  JOBTYPES_INI,
  JOBXP_INI,
  NATION_TRIBETYPES_INI,
  TRIBETYPES_INI,
} from '../../fixtures/ini-sources.js';

describe('extractJobs', () => {
  it('collects repeated allow/forbid atomic lines into ordered arrays, and baseatomics as one base job', () => {
    const jobs = extractJobs(parseIniSections(JOBTYPES_INI), { file: 'Data/logic/jobtypes.ini' });
    const src = { file: 'Data/logic/jobtypes.ini', block: 'jobtype', layer: 'base' };
    expect(jobs).toEqual([
      {
        typeId: 7,
        id: 'nestward',
        name: 'nestward',
        allowedAtomics: [12, 19],
        baseJob: 40,
        forbiddenAtomics: [88],
        needsReligion: false,
        ignoresHomeHouse: false,
        changesProduction: false,
        needsWorkHouse: true,
        source: src,
      },
      // `&` and spaces slug to single underscores, matching extractLandscape's slug rules.
      {
        typeId: 40,
        id: 'reed_moss_picker',
        name: 'reed & moss picker',
        allowedAtomics: [12],
        baseJob: undefined,
        forbiddenAtomics: [],
        needsReligion: false,
        ignoresHomeHouse: false,
        changesProduction: undefined, // no flag line: the reader treats the production as changeable
        needsWorkHouse: undefined,
        source: src,
      },
    ]);
  });
});

describe('extractJobExperience', () => {
  it('maps [humanjobexperiencetype] records to validated HumanJobExperienceType IR', () => {
    const tracks = extractJobExperience(parseIniSections(JOBXP_INI), {
      file: 'Data/logic/humanjobexperiencetypes.ini',
    });
    const src = {
      file: 'Data/logic/humanjobexperiencetypes.ini',
      block: 'humanjobexperiencetype',
      layer: 'base',
    };
    expect(tracks).toEqual([
      // A "general" track carries no `good` -> goodType omitted; no `baserepeatcounter` loads as 10.
      {
        typeId: 5,
        id: 'gatherer_basic',
        name: 'gatherer basic',
        jobType: 33,
        goodTypes: [],
        experienceFactor: 110,
        baseRepeatCounter: 10,
        source: src,
      },
      // A good-specific track carries `good`.
      {
        typeId: 6,
        id: 'gatherer_reed',
        name: 'gatherer reed',
        jobType: 33,
        goodTypes: [22],
        experienceFactor: 260,
        baseRepeatCounter: 10,
        source: src,
      },
      // `baserepeatcounter` is captured when present.
      {
        typeId: 47,
        id: 'tiller_grain',
        name: 'tiller grain',
        jobType: 34,
        goodTypes: [24],
        experienceFactor: 115,
        baseRepeatCounter: 3,
        source: src,
      },
      // One track can deliberately group several product variants.
      {
        typeId: 59,
        id: 'healer_potions',
        name: 'healer potions',
        jobType: 30,
        goodTypes: [44, 45],
        experienceFactor: 100,
        baseRepeatCounter: 10,
        source: src,
      },
    ]);
  });

  it("fills the record's two good slots across repeated `good` lines, dropping the rest", () => {
    const oneLine = extractJobExperience(
      parseIniSections('[humanjobexperiencetype]\ntype 1\njob 30\ngood 44 45 46\n'),
      { file: 'f.ini' },
    );
    const perLine = extractJobExperience(
      parseIniSections('[humanjobexperiencetype]\ntype 1\njob 30\ngood 44\ngood 45\ngood 46\n'),
      { file: 'f.ini' },
    );
    expect(oneLine[0]?.goodTypes).toEqual([44, 45]);
    expect(perLine[0]?.goodTypes).toEqual([44, 45]);
  });
});

describe('extractTribes', () => {
  it('reads a monster tribe off its forms, with its rules, looks and initial natural weapon type', () => {
    const tribes = extractTribes(
      parseIniSections(
        [
          '[tribetype]\ntype 1\nallowjob 31\nallowhouse 3\nallowequip 30\n', // a playable tribe
          '[tribetype]\ntype 5\nname "weresnake"\nmonsterForm 16 "weresnake_sheep"\nmonsterForm 31 "weresnake"\n' +
            'monsterHideFlag 1\nmonsterAttackStanceFlag 1\nownSkinFlag 1\nbloodColor "slateblue"\n' +
            'noFootprintsFlag 1\nallowjob 16\nallowjob 31\nallowequip 30\n',
          '[tribetype]\ntype 42\nname "dragon"\nmonsterForm 31 "dragon"\nmonsterHitpoints 20000\n' +
            'bloodColor "burgundy"\nbloodVolume 250\nallowjob 31\nallowequip 30\n',
          // Equipment without a house no longer makes a monster: only a form does.
          '[tribetype]\ntype 6\nallowjob 31\nallowequip 30\n',
        ].join(''),
      ),
      { file: 'synthetic.ini' },
    );
    expect(
      tribes.map(
        ({ typeId, naturalWeaponType, monster, ownSkin, bloodColor, bloodVolumePct, noFootprints }) => ({
          typeId,
          naturalWeaponType,
          monster,
          ownSkin,
          bloodColor,
          bloodVolumePct,
          noFootprints,
        }),
      ),
    ).toEqual([
      { typeId: 1 },
      {
        typeId: 5,
        naturalWeaponType: 1,
        monster: {
          hide: true,
          startsInAttack: true,
          forms: [
            { jobType: 16, species: 'weresnake_sheep' },
            { jobType: 31, species: 'weresnake' },
          ],
        },
        ownSkin: true,
        bloodColor: 'slateblue',
        noFootprints: true,
      },
      {
        typeId: 42,
        naturalWeaponType: 1,
        monster: { hitpoints: 20000, forms: [{ jobType: 31, species: 'dragon' }] },
        bloodColor: 'burgundy',
        bloodVolumePct: 250,
      },
      { typeId: 6 },
    ]);
  });

  it('throws on a monster form without a job and a species, on monster rules without a form, and on a number that is none', () => {
    expect(() =>
      extractTribes(parseIniSections('[tribetype]\ntype 5\nmonsterForm "weresnake"\n'), { file: 'f.ini' }),
    ).toThrow(/`monsterForm` without a job and a species/);
    expect(() =>
      extractTribes(parseIniSections('[tribetype]\ntype 5\nmonsterHitpoints 9000\n'), { file: 'f.ini' }),
    ).toThrow(/`monsterHitpoints` on a tribe without a `monsterForm`/);
    expect(() =>
      extractTribes(parseIniSections('[tribetype]\ntype 5\nmonsterForm 31 "x"\nmonsterHitpoints 20k\n'), {
        file: 'f.ini',
      }),
    ).toThrow(/`monsterHitpoints 20k` is no whole number/);
  });
  it("reads a tribe's soldier traits, absent on a tribe naming none", () => {
    const tribes = extractTribes(
      parseIniSections(
        '[tribetype]\ntype 2\nsoldierDamageTakenPct 0 92\nsoldierDamageTakenPct 3 92\n' +
          'soldierArrowBlockChance 10\nsoldierArrowBlockSound 77\nsoldierStepTicks 1\n' +
          '[tribetype]\ntype 4\nsoldierDamageTakenPct 4 110\nsoldierStepTicks -1\n[tribetype]\ntype 1\n',
      ),
      { file: 'synthetic.ini' },
    );
    expect(tribes.map((t) => t.soldier)).toEqual([
      {
        damageTakenPct: { '0': 92, '3': 92 },
        arrowBlock: { chancePct: 10, soundType: 77 },
        stepTicks: 1,
      },
      { damageTakenPct: { '4': 110 }, stepTicks: -1 },
      undefined,
    ]);
  });

  it('throws on a soldier trait without its numbers or an arrow block without its sound', () => {
    const read = (body: string) => () =>
      extractTribes(parseIniSections(`[tribetype]\ntype 2\n${body}`), { file: 'f.ini' });
    expect(read('soldierDamageTakenPct 92\n')).toThrow(/`soldierDamageTakenPct` without an armor material/);
    expect(read('soldierArrowBlockChance 10\n')).toThrow(/come together/);
    expect(read('soldierStepTicks one\n')).toThrow(/is no whole number/);
  });

  it('reads a mixed herd from its two lines, and throws on one without the other', () => {
    const read = (lines: string) =>
      extractTribes(parseIniSections(`[tribetype]\ntype 4\n${lines}`), { file: 'f.ini' })[0]?.mixedHerd;
    expect(read('mixedHerdAlongPct 100 40\nmixedHerdLimit 22\n')).toEqual({ alongPct: [100, 40], limit: 22 });
    expect(read('')).toBeUndefined();
    expect(() => read('mixedHerdLimit 22\n')).toThrow(/come together/);
    expect(() => read('mixedHerdAlongPct\nmixedHerdLimit 22\n')).toThrow(/lacks its whole numbers/);
    expect(() => read('mixedHerdAlongPct 100\nmixedHerdAlongPct 40\nmixedHerdLimit 22\n')).toThrow(
      /repeated/,
    );
  });

  it('reads each practice house once, none on a tribe without them', () => {
    const lines = 'practiceHouse 38\npracticeHouse 40\npracticeHouse 38\n';
    const tribes = extractTribes(parseIniSections(`[tribetype]\ntype 3\n${lines}[tribetype]\ntype 1\n`), {
      file: 'f.ini',
    });
    expect(tribes.map(({ practiceHouses }) => practiceHouses)).toEqual([[38, 40], []]);
  });

  it('throws on a malformed practice house', () => {
    const read = (body: string) => () =>
      extractTribes(parseIniSections(`[tribetype]\ntype 3\n${body}`), { file: 'f.ini' });
    expect(read('practiceHouse 38 39\n')).toThrow(/`practiceHouse 38 39` lacks its whole numbers/);
    expect(read('practiceHouse school\n')).toThrow(/`practiceHouse school` lacks its whole numbers/);
  });

  it('reads the rites of a temple from their three lines, and refuses a part of them', () => {
    const read = (body: string) =>
      extractTribes(parseIniSections(`[tribetype]\ntype 3\n${body}`), { file: 'f.ini' })[0]?.templeRites;
    const grace = 'templeGrace 8 50 2500\n';
    const care = 'divineCareRite 120 10 70\n';
    const age = 'goldenAgeRite 240 5 95\n';
    expect(read(grace + care + age)).toEqual({
      goodType: 8,
      gracePerUnit: 50,
      graceMax: 2500,
      divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
      goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 95 },
    });
    expect(read('')).toBeUndefined();
    expect(() => read(grace + care)).toThrow();
    expect(() => read(`${grace}divineCareRite 120 10\n${age}`)).toThrow();
  });

  it('reads the home tax of a tribe, and refuses a part of it or a fuller home that pays less', () => {
    const read = (body: string) =>
      extractTribes(parseIniSections(`[tribetype]\ntype 3\n${body}`), { file: 'f.ini' })[0]?.homeTax;
    expect(read('homeTax 8 120 50 30\n')).toEqual({ goodType: 8, seconds: [120, 50, 30] });
    expect(read('')).toBeUndefined();
    expect(() => read('homeTax 8\n')).toThrow();
    expect(() => read('homeTax 8 120\nhomeTax 8 120\n')).toThrow();
    expect(() => read('homeTax 8 120 61\n')).toThrow();
  });

  it('maps `setatomic` triples to (jobType, atomicId, animation) bindings in file order', () => {
    const tribes = extractTribes(parseIniSections(TRIBETYPES_INI), {
      file: 'DataCnmd/tribetypes12/tribetypes.ini',
      layer: 'mod',
    });
    expect(tribes).toHaveLength(1);
    expect(tribes[0]).toMatchObject({ typeId: 4, id: 'fenling', name: 'fenling' });
    // The `//`-comment on the third line is stripped by the parser, so the animation token is clean.
    // A repeated (jobType, atomicId) pair is kept in file order - consumers resolve last-wins.
    expect(tribes[0]?.atomicBindings).toEqual([
      { jobType: 50, atomicId: 61, animation: 'fen_broodling_rest' },
      { jobType: 51, atomicId: 65, animation: 'fen_forager_lift' },
      { jobType: 55, atomicId: 90, animation: 'fen_barge_drift' },
      { jobType: 51, atomicId: 65, animation: 'fen_forager_lift_b' },
    ]);
  });

  it('collects interleaved `jobEnables*` edges in exact source order, skipping a malformed line', () => {
    const tribes = extractTribes(parseIniSections(TRIBETYPES_INI), {
      file: 'DataCnmd/tribetypes12/tribetypes.ini',
      layer: 'mod',
    });
    // The real data interleaves the four kinds within a block, so edges keep verbatim file order
    // (good, house, good, job, vehicle here) - NOT regrouped by kind. The malformed
    // `jobEnablesGood notanint 22` (non-int jobType) is dropped, like a malformed setatomic line.
    expect(tribes[0]?.jobEnables).toEqual([
      { jobType: 51, kind: 'good', targetId: 22 },
      { jobType: 51, kind: 'house', targetId: 31 },
      { jobType: 50, kind: 'good', targetId: 24 },
      { jobType: 51, kind: 'job', targetId: 50 },
      { jobType: 51, kind: 'vehicle', targetId: 37 },
    ]);
  });

  it('collects `{need,train}for{job,good}` requirements with their expType list, in source order', () => {
    const tribes = extractTribes(parseIniSections(TRIBETYPES_INI), {
      file: 'DataCnmd/tribetypes12/tribetypes.ini',
      layer: 'mod',
    });
    // The `need`/`train` prefix + `job`/`good` suffix decompose into the two dimensions; the optional
    // second expType (`needforjob 50 8 6 7`) is captured, a single one (`needforgood 22 12 9`) too,
    // and the synthetic "school" expType (71/54) on `train*` rides through unvalidated. The malformed
    // `needforjob notanint 8 3` (non-int targetId) is dropped, like a malformed jobEnables line.
    expect(tribes[0]?.jobRequirements).toEqual([
      { requirement: 'need', target: 'job', targetId: 50, amount: 8, experienceTypes: [6, 7] },
      { requirement: 'need', target: 'good', targetId: 22, amount: 12, experienceTypes: [9] },
      { requirement: 'train', target: 'job', targetId: 50, amount: 8, experienceTypes: [71] },
      { requirement: 'train', target: 'good', targetId: 24, amount: 6, experienceTypes: [54] },
    ]);
  });

  it("reads a tribe's nation traits, absent on a tribe naming none", () => {
    const tribes = extractTribes(parseIniSections(NATION_TRIBETYPES_INI), { file: 'synthetic.ini' });
    expect(tribes.map((t) => t.nation)).toEqual([
      {
        workPacePct: [
          { jobType: 7, pct: 125, goodTypes: [] },
          { jobType: 8, pct: 125, goodTypes: [3, 6, 7] },
        ],
        carryFreeGoods: { '8': [3, 6, 7] },
        carryPairs: [7],
        experienceMaxPct: { '11': 125 },
        fightExperiencePct: 50,
        huntCadaverPct: 150,
        slaughterYieldPct: 60,
        soldierDrillLimit: 100,
        jobSightNodes: { '27': 36 },
        houseAnyGround: [10],
      },
      undefined,
    ]);
  });

  it('throws on a nation trait line without its whole numbers or a key given twice', () => {
    const read = (body: string) => () =>
      extractTribes(parseIniSections(`[tribetype]\ntype 2\n${body}`), { file: 'f.ini' });
    expect(read('experienceMaxPct 11\n')).toThrow(/`experienceMaxPct 11` lacks its whole numbers/);
    expect(read('jobSightNodes 27 36 1\n')).toThrow(/lacks its whole numbers/);
    expect(read('workPacePct 22\n')).toThrow(/lacks its whole numbers/);
    expect(read('carryFreeGoods 8\n')).toThrow(/lacks its whole numbers/);
    expect(read('houseAnyGround well\n')).toThrow(/lacks its whole numbers/);
    expect(read('fightExperiencePct 200\nfightExperiencePct 50\n')).toThrow(/`fightExperiencePct` repeated/);
    expect(read('huntCadaverPct lots\n')).toThrow(/is no whole number/);
    expect(read('experienceMaxPct 11 125\nexperienceMaxPct 11 150\n')).toThrow(/repeated/);
    expect(read('workPacePct 8 125 5\nworkPacePct 8 150 5\n')).toThrow(/`workPacePct 8` repeated/);
    expect(read('workPacePct 8 125\nworkPacePct 8 150\n')).toThrow(/`workPacePct 8` repeated/);
  });
});

it('preserves all required house discoveries across repeated rows and lists', () => {
  const [tribe] = extractTribes(
    parseIniSections(`[tribetype]
type 3
toBuildHouseNeedJob 8 4
toBuildHouseNeedJob 8 7
toBuildHouseNeedGood 8 2 9
toBuildHouseNeedGood 8 9 6
`),
    { file: 'synthetic.ini' },
  );
  expect(tribe?.technology?.houses).toEqual([{ house: 8, jobs: [4, 7], goods: [2, 9, 6], works: [] }]);
});

it('reads the works a house waits for, and refuses a line without its numbers', () => {
  const read = (lines: string) =>
    extractTribes(parseIniSections(`[tribetype]\ntype 3\n${lines}`), { file: 'synthetic.ini' })[0]?.technology
      ?.houses;
  expect(read('toBuildHouseNeedJob 8 4\ntoBuildHouseNeedWorks 8 40 23\n')).toEqual([
    { house: 8, jobs: [4], goods: [], works: [{ amount: 40, experienceTypes: [23] }] },
  ]);
  expect(() => read('toBuildHouseNeedWorks 8 40\n')).toThrow(/lacks its whole numbers/);
  expect(() => read('toBuildHouseNeedWorks 8 many 23\n')).toThrow(/lacks its whole numbers/);
});

it('reads the houses that open another beside its own requirements, whichever row comes first', () => {
  const read = (rows: string) =>
    extractTribes(parseIniSections(`[tribetype]\ntype 3\n${rows}`), { file: 'synthetic.ini' })[0]?.technology
      ?.houses;
  expect(read('houseEnablesHouse 9 8\ntoBuildHouseNeedJob 8 4\ntoBuildHouseNeedJob 9 5\n')).toEqual([
    { house: 8, jobs: [4], goods: [], works: [], openedBy: [9] },
    { house: 9, jobs: [5], goods: [], works: [] },
  ]);
  expect(() => read('houseEnablesHouse 9 8\n')).toThrow(/opens a house nothing closes/);
  expect(() => read('toBuildHouseNeedJob 8 4\nhouseEnablesHouse 9\n')).toThrow(/two whole numbers/);
});

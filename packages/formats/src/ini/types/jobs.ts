import {
  GOOD_SLOTS_PER_TRACK,
  HomeTaxRule,
  type HouseWorks,
  HumanJobExperienceType,
  type JobEnables,
  type JobEnablesKind,
  type JobRequirement,
  type JobRequirementKind,
  type JobRequirementTarget,
  JobType,
  MixedHerd,
  MonsterTribe,
  NationTraits,
  SoldierTraits,
  TempleRitesRule,
  TribeRecord,
  type WorkPace,
} from '@open-northland/data';
import type { RuleSection } from '../grammar.js';
import { makeSource, requireTypeId, type SourceRef, slug } from '../ir-fields.js';
import { findProps, getAllIntValues, getInt, getIntList, getStr } from '../props.js';

export function extractJobs(sections: readonly RuleSection[], src: SourceRef): JobType[] {
  const jobs: JobType[] = [];
  for (const sec of sections) {
    if (sec.name !== 'jobtype') continue;
    const typeId = requireTypeId(sec, 'jobtype', src);
    const name = getStr(sec, 'name');
    jobs.push(
      JobType.parse({
        typeId,
        id: name ? slug(name) : `job_${typeId}`,
        name,
        allowedAtomics: getIntList(sec, 'allowatomic'),
        baseJob: getInt(sec, 'baseatomics'),
        forbiddenAtomics: getIntList(sec, 'forbidatomic'),
        needsReligion: getInt(sec, 'needsReligionFlag') === 1,
        ignoresHomeHouse: getInt(sec, 'ignoresHomeHouseFlag') === 1,
        changesProduction: optionalFlag(getInt(sec, 'userCanChangeProductionFlag')),
        needsWorkHouse: optionalFlag(getInt(sec, 'mustHaveWorkHouseFlag')),
        source: makeSource(src, 'jobtype'),
      }),
    );
  }
  return jobs;
}

/** A `0`/`1` flag the record may leave out; the reader owns the default for an absent one. */
function optionalFlag(value: number | undefined): boolean | undefined {
  return value === undefined ? undefined : value === 1;
}

/** A track always names its owning `job`, so a record without one throws. */
export function extractJobExperience(
  sections: readonly RuleSection[],
  src: SourceRef,
): HumanJobExperienceType[] {
  const tracks: HumanJobExperienceType[] = [];
  for (const sec of sections) {
    if (sec.name !== 'humanjobexperiencetype') continue;
    const typeId = requireTypeId(sec, 'humanjobexperiencetype', src);
    const name = getStr(sec, 'name');
    const jobType = getInt(sec, 'job');
    if (jobType === undefined) {
      throw new Error(`ini: [humanjobexperiencetype] without a numeric \`job\` in ${src.file}`);
    }
    tracks.push(
      HumanJobExperienceType.parse({
        typeId,
        id: name ? slug(name) : `jobxp_${typeId}`,
        name,
        jobType,
        goodTypes: getAllIntValues(sec, 'good').slice(0, GOOD_SLOTS_PER_TRACK),
        experienceFactor: getInt(sec, 'experiencefactor'),
        baseRepeatCounter: getInt(sec, 'baserepeatcounter'),
        source: makeSource(src, 'humanjobexperiencetype'),
      }),
    );
  }
  return tracks;
}

const JOB_ENABLES_KIND: Readonly<Record<string, JobEnablesKind>> = {
  jobEnablesGood: 'good',
  jobEnablesHouse: 'house',
  jobEnablesJob: 'job',
  jobEnablesVehicle: 'vehicle',
};

/** The four kinds interleave within a job's block, so one file-order pass keeps the source order. */
function extractJobEnables(sec: RuleSection): JobEnables[] {
  const edges: JobEnables[] = [];
  for (const p of sec.props) {
    const kind = JOB_ENABLES_KIND[p.key];
    if (kind === undefined) continue;
    const jobType = Number.parseInt(p.values[0] ?? '', 10);
    const targetId = Number.parseInt(p.values[1] ?? '', 10);
    if (Number.isNaN(jobType) || Number.isNaN(targetId)) continue;
    edges.push({ jobType, kind, targetId });
  }
  return edges;
}

const JOB_REQUIREMENT_KEY: Readonly<
  Record<string, { requirement: JobRequirementKind; target: JobRequirementTarget }>
> = {
  needforjob: { requirement: 'need', target: 'job' },
  needforgood: { requirement: 'need', target: 'good' },
  trainforjob: { requirement: 'train', target: 'job' },
  trainforgood: { requirement: 'train', target: 'good' },
};

/** A line with no experience-type id still yields a record; only a missing target or amount skips it. */
function extractJobRequirements(sec: RuleSection): JobRequirement[] {
  const reqs: JobRequirement[] = [];
  for (const p of sec.props) {
    const decomposed = JOB_REQUIREMENT_KEY[p.key];
    if (decomposed === undefined) continue;
    const targetId = Number.parseInt(p.values[0] ?? '', 10);
    const amount = Number.parseInt(p.values[1] ?? '', 10);
    if (Number.isNaN(targetId) || Number.isNaN(amount)) continue;
    const experienceTypes: number[] = [];
    for (const raw of p.values.slice(2)) {
      const expType = Number.parseInt(raw, 10);
      if (!Number.isNaN(expType)) experienceTypes.push(expType);
    }
    reqs.push({ ...decomposed, targetId, amount, experienceTypes });
  }
  return reqs;
}

/** Original behavior: a person's weapon resets to type 1. Whether a monster's claw stays equipped
 *  across all five body-form job changes is not traced; keeping it there is an approximation. */
const MONSTER_INITIAL_WEAPON_TYPE = 1;

/** A record's `<key> 1` flag, absent unless it is set. */
function setFlag(sec: RuleSection, key: string): true | undefined {
  return getInt(sec, key) === 1 ? true : undefined;
}

/** The keys that rule a monster tribe, which only a tribe with a form may carry. */
const MONSTER_RULE_KEYS = ['monsterHitpoints', 'monsterAttackStanceFlag', 'monsterHideFlag'] as const;

/** A record's `<key> <n>` number, undefined when absent; a value that is no integer throws. */
function strictInt(sec: RuleSection, key: string, src: SourceRef): number | undefined {
  const raw = findProps(sec, key)[0]?.values[0];
  if (raw === undefined) return undefined;
  if (!/^-?\d+$/.test(raw)) throw new Error(`ini: \`${key} ${raw}\` is no whole number in ${src.file}`);
  return Number.parseInt(raw, 10);
}

/** A record's monster tribe from its `monsterForm <job> "<species>"` lines and `monster*` rules; undefined
 *  for a record without a form. A form line without a job number and a species name throws, and so does
 *  a rule on a record without a form. */
function extractMonster(sec: RuleSection, src: SourceRef): MonsterTribe | undefined {
  const forms = findProps(sec, 'monsterForm').map((p) => {
    const jobType = Number.parseInt(p.values[0] ?? '', 10);
    const species = p.values[1];
    if (Number.isNaN(jobType) || species === undefined || species === '')
      throw new Error(`ini: \`monsterForm\` without a job and a species in ${src.file}`);
    return { jobType, species };
  });
  if (forms.length === 0) {
    const stray = MONSTER_RULE_KEYS.find((key) => findProps(sec, key).length > 0);
    if (stray !== undefined)
      throw new Error(`ini: \`${stray}\` on a tribe without a \`monsterForm\` in ${src.file}`);
    return undefined;
  }
  return MonsterTribe.parse({
    forms,
    hitpoints: strictInt(sec, 'monsterHitpoints', src),
    startsInAttack: setFlag(sec, 'monsterAttackStanceFlag'),
    hide: setFlag(sec, 'monsterHideFlag'),
  });
}

/** A record's `soldier*` traits; undefined for a record without one. A trait line without whole numbers
 *  throws, and so does an arrow block without its sound. */
function extractSoldierTraits(sec: RuleSection, src: SourceRef): SoldierTraits | undefined {
  const damageTakenPct: Record<string, number> = {};
  for (const p of findProps(sec, 'soldierDamageTakenPct')) {
    const [material, pct] = p.values;
    if (material === undefined || pct === undefined || !/^\d+$/.test(material) || !/^\d+$/.test(pct))
      throw new Error(
        `ini: \`soldierDamageTakenPct\` without an armor material and a percent in ${src.file}`,
      );
    damageTakenPct[material] = Number.parseInt(pct, 10);
  }
  const chancePct = strictInt(sec, 'soldierArrowBlockChance', src);
  const soundType = strictInt(sec, 'soldierArrowBlockSound', src);
  if ((chancePct === undefined) !== (soundType === undefined))
    throw new Error(
      `ini: \`soldierArrowBlockChance\` and \`soldierArrowBlockSound\` come together in ${src.file}`,
    );
  const stepTicks = strictInt(sec, 'soldierStepTicks', src);
  if (Object.keys(damageTakenPct).length === 0 && chancePct === undefined && stepTicks === undefined)
    return undefined;
  return SoldierTraits.parse({
    damageTakenPct,
    arrowBlock: chancePct === undefined ? undefined : { chancePct, soundType },
    stepTicks,
  });
}

/** Every `<key>` line of a record through `read`, which gets the line's whole numbers and returns
 *  undefined for a line of the wrong shape; such a line, or a value that is no whole number, throws. */
function nationLines<T>(
  sec: RuleSection,
  key: string,
  src: SourceRef,
  read: (values: number[]) => T | undefined,
): T[] {
  return findProps(sec, key).map((p) => {
    const row = p.values.every((v) => /^\d+$/.test(v))
      ? read(p.values.map((v) => Number.parseInt(v, 10)))
      : undefined;
    if (row === undefined)
      throw new Error(`ini: \`${key} ${p.values.join(' ')}\` lacks its whole numbers in ${src.file}`);
    return row;
  });
}

/** A record's `<key> <n>` that may appear once; a repeated line throws. */
function singleInt(sec: RuleSection, key: string, src: SourceRef): number | undefined {
  if (findProps(sec, key).length > 1) throw new Error(`ini: \`${key}\` repeated in ${src.file}`);
  return strictInt(sec, key, src);
}

/** A record's `<key> <id> <value>` lines keyed by id; an id named twice throws. */
function nationTable(sec: RuleSection, key: string, src: SourceRef): Record<string, number> {
  const table: Record<string, number> = {};
  const pairs = nationLines(sec, key, src, ([id, value, ...extra]) =>
    id === undefined || value === undefined || extra.length > 0 ? undefined : { id: String(id), value },
  );
  for (const { id, value } of pairs) {
    if (id in table) throw new Error(`ini: \`${key} ${id}\` repeated in ${src.file}`);
    table[id] = value;
  }
  return table;
}

/** Marks a `workPacePct` line that names no good, so it holds for every work of its job. */
const EVERY_GOOD = 'every';

/** `workPacePct <jobType> <pct> [<goodType> ...]` lines; a job given twice for every good, or twice for one
 *  good, throws. */
function extractWorkPace(sec: RuleSection, src: SourceRef): WorkPace[] {
  const paces = nationLines(sec, 'workPacePct', src, ([jobType, pct, ...goodTypes]) =>
    jobType === undefined || pct === undefined ? undefined : { jobType, pct, goodTypes },
  );
  const seen = new Set<string>();
  for (const { jobType, goodTypes } of paces) {
    for (const scope of goodTypes.length === 0 ? [EVERY_GOOD] : goodTypes.map(String)) {
      const slot = `${jobType}:${scope}`;
      if (seen.has(slot)) throw new Error(`ini: \`workPacePct ${jobType}\` repeated in ${src.file}`);
      seen.add(slot);
    }
  }
  return paces;
}

/** `carryFreeGoods <jobType> <goodType> ...` lines keyed by job, a repeated job adding its goods. */
function extractCarryFreeGoods(sec: RuleSection, src: SourceRef): Record<string, number[]> {
  const table: Record<string, number[]> = {};
  const lines = nationLines(sec, 'carryFreeGoods', src, ([jobType, ...goodTypes]) =>
    jobType === undefined || goodTypes.length === 0 ? undefined : { job: String(jobType), goodTypes },
  );
  for (const { job, goodTypes } of lines) {
    const goods = table[job] ?? [];
    for (const good of goodTypes) if (!goods.includes(good)) goods.push(good);
    table[job] = goods;
  }
  return table;
}

/** A record's `<key> <id>` lines, one id each, in file order without repeats. */
function idList(sec: RuleSection, key: string, src: SourceRef): number[] {
  const ids = nationLines(sec, key, src, ([id, ...extra]) => (extra.length > 0 ? undefined : id));
  return [...new Set(ids)];
}

/** A record's nation traits; undefined for a record without one. */
function extractNationTraits(sec: RuleSection, src: SourceRef): NationTraits | undefined {
  const traits = {
    workPacePct: extractWorkPace(sec, src),
    carryFreeGoods: extractCarryFreeGoods(sec, src),
    carryPairs: idList(sec, 'carryPairs', src),
    experienceMaxPct: nationTable(sec, 'experienceMaxPct', src),
    fightExperiencePct: singleInt(sec, 'fightExperiencePct', src),
    huntCadaverPct: singleInt(sec, 'huntCadaverPct', src),
    slaughterYieldPct: singleInt(sec, 'slaughterYieldPct', src),
    soldierDrillLimit: singleInt(sec, 'soldierDrillLimit', src),
    jobSightNodes: nationTable(sec, 'jobSightNodes', src),
    houseAnyGround: idList(sec, 'houseAnyGround', src),
  };
  const carriesAny = Object.values(traits).some(
    (value) => value !== undefined && (typeof value === 'number' || Object.keys(value).length > 0),
  );
  return carriesAny ? NationTraits.parse(traits) : undefined;
}

/** A record's `mixedHerd*` lines; undefined for a record without one. One without the other throws. */
function extractMixedHerd(sec: RuleSection, src: SourceRef): MixedHerd | undefined {
  const [alongPct, ...repeated] = nationLines(sec, 'mixedHerdAlongPct', src, (chances) =>
    chances.length === 0 ? undefined : [...chances],
  );
  if (repeated.length > 0) throw new Error(`ini: \`mixedHerdAlongPct\` repeated in ${src.file}`);
  const limit = singleInt(sec, 'mixedHerdLimit', src);
  if (alongPct === undefined && limit === undefined) return undefined;
  if (alongPct === undefined || limit === undefined)
    throw new Error(`ini: \`mixedHerdAlongPct\` and \`mixedHerdLimit\` come together in ${src.file}`);
  return MixedHerd.parse({ alongPct, limit });
}

/** A record's temple rites; undefined for a record without one. Their three lines come together. */
function extractTempleRites(sec: RuleSection, src: SourceRef): TempleRitesRule | undefined {
  const triple = (key: string): readonly [number, number, number] | undefined => {
    const [line, ...repeated] = nationLines(sec, key, src, ([first, second, third, ...extra]) =>
      first === undefined || second === undefined || third === undefined || extra.length > 0
        ? undefined
        : ([first, second, third] as const),
    );
    if (repeated.length > 0) throw new Error(`ini: \`${key}\` repeated in ${src.file}`);
    return line;
  };
  const grace = triple('templeGrace');
  const care = triple('divineCareRite');
  const age = triple('goldenAgeRite');
  if (grace === undefined && care === undefined && age === undefined) return undefined;
  if (grace === undefined || care === undefined || age === undefined)
    throw new Error(
      `ini: \`templeGrace\`, \`divineCareRite\` and \`goldenAgeRite\` come together in ${src.file}`,
    );
  return TempleRitesRule.parse({
    goodType: grace[0],
    gracePerUnit: grace[1],
    graceMax: grace[2],
    divineCare: { seconds: care[0], leftPct: care[1], graceAtTen: care[2] },
    goldenAge: { seconds: age[0], bonusTenths: age[1], graceAtTen: age[2] },
  });
}

/** A record's `homeTax <goodType> <seconds> ...` line; undefined for a record without one. */
function extractHomeTax(sec: RuleSection, src: SourceRef): HomeTaxRule | undefined {
  const [tax, ...repeated] = nationLines(sec, 'homeTax', src, ([goodType, ...seconds]) =>
    goodType === undefined || seconds.length === 0 ? undefined : { goodType, seconds },
  );
  if (repeated.length > 0) throw new Error(`ini: \`homeTax\` repeated in ${src.file}`);
  return tax === undefined ? undefined : HomeTaxRule.parse(tax);
}

/** The readable mod `tribetypes.ini` covers the playable tribes and the animal tribes alike. */
export function extractTribes(sections: readonly RuleSection[], src: SourceRef): TribeRecord[] {
  const tribes: TribeRecord[] = [];
  for (const sec of sections) {
    if (sec.name !== 'tribetype') continue;
    const typeId = requireTypeId(sec, 'tribetype', src);
    const name = getStr(sec, 'name');
    const atomicBindings: { jobType: number; atomicId: number; animation: string }[] = [];
    for (const p of findProps(sec, 'setatomic')) {
      const jobType = Number.parseInt(p.values[0] ?? '', 10);
      const atomicId = Number.parseInt(p.values[1] ?? '', 10);
      const animation = p.values[2];
      if (Number.isNaN(jobType) || Number.isNaN(atomicId) || animation === undefined) continue;
      atomicBindings.push({ jobType, atomicId, animation });
    }
    const monster = extractMonster(sec, src);
    tribes.push(
      TribeRecord.parse({
        typeId,
        id: name ? slug(name) : `tribe_${typeId}`,
        name,
        naturalWeaponType: monster === undefined ? undefined : MONSTER_INITIAL_WEAPON_TYPE,
        monster,
        ownSkin: setFlag(sec, 'ownSkinFlag'),
        bloodColor: getStr(sec, 'bloodColor'),
        bloodVolumePct: strictInt(sec, 'bloodVolume', src),
        noFootprints: setFlag(sec, 'noFootprintsFlag'),
        mixedHerd: extractMixedHerd(sec, src),
        soldier: extractSoldierTraits(sec, src),
        nation: extractNationTraits(sec, src),
        atomicBindings,
        permissions: {
          job: getIntList(sec, 'allowjob'),
          house: getIntList(sec, 'allowhouse'),
          good: getIntList(sec, 'allowgood'),
        },
        technology: extractTechnology(sec, src),
        jobEnables: extractJobEnables(sec),
        jobRequirements: extractJobRequirements(sec),
        practiceHouses: idList(sec, 'practiceHouse', src),
        templeRites: extractTempleRites(sec, src),
        homeTax: extractHomeTax(sec, src),
        source: makeSource(src, 'tribetype'),
      }),
    );
  }
  return tribes;
}

/** Our key: `houseEnablesHouse <opener> <house>` opens `house` with the discovery of `opener`, beside its own
 *  `toBuildHouseNeed*` rows. */
const HOUSE_OPENS_HOUSE_KEY = 'houseEnablesHouse';

/** Our key: `toBuildHouseNeedWorks <house> <amount> <expType>...` opens a house once one person has done that many
 *  works on the named tracks. */
const HOUSE_WORKS_KEY = 'toBuildHouseNeedWorks';

function extractTechnology(sec: RuleSection, src: SourceRef) {
  const houses = new Map<
    number,
    { house: number; jobs: number[]; goods: number[]; works: HouseWorks[]; openedBy?: number[] }
  >();
  const rowOf = (house: number) => {
    let row = houses.get(house);
    if (row === undefined) {
      row = { house, jobs: [], goods: [], works: [] };
      houses.set(house, row);
    }
    return row;
  };
  for (const p of sec.props) {
    if (p.key === HOUSE_WORKS_KEY) {
      const line = p.values.join(' ');
      if (!/^\d+ \d+( \d+)+$/.test(line))
        throw new Error(`ini: \`${HOUSE_WORKS_KEY} ${line}\` lacks its whole numbers in ${src.file}`);
      const [house = 0, amount = 0, ...experienceTypes] = p.values.map(Number);
      rowOf(house).works.push({ amount, experienceTypes });
      continue;
    }
    if (p.key !== 'toBuildHouseNeedJob' && p.key !== 'toBuildHouseNeedGood') continue;
    const [house, ...ids] = p.values.map(Number);
    if (house === undefined || !Number.isInteger(house) || !ids.every(Number.isInteger)) continue;
    const row = rowOf(house);
    const targets = p.key === 'toBuildHouseNeedJob' ? row.jobs : row.goods;
    for (const id of ids) if (!targets.includes(id)) targets.push(id);
  }
  for (const p of sec.props) {
    if (p.key !== HOUSE_OPENS_HOUSE_KEY) continue;
    const line = `\`${HOUSE_OPENS_HOUSE_KEY} ${p.values.join(' ')}\``;
    if (!/^\d+ \d+$/.test(p.values.join(' ')))
      throw new Error(`ini: ${line} lacks its two whole numbers in ${src.file}`);
    const [opener = 0, house = 0] = p.values.map(Number);
    const row = houses.get(house);
    if (row === undefined) throw new Error(`ini: ${line} opens a house nothing closes in ${src.file}`);
    row.openedBy ??= [];
    if (!row.openedBy.includes(opener)) row.openedBy.push(opener);
  }
  return { houses: [...houses.values()] };
}

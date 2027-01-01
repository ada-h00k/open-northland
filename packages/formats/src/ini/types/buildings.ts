import {
  BUILDING_KIND,
  type BuildingKind,
  BuildingType,
  type GoodQuantity,
  HouseGame,
  type Market,
  type MarketSpoils,
  PRAYER_SITE,
  type PrayerSite,
  SandstormPower,
} from '@open-northland/data';
import type { RuleSection } from '../grammar.js';
import { makeSource, type SourceRef, slug } from '../ir-fields.js';
import { findProps, getInt, getIntList, getIntValues, getStr } from '../props.js';

/** The source names no kind: these `logicmaintype` ids are observed from the `houses.ini` records. */
const HOUSE_KIND_BY_MAIN_TYPE: Readonly<Record<number, BuildingKind>> = {
  1: BUILDING_KIND.storage,
  2: BUILDING_KIND.home,
  3: BUILDING_KIND.workplace,
  4: BUILDING_KIND.training,
  5: BUILDING_KIND.tower,
  6: BUILDING_KIND.vehicle,
  7: BUILDING_KIND.wonder,
};

/** The engine's per-`logictype` collect action joined into `BuildingType.collectAtomic`, which owns the
 *  evidence: the well pump at type 10, the hive pick-up at type 11. */
const COLLECT_ATOMIC_BY_LOGIC_TYPE: Readonly<Record<number, number>> = {
  10: 44,
  11: 45,
};

/** The engine's self-filling house types joined into `BuildingType.refillsOwnStock`: the well and the hive. */
const SELF_FILLING_LOGIC_TYPES: ReadonlySet<number> = new Set([10, 11]);

/** The engine's prayer-site house types joined into `BuildingType.prayerSite`: temple and headquarters. */
const PRAYER_SITE_BY_LOGIC_TYPE: Readonly<Record<number, PrayerSite>> = {
  37: PRAYER_SITE.temple,
  1: PRAYER_SITE.headquarters,
};

/** Owner's design, not original data: the extra families each home tier takes while furnished, by
 *  building id. */
const FURNISHED_FAMILIES_BY_HOME_ID: Readonly<Record<string, number>> = {
  home_level_00: 1,
  home_level_01: 1,
  home_level_02: 1,
  home_level_03: 2,
  home_level_04: 2,
};

function houseKind(mainType: number | undefined): BuildingType['kind'] {
  if (mainType === undefined) return 'maintype_unknown';
  return HOUSE_KIND_BY_MAIN_TYPE[mainType] ?? `maintype_${mainType}`;
}

/** `logicsandstorm <charge good> <full charge> <radius> <core radius> <call radius> <gather seconds>
 *  <seconds> <walk pct> <attack pct> <shot loss pct> <kin walk pct> <kin attack pct> <wander radius>
 *  <wander pace>`, whole or an error: a short line would leave a house whose workers charge nothing,
 *  and a long one shift the numbers. */
function sandstormOf(sec: RuleSection, src: SourceRef): SandstormPower | undefined {
  const row = getIntValues(sec, 'logicsandstorm');
  if (row.length === 0) return undefined;
  const [chargeGood, chargeFull, radius, coreRadius, callRadius, gatherSeconds, seconds, ...shares] = row;
  const [walkPacePct, attackPacePct, shotLossPct, kinWalk, kinAttack, wanderRadius, wanderPace, ...rest] =
    shares;
  const parsed = SandstormPower.safeParse({
    chargeGood,
    chargeFull,
    radius,
    coreRadius,
    callRadius,
    gatherSeconds,
    seconds,
    walkPacePct,
    attackPacePct,
    shotLossPct,
    kin: { walkPacePct: kinWalk, attackPacePct: kinAttack },
    wanderRadius,
    wanderPace,
  });
  if (!parsed.success || rest.length > 0) throw new Error(`ini: bad \`logicsandstorm\` line in ${src.file}`);
  return parsed.data;
}

/** Fields of a `logicmarket`, a `logicmarketgood` and a `logicmarketspoils` line, all the pack's own keys. */
const MARKET_FIELDS = 8;
const MARKET_GOOD_FIELDS = 4;
const MARKET_SPOILS_FIELDS = 4;

/** `logicmarketspoils <soldier> <civilian> <building per 10000 hit points> <depth>`; undefined for a market without the line. */
function marketSpoilsOf(sec: RuleSection, src: SourceRef): MarketSpoils | undefined {
  const [soldier, civilian, building, depth, ...rest] = getIntValues(sec, 'logicmarketspoils');
  if (soldier === undefined) return undefined;
  if (civilian === undefined || building === undefined || depth === undefined || rest.length > 0)
    throw new Error(`ini: \`logicmarketspoils\` needs ${MARKET_SPOILS_FIELDS} numbers in ${src.file}`);
  return { soldier, civilian, building, depth };
}

/** `logicmarket <purse> <pursePerPerson> <buyPct> <sellFloorPct> <buyCeilingPct> <recoverySeconds>
 *  <talkValue> <dealSeconds>` with one `logicmarketgood <good> <value> <depth> <sellable 0|1>` a traded good and at most one
 *  {@link marketSpoilsOf} line; undefined for a house with no market. */
function marketOf(sec: RuleSection, src: SourceRef): Market | undefined {
  const [
    purse,
    pursePerPerson,
    buyPct,
    sellFloorPct,
    buyCeilingPct,
    recoverySeconds,
    talkValue,
    dealSeconds,
    ...rest
  ] = getIntValues(sec, 'logicmarket');
  const goods = findProps(sec, 'logicmarketgood').map((prop) => {
    const [goodType, value, depth, sellable] = prop.values.map((field) => Number.parseInt(field, 10));
    if (
      prop.values.length !== MARKET_GOOD_FIELDS ||
      goodType === undefined ||
      value === undefined ||
      depth === undefined ||
      (sellable !== 0 && sellable !== 1)
    )
      throw new Error(
        `ini: \`logicmarketgood\` needs ${MARKET_GOOD_FIELDS} numbers, the last 0 or 1, in ${src.file}`,
      );
    return { goodType, value, depth, sellable: sellable === 1 };
  });
  const spoils = marketSpoilsOf(sec, src);
  if (purse === undefined && goods.length === 0 && spoils === undefined) return undefined;
  if (
    purse === undefined ||
    pursePerPerson === undefined ||
    buyPct === undefined ||
    sellFloorPct === undefined ||
    buyCeilingPct === undefined ||
    recoverySeconds === undefined ||
    talkValue === undefined ||
    dealSeconds === undefined ||
    rest.length > 0
  )
    throw new Error(`ini: \`logicmarket\` needs ${MARKET_FIELDS} numbers in ${src.file}`);
  return {
    purse,
    pursePerPerson,
    buyPct,
    sellFloorPct,
    buyCeilingPct,
    recoverySeconds,
    talkValue,
    dealSeconds,
    ...(spoils === undefined ? {} : { spoils }),
    goods,
  };
}

/** The goods the `key` lines of a house list with their amounts (`<key> <good> <amount>`). */
function goodQuantities(sec: RuleSection, key: string): GoodQuantity[] {
  const quantities: GoodQuantity[] = [];
  for (const p of findProps(sec, key)) {
    const goodType = Number.parseInt(p.values[0] ?? '', 10);
    const amount = Number.parseInt(p.values[1] ?? '', 10);
    if (Number.isNaN(goodType) || Number.isNaN(amount)) continue;
    quantities.push({ goodType, amount });
  }
  return quantities;
}

/** The game a house's hunters bring down (`logicgame <good> <signs per animal> <skill percent>`,
 *  `logicgamesign`, `logicgametribe`, `logicgameground`, `logicgamesharepct`), or undefined without the
 *  `logicgame` line. */
function houseGame(sec: RuleSection, src: SourceRef): HouseGame | undefined {
  const [good, signsPerAnimal, skillPct] = getIntValues(sec, 'logicgame');
  if (good === undefined) return undefined;
  const parsed = HouseGame.safeParse({
    good,
    signsPerAnimal,
    skillPct,
    signs: findProps(sec, 'logicgamesign').map(({ values }) => {
      const [landscapeType, atomic, times, ...headings] = values.map(Number);
      return { landscapeType, atomic, times, headings };
    }),
    tribes: getIntValues(sec, 'logicgametribe'),
    grounds: findProps(sec, 'logicgameground').map(({ values: [climate, ...tribes] }) => ({
      climate,
      tribes: tribes.map(Number),
    })),
    hunterSharePct: getIntValues(sec, 'logicgamesharepct'),
  });
  if (!parsed.success) throw new Error(`ini: bad \`logicgame\` lines in ${src.file}`);
  return parsed.data;
}

/**
 * A house record keys its id on `logictype`, not the `type` every other table uses, and its name on
 * `debugname`. `logicbuildonbiopattern` is retained because it directly gates placement, and the engine's
 * per-type collect action, self-filling stock and prayer site are joined here; unrelated graphics and
 * placement extras (`debugcolor`, other `logicbuildon*`) remain outside this slice.
 */
export function extractBuildings(sections: readonly RuleSection[], src: SourceRef): BuildingType[] {
  const buildings: BuildingType[] = [];
  for (const sec of sections) {
    if (sec.name !== 'logichousetype') continue;
    const typeId = getInt(sec, 'logictype');
    if (typeId === undefined) {
      throw new Error(`ini: [logichousetype] without a numeric \`logictype\` in ${src.file}`);
    }
    const name = getStr(sec, 'debugname');
    const vehicleType = getInt(sec, 'logicvehicletype');
    const workers: { jobType: number; count: number }[] = [];
    for (const p of findProps(sec, 'logicworker')) {
      const jobType = Number.parseInt(p.values[0] ?? '', 10);
      const count = Number.parseInt(p.values[1] ?? '', 10);
      if (Number.isNaN(jobType) || Number.isNaN(count)) continue;
      workers.push({ jobType, count });
    }
    const stock: { goodType: number; capacity: number; input: boolean }[] = [];
    for (const p of findProps(sec, 'logicstock')) {
      const goodType = Number.parseInt(p.values[0] ?? '', 10);
      const capacity = Number.parseInt(p.values[1] ?? '', 10);
      // The third value is a flag read as "nonzero", never an amount (original behavior, unconfirmed
      // against the running original).
      const flag = Number.parseInt(p.values[2] ?? '', 10);
      if (Number.isNaN(goodType) || Number.isNaN(capacity)) continue;
      stock.push({ goodType, capacity, input: !Number.isNaN(flag) && flag !== 0 });
    }
    const id = name ? slug(name) : `house_${typeId}`;
    const sandstorm = sandstormOf(sec, src);
    const market = marketOf(sec, src);
    const made = goodQuantities(sec, 'logicrecipeoutput');
    const game = houseGame(sec, src);
    buildings.push(
      BuildingType.parse({
        typeId,
        id,
        kind: houseKind(getInt(sec, 'logicmaintype')),
        schoolSize: getInt(sec, 'logicSchoolSize'),
        homeSize: getInt(sec, 'logichomesize') ?? 0,
        furnishedFamilies: FURNISHED_FAMILIES_BY_HOME_ID[id] ?? 0,
        buildOnBioPattern: getInt(sec, 'logicbuildonbiopattern') === 1,
        collectAtomic: COLLECT_ATOMIC_BY_LOGIC_TYPE[typeId],
        refillsOwnStock: SELF_FILLING_LOGIC_TYPES.has(typeId),
        prayerSite: PRAYER_SITE_BY_LOGIC_TYPE[typeId],
        maxPerPlayer: getInt(sec, 'logicmaxperplayer'),
        ...(sandstorm !== undefined ? { sandstorm } : {}),
        ...(market !== undefined ? { market } : {}),
        canEnableDefenceMode: getInt(sec, 'logicCanEnableDefenceMode') === 1,
        ...(vehicleType !== undefined ? { vehicleType } : {}),
        ignoreContinents: getInt(sec, 'logicignorecontinentsflag') === 1,
        workers,
        stock,
        produces: getIntList(sec, 'logicproduction'),
        ...(made.length > 0
          ? { recipes: [{ inputs: goodQuantities(sec, 'logicrecipeinput'), outputs: made }] }
          : {}),
        ...(game !== undefined ? { game } : {}),
        source: makeSource(src, 'logichousetype'),
      }),
    );
  }
  return buildings;
}

import {
  type BuildingFootprint,
  type BuildingLook,
  type BuildingType,
  defaultLook,
  type GoodQuantity,
  variantLook,
} from '@open-northland/data';
import { type HouseRecordLevels, upgradeChains, widenFootprint } from '@open-northland/formats/ini';

const KEY_SEPARATOR = '\u0000';

function key(...parts: readonly (string | number)[]): string {
  return parts.join(KEY_SEPARATOR);
}

/** The rows a look's footprint, hit points and cost derive from. */
export interface LookValueSources {
  readonly buildings: readonly Pick<BuildingType, 'typeId' | 'upgradeTarget' | 'construction'>[];
  /** Every named house record; the first entry of a `(tribe, EditName, typeId)` wins. */
  readonly houseRecords: readonly HouseRecordLevels[];
}

/**
 * Each look with the ground, life and cost its type has as this look. The footprint is the record's own
 * at the look's first stage, its family body and reserved zone widened by the default looks of every type
 * of the type's upgrade chain in the same set, its own type's included. The hit points and the cost of
 * raising the type's own tier are the record's own at the first stage, so a new house beside an old one
 * changes neither of the old one's. The cost is stated only where it differs from the type's.
 */
export function withLookValues(looks: readonly BuildingLook[], sources: LookValueSources): BuildingLook[] {
  const records = new Map<string, HouseRecordLevels>();
  for (const record of sources.houseRecords) {
    const at = key(record.tribe, record.editName, record.typeId);
    if (!records.has(at)) records.set(at, record);
  }
  const own = (look: BuildingLook) => {
    const record = records.get(key(look.record.tribeId, look.record.editName, look.typeId));
    const [level] = look.stageLevels;
    if (record === undefined || level === undefined) return {};
    return {
      footprint: record.footprints.get(level),
      hitpoints: record.hitpoints.get(level),
      construction: record.construction.get(level),
    };
  };
  const pairs = new Map<string, BuildingLook[]>();
  for (const look of looks) {
    const pair = key(look.set, look.typeId);
    pairs.set(pair, [...(pairs.get(pair) ?? []), look]);
  }
  const pairOf = (set: string, typeId: number) => pairs.get(key(set, typeId)) ?? [];
  const defaultOf = (set: string, typeId: number) => defaultLook(pairOf(set, typeId));
  const chainOf = upgradeChains(
    new Map(
      sources.buildings.flatMap((b) => (b.upgradeTarget === undefined ? [] : [[b.typeId, b.upgradeTarget]])),
    ),
  );
  const typeCosts = new Map(sources.buildings.map((b) => [b.typeId, b.construction]));

  return looks.map((look) => {
    const { footprint, hitpoints, construction } = own(look);
    const priced = construction !== undefined && !sameGoods(construction, typeCosts.get(look.typeId) ?? []);
    const others = (chainOf.get(look.typeId) ?? []).flatMap((member): BuildingFootprint[] => {
      const memberDefault = defaultOf(look.set, member);
      if (memberDefault === undefined || memberDefault === look) return [];
      const memberFootprint = own(memberDefault).footprint;
      return memberFootprint === undefined ? [] : [memberFootprint];
    });
    return {
      ...look,
      ...(footprint === undefined ? {} : { footprint: widenFootprint(footprint, others) }),
      ...(hitpoints === undefined ? {} : { hitpoints }),
      ...(priced ? { construction: [...construction] } : {}),
    };
  });
}

function tally(lines: readonly GoodQuantity[]): Map<number, number> {
  const amounts = new Map<number, number>();
  for (const { goodType, amount } of lines) amounts.set(goodType, (amounts.get(goodType) ?? 0) + amount);
  return amounts;
}

function sameGoods(a: readonly GoodQuantity[], b: readonly GoodQuantity[]): boolean {
  const [left, right] = [tally(a), tally(b)];
  return left.size === right.size && [...left].every(([good, amount]) => right.get(good) === amount);
}

/** Every look of a type stands on a footprint and has hit points, or no look of the type has either: a
 *  look never loses the ground or life another look of its type keeps. */
export function checkLookValues(
  looks: readonly BuildingLook[],
  slugOf: (typeId: number) => string,
  fail: (why: string) => never,
): void {
  const valued = (look: BuildingLook) => look.footprint !== undefined && look.hitpoints !== undefined;
  const bare = (look: BuildingLook) => look.footprint === undefined && look.hitpoints === undefined;
  for (const typeId of new Set(looks.map((look) => look.typeId))) {
    const ofType = looks.filter((look) => look.typeId === typeId);
    const odd = ofType.find((look) => !valued(look));
    if (odd === undefined || ofType.every(bare)) continue;
    const name = `${odd.set}/${slugOf(typeId)}${odd.variant === undefined ? '' : `#${odd.variant}`}`;
    fail(`look "${name}" lacks the footprint or hit points another look of its type has`);
  }
}

/** A look's family body holds the body of each look its variant line takes up its type's upgrade chain
 *  ({@link variantLook}), so an upgrade never grows onto ground the house left to others. The widening
 *  above ensures it for the default looks; a named line has to fit by its records. */
export function checkVariantLinesFit(
  looks: readonly BuildingLook[],
  buildings: LookValueSources['buildings'],
  slugOf: (typeId: number) => string,
  fail: (why: string) => never,
): void {
  const pairs = new Map<string, BuildingLook[]>();
  for (const look of looks) {
    const pair = key(look.set, look.typeId);
    pairs.set(pair, [...(pairs.get(pair) ?? []), look]);
  }
  const upgradeOf = new Map(buildings.map((b) => [b.typeId, b.upgradeTarget]));
  const nameOf = (look: BuildingLook) =>
    `${look.set}/${slugOf(look.typeId)}${look.variant === undefined ? '' : `#${look.variant}`}`;
  for (const look of looks) {
    const familyBody = new Set((look.footprint?.familyBody ?? []).map((c) => key(c.dx, c.dy)));
    const climbed = new Set([look.typeId]);
    let at = look;
    for (let tier = upgradeOf.get(look.typeId); tier !== undefined && !climbed.has(tier); ) {
      climbed.add(tier);
      const next = variantLook(pairs.get(key(look.set, tier)) ?? [], at.variant);
      if (next === undefined) break;
      if (
        look.footprint !== undefined &&
        next.footprint?.blocked.some((c) => !familyBody.has(key(c.dx, c.dy)))
      ) {
        fail(`look "${nameOf(look)}" upgrades into "${nameOf(next)}", whose body leaves its family body`);
      }
      at = next;
      tier = upgradeOf.get(tier);
    }
  }
}

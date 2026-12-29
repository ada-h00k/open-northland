import {
  BUILDING_KIND,
  type BuildingFootprint,
  type BuildingLook,
  type BuildingType,
  defaultLook,
  type GoodQuantity,
  nextTierLook,
  type WorkerSlot,
} from '@open-northland/data';
import { type HouseRecordLevels, upgradeChains, widenFootprint } from '@open-northland/formats/ini';

const KEY_SEPARATOR = '\u0000';

function key(...parts: readonly (string | number)[]): string {
  return parts.join(KEY_SEPARATOR);
}

/** The rows a look's footprint, hit points, cost and posts derive from. */
export interface LookValueSources {
  readonly buildings: readonly Pick<
    BuildingType,
    'typeId' | 'kind' | 'upgradeTarget' | 'construction' | 'workers'
  >[];
  /** Every named house record; the first entry of a `(tribe, EditName, typeId)` wins. */
  readonly houseRecords: readonly HouseRecordLevels[];
}

/**
 * Each look with the ground, life, cost and posts its type has as this look. The footprint is the record's own
 * at the look's first stage, its family body and reserved zone widened by a look of every other type of
 * the type's upgrade chain in the same set: above it the look its line rises to ({@link nextTierLook}),
 * below it the look its own house record draws there, else that type's default look. A map's original
 * house so reserves its own line's ground, not the ground of a larger look its nation builds instead.
 * The hit points and the cost of raising the type's own tier are the record's own at the first stage, so a
 * new house beside an old one changes neither of the old one's. The cost and the posts are stated only where
 * they differ from the type's.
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
      posts: record.posts.get(level),
    };
  };
  const pairs = new Map<string, BuildingLook[]>();
  for (const look of looks) {
    const pair = key(look.set, look.typeId);
    pairs.set(pair, [...(pairs.get(pair) ?? []), look]);
  }
  const pairOf = (set: string, typeId: number) => pairs.get(key(set, typeId)) ?? [];
  const chainOf = upgradeChains(
    new Map(
      sources.buildings.flatMap((b) => (b.upgradeTarget === undefined ? [] : [[b.typeId, b.upgradeTarget]])),
    ),
  );
  const typeCosts = new Map(sources.buildings.map((b) => [b.typeId, b.construction]));
  const types = new Map(sources.buildings.map((b) => [b.typeId, b]));

  const sameRecord = (a: BuildingLook, b: BuildingLook) =>
    a.record.tribeId === b.record.tribeId && a.record.editName === b.record.editName;
  /** The looks of the other types of `look`'s upgrade chain whose ground it reserves. */
  const chainLooks = (look: BuildingLook): BuildingLook[] => {
    const chain = chainOf.get(look.typeId) ?? [];
    const own = chain.indexOf(look.typeId);
    const below = chain.slice(0, own).flatMap((member) => {
      const pair = pairOf(look.set, member);
      const reached = pair.find((other) => sameRecord(other, look)) ?? defaultLook(pair);
      return reached === undefined ? [] : [reached];
    });
    const above: BuildingLook[] = [];
    let at = look;
    for (const member of chain.slice(own + 1)) {
      const next = nextTierLook(pairOf(look.set, member), at);
      if (next === undefined) break;
      above.push(next);
      at = next;
    }
    return [...below, ...above];
  };

  return looks.map((look) => {
    const { footprint, hitpoints, construction, posts } = own(look);
    const workers = posts === undefined ? undefined : recountedPosts(types.get(look.typeId), posts, look);
    const priced = construction !== undefined && !sameGoods(construction, typeCosts.get(look.typeId) ?? []);
    const others = chainLooks(look).flatMap((member): BuildingFootprint[] => {
      const memberFootprint = own(member).footprint;
      return memberFootprint === undefined ? [] : [memberFootprint];
    });
    return {
      ...look,
      ...(footprint === undefined ? {} : { footprint: widenFootprint(footprint, others) }),
      ...(hitpoints === undefined ? {} : { hitpoints }),
      ...(priced ? { construction: [...construction] } : {}),
      ...(workers === undefined ? {} : { workers }),
    };
  });
}

/** The type's `workers` with the head counts its record's own lines give; undefined where they change none.
 *  Only a tower may count its own: the sim caps the working hands of a workshop by its type's posts. */
function recountedPosts(
  type: Pick<BuildingType, 'kind' | 'workers'> | undefined,
  counts: ReadonlyMap<number, number>,
  { record, typeId }: BuildingLook,
): WorkerSlot[] | undefined {
  if (type?.kind !== BUILDING_KIND.tower)
    throw new Error(`house record "${record.editName}" counts its own posts, but type ${typeId} is no tower`);
  const { workers } = type;
  for (const jobType of counts.keys()) {
    if (!workers.some((post) => post.jobType === jobType))
      throw new Error(
        `house record "${record.editName}" counts posts of job ${jobType}, which type ${typeId} lacks`,
      );
  }
  const recounted = workers.map((post) => ({ ...post, count: counts.get(post.jobType) ?? post.count }));
  return recounted.every((post, i) => post.count === workers[i]?.count) ? undefined : recounted;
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

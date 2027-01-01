import { isCivilianJob } from '@open-northland/content/catalog/jobs';
import {
  SOLDIER_ARMOR_OF_MAIN_TYPE,
  SOLDIER_CLASS_OF_JOB,
  type SoldierArmor,
  type SoldierFamily,
} from '@open-northland/content/catalog/soldier-classes';
import type { ContentSet } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { entityById, systems, type WorldSnapshot } from '@open-northland/sim';
import { type GiveSwitchId, WEAPON_LINE_SWITCH_IDS } from '@open-northland/world/game/assistant-grant-ids';
import { type GiveSwitchGear, giveSwitchGearOf } from '@open-northland/world/game/assistant-shortages';
import { settlerName } from '@open-northland/world/game/character-names/index';
import { buildingTitle, jobDisplayName } from '@open-northland/world/game/names';
import {
  bagUnitsAt,
  buildingTypeOf,
  childAgeYearsOf,
  isAdult,
  isBoundByMarriage,
  isFemale,
  isMarrying,
  isWildlife,
  marriageOf,
  num,
  playedJobType,
  residenceHomeOf,
  type SnapshotEntity,
  settlerExperienceOf,
  settlersOwnedBy,
  workFlagOf,
  workplaceOf,
} from '@open-northland/world/game/snapshot/index';
import { vehicleLabel } from '@open-northland/world/game/technology';
import {
  bestTradeSkill,
  type ExperienceStarInputs,
  experienceStarRules,
} from '../../../view/projections/experience-stars.js';
import { experienceLabel } from '../../details-panel/model/settler.js';
import type { ProductSelection } from '../../details-panel/model/settler-work.js';
import {
  type ResidentExperience,
  type ResidentKind,
  type ResidentLack,
  type ResidentRow,
  UNGIVEN_ITEMS,
  type UngivenItemId,
} from './rows.js';

export interface ResidentsProjectionContext {
  readonly localPlayer: number;
  /** The running content: the job roles and the workplaces' worker slots. */
  readonly content: ContentSet;
  /** The map's own string by id, which names a settler the map named. */
  readonly mapText?: ((stringId: number) => string | undefined) | undefined;
  /** What a worker is set to make (`createProductSelectionCache`); absent lists no products. */
  readonly products?: ((snapshot: WorldSnapshot, ent: SnapshotEntity) => ProductSelection | null) | undefined;
  /** The weapons the seat's line of a give switch turns off; absent reads every line as its default. */
  readonly offWeapons?: ((id: GiveSwitchId) => readonly number[]) | undefined;
  /** The seat's experience limit for a parchment; absent reads the default. */
  readonly experienceLimit?: number | undefined;
}

const PERCENT = 100;

interface WornSlots {
  readonly boots: boolean;
  readonly tool: boolean;
  readonly weapon: boolean;
  /** The worn armour's good type. */
  readonly armor: number | undefined;
}

function wornSlots(ent: SnapshotEntity): WornSlots {
  const eq = ent.components.Equipment as
    | { boots?: unknown; tool?: unknown; weapon?: unknown; armor?: unknown }
    | undefined;
  const held = (slot: unknown): boolean => slot !== null && slot !== undefined;
  return {
    boots: held(eq?.boots),
    tool: held(eq?.tool),
    weapon: held(eq?.weapon),
    armor: num((eq?.armor as { goodType?: unknown } | null | undefined)?.goodType),
  };
}

/** The entries of `itemOfGood` (by good type) in the bag of `ent`, a bundle and what it holds alike. */
function bagItems<T>(ent: SnapshotEntity, itemOfGood: ReadonlyMap<number, T>): readonly T[] {
  const { misc } = (ent.components.Equipment ?? {}) as { misc?: unknown };
  if (!Array.isArray(misc)) return [];
  const held = new Set<T>();
  for (const slot of misc as readonly ({ goodType?: unknown } | null)[]) {
    for (const goodType of [num(slot?.goodType), ...bagUnitsAt(slot).map((unit) => unit.goodType)]) {
      const item = goodType === undefined ? undefined : itemOfGood.get(goodType);
      if (item !== undefined) held.add(item);
    }
  }
  return [...held];
}

export function residentKindOf(
  content: ContentSet,
  ent: SnapshotEntity,
  jobType: number | null,
): ResidentKind {
  if (!isAdult(ent)) return 'child';
  if (systems.isHeroJob(content, jobType)) return 'hero';
  if (systems.isSoldierJob(content, jobType)) return 'soldier';
  if (isFemale(ent)) return 'woman';
  if (isCivilianJob(jobType)) return 'civilian';
  return 'worker';
}

const postedTradesByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

/** The trades some workplace employs: a builder or a scout works in the open and needs no post. */
function tradesWithPosts(content: ContentSet): ReadonlySet<number> {
  let trades = postedTradesByContent.get(content);
  if (trades === undefined) {
    trades = new Set(content.buildings.flatMap((building) => building.workers.map((slot) => slot.jobType)));
    postedTradesByContent.set(content, trades);
  }
  return trades;
}

/**
 * What the resident goes without. The groups follow the original subjects window: no home and no
 * partner skip soldiers and heroes, no children counts the women, no weapon the soldiers. The worn
 * lacks ask only a man whose equipment may change (the sim's `mayChangeEquipment`), so a woman and a
 * hero lack no shoes, tool, weapon or parchment. Two are this project's own: no post is a worker whose
 * trade a workplace employs, standing at none and tied to no work flag, a trader aside, who plies his
 * routes without one; no parchment is a man a parchment would help, whichever groups the assistant hands it to.
 * Approximation: the sim tracks a couple's one growing child, so "no children" means none growing now,
 * not a family history.
 */
function lacksOf(
  ctx: ResidentsProjectionContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
  kind: ResidentKind,
  jobType: number | null,
  worn: WornSlots,
  gear: GiveSwitchGear,
): ResidentLack[] {
  if (kind === 'child') return [];
  const fighter = kind === 'soldier' || kind === 'hero';
  const lacks: ResidentLack[] = [];
  if (!fighter && residenceHomeOf(ent) === undefined) lacks.push('home');
  if (
    kind === 'worker' &&
    jobType !== null &&
    tradesWithPosts(ctx.content).has(jobType) &&
    !systems.isTraderJob(ctx.content, jobType) &&
    workplaceOf(ent) === undefined &&
    workFlagOf(ent) === undefined
  ) {
    lacks.push('post');
  }
  // The assistant hands no tool to a scout, so the list asks none of one.
  if (kind === 'worker' && !systems.isScoutJob(ctx.content, jobType) && !worn.tool) lacks.push('tool');
  const dressable = kind !== 'hero' && kind !== 'woman';
  if (dressable && !worn.boots) lacks.push('shoes');
  if (gear.lacks.includes('giveParchment')) lacks.push('parchment');
  if (!fighter && !isBoundByMarriage(snapshot, ent) && !isMarrying(ent)) lacks.push('partner');
  if (kind === 'woman' && !hasGrowingChild(snapshot, ent)) lacks.push('children');
  if (kind === 'soldier' && !worn.weapon) lacks.push('weapon');
  return lacks;
}

/** A soldier's weapon family, by its class: `weapons.ini` gives some tribes' wooden spearman a fist. */
function weaponFamilyOf(jobType: number | null): SoldierFamily | null {
  return (jobType === null ? undefined : SOLDIER_CLASS_OF_JOB.get(jobType)?.family) ?? null;
}

interface ArmorLookup {
  readonly byGood: ReadonlyMap<number, SoldierArmor>;
  readonly byClass: ReadonlyMap<number, SoldierArmor>;
}

const armorLookupByContent = new WeakMap<ContentSet, ArmorLookup>();

function armorLookup(content: ContentSet): ArmorLookup {
  let lookup = armorLookupByContent.get(content);
  if (lookup === undefined) {
    const byGood = new Map<number, SoldierArmor>();
    const byClass = new Map<number, SoldierArmor>();
    for (const row of content.armor) {
      const armor = row.mainType === undefined ? undefined : SOLDIER_ARMOR_OF_MAIN_TYPE.get(row.mainType);
      if (armor === undefined) continue;
      byClass.set(row.typeId, armor);
      if (row.goodType !== undefined) byGood.set(row.goodType, armor);
    }
    lookup = { byGood, byClass };
    armorLookupByContent.set(content, lookup);
  }
  return lookup;
}

/** What a soldier wears, read off the armour good's `armortypes.ini` row, or off the armour class a
 *  scene stamped without a good, as the group panel reads it. */
function armorOf(content: ContentSet, ent: SnapshotEntity, worn: WornSlots): SoldierArmor {
  const { byGood, byClass } = armorLookup(content);
  if (worn.armor !== undefined) return byGood.get(worn.armor) ?? 'none';
  const armorClass = num((ent.components.Armor as { armorClass?: unknown } | undefined)?.armorClass);
  return (armorClass === undefined ? undefined : byClass.get(armorClass)) ?? 'none';
}

/** The vehicle `ent` rides, inside or on its way to board. */
function riddenVehicleOf(snapshot: WorldSnapshot, ent: SnapshotEntity): SnapshotEntity | undefined {
  const vehicle = num((ent.components.Rider as { vehicle?: unknown } | undefined)?.vehicle);
  return vehicle === undefined ? undefined : entityById(snapshot, vehicle);
}

function vehicleName(content: ContentSet, vehicle: SnapshotEntity): string {
  const typeId = num((vehicle.components.Vehicle as { vehicleType?: unknown } | undefined)?.vehicleType);
  return (typeId === undefined ? undefined : vehicleLabel(content, typeId)) ?? messages().hud.vehicle;
}

/** The profession column's text: a soldier reads as its class ("Iron Spearman"), so the Profession
 *  filter can pick one class. */
function professionText(
  nameCtx: Parameters<typeof jobDisplayName>[0],
  kind: ResidentKind,
  jobType: number | null,
): string {
  const soldierClass =
    kind === 'soldier' && jobType !== null ? SOLDIER_CLASS_OF_JOB.get(jobType)?.soldierClass : undefined;
  if (soldierClass !== undefined) return messages().hud.groupPanel.soldierClass[soldierClass];
  return jobDisplayName(nameCtx, jobType ?? undefined);
}

/** The experience column: the fight counter of a soldier or a hero, the best track of a worker's trade. */
function experienceOf(
  content: ContentSet,
  ent: SnapshotEntity,
  kind: ResidentKind,
  jobType: number | null,
  rules: Pick<ExperienceStarInputs, 'tradeTracksOf' | 'maxPctOf'>,
): ResidentExperience | null {
  if (kind === 'soldier' || kind === 'hero') {
    const points = systems.personalFightPoints(settlerExperienceOf(ent.components));
    return {
      percent: Math.trunc((points * PERCENT) / systems.FIGHT_EXPERIENCE_FULL),
      skill: messages().hud.weaponXp.fight,
    };
  }
  if (kind !== 'worker' || jobType === null) return null;
  const best = bestTradeSkill(ent, jobType, rules);
  if (best === undefined) return null;
  const track = content.jobExperience.find((row) => row.typeId === best.track);
  return { percent: best.percent, skill: experienceLabel(content, best.track, track) };
}

/** The sim's own test of a couple's child: the id lingers on the marriage after the child grew up
 *  or died, so only a living minor counts. */
function hasGrowingChild(snapshot: WorldSnapshot, ent: SnapshotEntity): boolean {
  const child = marriageOf(ent)?.child ?? null;
  const living = child === null ? undefined : entityById(snapshot, child);
  return living !== undefined && !isAdult(living);
}

/**
 * The seat's people as the residents window lists them, in snapshot order: humans the local player
 * owns, so animals, vehicles and other seats' people stay out. One walk over the seat's settlers off the
 * owner index; pull it only while the window is open.
 */
export function residentRows(snapshot: WorldSnapshot, ctx: ResidentsProjectionContext): ResidentRow[] {
  const nameCtx = { jobs: ctx.content.jobs, mapText: ctx.mapText };
  const ungiven = new Map<number, UngivenItemId>();
  for (const id of UNGIVEN_ITEMS) {
    const good = ctx.content.goods.find((each) => each.id === id);
    if (good !== undefined) ungiven.set(good.typeId, id);
  }
  const { offWeapons } = ctx;
  const off = new Map(offWeapons && WEAPON_LINE_SWITCH_IDS.map((id) => [id, offWeapons(id)]));
  const rules = experienceStarRules(ctx.content);
  const rows: ResidentRow[] = [];
  for (const ent of settlersOwnedBy(snapshot, ctx.localPlayer)) {
    if (isWildlife(ent)) continue;
    const jobType = playedJobType(ctx.content, ent) ?? null;
    const kind = residentKindOf(ctx.content, ent, jobType);
    const workplace = workplaceOf(ent);
    const workplaceEnt = workplace === undefined ? undefined : entityById(snapshot, workplace);
    const vehicleEnt = riddenVehicleOf(snapshot, ent);
    const worn = wornSlots(ent);
    const gear = giveSwitchGearOf(
      snapshot,
      ctx.content,
      ent,
      jobType,
      (id) => off.get(id),
      ctx.experienceLimit,
    );
    const ageYears = childAgeYearsOf(snapshot, ent);
    rows.push({
      id: ent.id,
      name: settlerName(nameCtx, ent),
      kind,
      female: isFemale(ent),
      jobType,
      profession: professionText(nameCtx, kind, jobType),
      experience: experienceOf(ctx.content, ent, kind, jobType, rules),
      trade: jobDisplayName(nameCtx, jobType ?? undefined),
      weapon: kind === 'soldier' ? weaponFamilyOf(jobType) : null,
      armor: kind === 'soldier' ? armorOf(ctx.content, ent, worn) : null,
      ageYears: ageYears ?? null,
      // A ridden vehicle stands in for the workplace.
      workplace:
        workplaceEnt !== undefined
          ? buildingTitle(ctx.content, buildingTypeOf(workplaceEnt))
          : vehicleEnt !== undefined
            ? vehicleName(ctx.content, vehicleEnt)
            : '',
      posted: workplaceEnt !== undefined || vehicleEnt !== undefined,
      products: kind === 'worker' ? (ctx.products?.(snapshot, ent) ?? null) : null,
      lacks: lacksOf(ctx, snapshot, ent, kind, jobType, worn, gear),
      missing: gear.lacks,
      carries: [...gear.holds, ...bagItems(ent, ungiven)],
    });
  }
  return rows;
}

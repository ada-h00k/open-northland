import type {
  ContentSet,
  EquipClass,
  EquipFire,
  EquipMend,
  EquipRage,
  EquipThrown,
  WeaponType,
} from '@open-northland/data';
import {
  BURNING_ARROW_VS_BODY_PCT,
  Equipment,
  FULL_PACE_PCT,
  Health,
  ownerOf,
  Person,
  pacedTicks,
  SettlerProgress,
  unitDamagePct,
} from '../../../components/index.js';
import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { fireVs, ignitionChances } from '../../conflict/ablaze.js';
import { TOWER_SHOT_PACE_PCT } from '../../conflict/tower-post.js';
import { armedWith, attackClipTiming, targetMaterial } from '../../conflict/weapons.js';
import type { SystemContext } from '../../context.js';
import { liveEquipOf } from '../../equipment/carried-good.js';
import { mendedHitpoints } from '../../equipment/draughts.js';
import { HEALTH_TENTHS } from '../../equipment/effects.js';
import { HUMAN_HITPOINTS } from '../../lifecycle/unit-health.js';
import { ruledUnitPool, scaledByRulePct } from '../../match/strength-rules.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import {
  dealtDamageFactor,
  fightExperienceTakenFactor,
  fightUnitsWith,
  settlerFightUnits,
} from '../../progression/bonus.js';
import { FIGHT_EXPERIENCE_FACTOR_SCALE } from '../../progression/experience-counters.js';
import {
  ARMOR_MATERIAL,
  isRangedWeapon,
  isSoldierJob,
  METAL_ARMOR_MATERIALS,
  playedIdentity,
  soldierTraitsOf,
  WEAPON_MAIN_TYPE,
  weaponDamageVsMaterial,
} from '../../readviews/index.js';

// A fighter's combat value in points, derived from content (owner ruling: strength counts each visible
// unit by its weapon and its armour; armour none < leather < tunic < chain = plate). Attack: the weapon's
// damage a minute at its trade's attack clip and pace, averaged over the armour columns a soldier can wear;
// a bow's is raised so the best bow stands level with the best hand weapon, which stands in for its reach.
// Survival: his hitpoints over the damage a minute every soldier's weapon lands on him in his
// armour, after his shield and his nation's traits. Points are attack times survival, the duel value a square
// law weighs. Approximation: blind to the hit direction, so a shield guards from every side. His fight
// experience scales his dealt and taken shares as it scales his blows, and so do the match's damage rule
// and, through his hitpoints, its hitpoint rule. Each battle good he carries counts at its expected share of
// a fight, whatever is left of it.

/** The armour columns a weapon's attack is averaged over, equally: bare and the four base armours. */
const REFERENCE_ARMOUR_MATERIALS: readonly number[] = [
  ARMOR_MATERIAL.NONE,
  ARMOR_MATERIAL.WOOL,
  ARMOR_MATERIAL.LEATHER,
  ARMOR_MATERIAL.CHAIN,
  ARMOR_MATERIAL.PLATE,
];

/** Chain and plate are a counter pair in the content (spears hit plate as hard as swords hit chain), and
 *  the owner ranks them equal: a man in either is weighed against both columns averaged, as if the
 *  reference mix held every weapon and its mirror with the two columns swapped. */
const HEAVY_ARMOUR_PAIR: ReadonlySet<number> = METAL_ARMOR_MATERIALS;

/** Weapon classes left out of the reference mix a man's survival is weighed against: fists and siege. */
const NON_SOLDIER_CLASSES: ReadonlySet<number> = new Set([
  WEAPON_MAIN_TYPE.NONE,
  WEAPON_MAIN_TYPE.UNARMED,
  WEAPON_MAIN_TYPE.CATAPULT,
]);

/** Scales attack times survival into points (authored): a viking with a long sword at full
 *  hitpoints scores about 45 bare and 140 in chain, his short sword a little less. */
const POINTS_DIVISOR = 95;

const PERCENT = 100;
const SECONDS_PER_MINUTE = TICKS_PER_MINUTE / TICKS_PER_SECOND;

/** How long a man stands in one fight, against which a good slower than it counts by the share it gets to
 *  do. Approximation. */
const FIGHT_SECONDS = 30;

/** Percent of a lingering wound's damage, a poison's or a fire's, that lands before its victim is dead:
 *  measured for the poison in even fights, from half under long swords to four fifths under long bows.
 *  Approximation. */
const LINGERING_LANDED_PCT = 65;

/** How long a man lives on in a fight after the wound that starts his healing, against which a slower healing
 *  counts by the share it gets to give: one use of each kind, whatever is left of the good. Approximation: a
 *  potion that waited ten seconds between two sips gave a fighter 1.3 of them in an even battle. */
const WOUNDED_SECONDS = 8;

/** What a fighter carries beyond his weapon and armour, each read off the unit where the sim exposes it. */
export interface FighterBuffs {
  /** Percent of its damage a blow deals: the amulets and battle goods at their expected share. */
  readonly dealtPct: number;
  /** Percent of any blow's damage he takes: the defence amulet, his nation's trait and a rage draught. */
  readonly takenPct: number;
  /** Percent of the arrows at him that reach him: his nation's trait and an agility draught. */
  readonly arrowsTakenPct: number;
  /** His hitpoints now, a temple's blessing above the max included, plus what his healing goods give back. */
  readonly hitpoints: number;
}

/** A fresh man at the human pool with nothing carried. */
const UNBUFFED: FighterBuffs = {
  dealtPct: PERCENT,
  takenPct: PERCENT,
  arrowsTakenPct: PERCENT,
  hitpoints: HUMAN_HITPOINTS,
};

/** A fresh man of `owner` with nothing carried, at his side's damage and hitpoint match rules. */
export function unbuffedOf(world: World, owner: number | undefined): FighterBuffs {
  return {
    dealtPct: scaledByRulePct(PERCENT, unitDamagePct(world, owner)),
    takenPct: PERCENT,
    arrowsTakenPct: PERCENT,
    hitpoints: ruledUnitPool(world, owner, HUMAN_HITPOINTS),
  };
}

/** The damage a minute a man takes, split by what an arrow block can stop. */
interface DamageTaken {
  readonly byHand: number;
  readonly byArrows: number;
}

interface PointsTable {
  readonly reference: readonly WeaponType[];
  /** The best soldier's weapon by {@link bodyRate}, of the hand weapons and of the bows. */
  readonly handTop: number;
  readonly bowTop: number;
  readonly attack: Map<WeaponType, number>;
  /** By armour material. */
  readonly taken: Map<number, DamageTaken>;
}

/** The tribe of a weapon record that names none, which binds no attack clip. */
const NO_TRIBE = -1;

const tables = new WeakMap<ContentSet, PointsTable>();

function isBow(weapon: WeaponType): boolean {
  return weapon.mainType === WEAPON_MAIN_TYPE.BOW;
}

/** Whether a drilled soldier fights with `weapon`; a hero's own weapon is no measure of the rest. */
function isSoldierWeapon(content: ContentSet, weapon: WeaponType): boolean {
  if (weapon.goodType === undefined || !isSoldierJob(content, weapon.jobType ?? null)) return false;
  return weapon.mainType !== undefined && !NON_SOLDIER_CLASSES.has(weapon.mainType);
}

/** The damage a minute `weapon` lands on armour `material`, at the attack clip its tribe binds to its trade
 *  and its own pace. */
function damageRate(content: ContentSet, weapon: WeaponType, material: number): number {
  const blow = weaponDamageVsMaterial(weapon, material);
  const clip = attackClipTiming(
    content,
    playedIdentity(weapon.tribeType ?? NO_TRIBE, weapon.jobType ?? null),
  );
  const swingTicks = Math.max(1, pacedTicks(clip.length, weapon.attackPacePct ?? FULL_PACE_PCT));
  return Math.floor((blow * Math.max(1, clip.blows) * TICKS_PER_MINUTE) / swingTicks);
}

/** The damage a minute `weapon` lands on a house. */
export function razeRate(content: ContentSet, weapon: WeaponType): number {
  return damageRate(content, weapon, ARMOR_MATERIAL.HOUSE);
}

/** One shot of `weapon` averaged over {@link REFERENCE_ARMOUR_MATERIALS}. */
export function meanBodyDamage(weapon: WeaponType): number {
  let sum = 0;
  for (const material of REFERENCE_ARMOUR_MATERIALS) sum += weaponDamageVsMaterial(weapon, material);
  return Math.floor(sum / REFERENCE_ARMOUR_MATERIALS.length);
}

/** The damage a minute a man posted in a tower lands, taken with the best bow at the post's pace. */
export function postedBowRate(content: ContentSet): number {
  return Math.floor((tableOf(content).bowTop * TOWER_SHOT_PACE_PCT) / PERCENT);
}

/** The damage a minute `weapon` lands on a man, its {@link damageRate} averaged over
 *  {@link REFERENCE_ARMOUR_MATERIALS}. */
export function bodyRate(content: ContentSet, weapon: WeaponType): number {
  let sum = 0;
  for (const material of REFERENCE_ARMOUR_MATERIALS) sum += damageRate(content, weapon, material);
  return Math.floor(sum / REFERENCE_ARMOUR_MATERIALS.length);
}

function tableOf(content: ContentSet): PointsTable {
  let table = tables.get(content);
  if (table === undefined) {
    const soldiers = content.weapons.filter((weapon) => isSoldierWeapon(content, weapon));
    let handTop = 0;
    let bowTop = 0;
    for (const weapon of soldiers) {
      const rate = bodyRate(content, weapon);
      if (isBow(weapon)) bowTop = Math.max(bowTop, rate);
      else handTop = Math.max(handTop, rate);
    }
    table = {
      reference: soldiers.length > 0 ? soldiers : content.weapons,
      handTop,
      bowTop,
      attack: new Map(),
      taken: new Map(),
    };
    tables.set(content, table);
  }
  return table;
}

/** `weapon`'s attack: its {@link bodyRate}, a bow's raised for its reach by as much as brings the best bow
 *  level with the best hand weapon. Memoized per content. */
function weaponAttackScore(content: ContentSet, weapon: WeaponType): number {
  const table = tableOf(content);
  const held = table.attack.get(weapon);
  if (held !== undefined) return held;
  const rate = bodyRate(content, weapon);
  const raised = isBow(weapon) && table.bowTop > 0 && table.handTop > 0;
  const score = raised ? Math.floor((rate * table.handTop) / table.bowTop) : rate;
  table.attack.set(weapon, score);
  return score;
}

/** The damage a minute a man of armour `material` takes, averaged over every soldier's weapon in the
 *  content. Memoized per content. */
function armourTakenScore(content: ContentSet, material: number): DamageTaken {
  const table = tableOf(content);
  const held = table.taken.get(material);
  if (held !== undefined) return held;
  const heavy = HEAVY_ARMOUR_PAIR.has(material);
  let byHand = 0;
  let byArrows = 0;
  for (const weapon of table.reference) {
    const rate = heavy
      ? Math.floor(
          (damageRate(content, weapon, ARMOR_MATERIAL.CHAIN) +
            damageRate(content, weapon, ARMOR_MATERIAL.PLATE)) /
            HEAVY_ARMOUR_PAIR.size,
        )
      : damageRate(content, weapon, material);
    if (isBow(weapon)) byArrows += rate;
    else byHand += rate;
  }
  const count = Math.max(1, table.reference.length);
  const taken = { byHand: Math.floor(byHand / count), byArrows: Math.floor(byArrows / count) };
  table.taken.set(material, taken);
  return taken;
}

/** One fighter's points, at least 1 for any live man so a body of fist fighters still weighs. His `weapon`
 *  brings its shield. */
export function fighterPoints(
  content: ContentSet,
  weapon: WeaponType | null,
  material: number,
  buffs: FighterBuffs = UNBUFFED,
): number {
  const attack = weapon === null ? 0 : weaponAttackScore(content, weapon);
  const { byHand, byArrows } = armourTakenScore(content, material);
  const arrowsPct = pctOf(buffs.arrowsTakenPct, PERCENT - (weapon?.arrowBlock?.chancePct ?? 0));
  const guardedPct = Math.max(1, pctOf(buffs.takenPct, weapon?.damageTakenPct ?? PERCENT));
  const taken = Math.max(1, byHand + pctOf(byArrows, arrowsPct)) * guardedPct;
  return Math.max(1, Math.floor((attack * buffs.dealtPct * buffs.hitpoints) / (taken * POINTS_DIVISOR)));
}

/** `pct` percent of `value`, truncating. */
function pctOf(value: number, pct: number): number {
  return Math.floor((value * pct) / PERCENT);
}

/** The first of each fight effect in a man's bag, of the amulets and the battle goods with a use left. */
interface BattleGoods {
  damageDealtPct?: EquipClass['damageDealtPct'];
  criticalHit?: EquipClass['criticalHit'];
  damageTakenPct?: EquipClass['damageTakenPct'];
  shock?: EquipClass['shockOnHit'];
  poison?: EquipClass['poisonOnHit'];
  fire?: EquipClass['fireOnHit'];
  burningShots?: boolean | undefined;
  rage?: EquipClass['rage'];
  agility?: EquipClass['agility'];
  thrown?: EquipClass['thrown'];
  potion?: EquipMend;
  balm?: EquipMend;
}

const NO_BATTLE_GOODS: BattleGoods = {};

function battleGoodsOf(world: World, content: ContentSet, e: Entity): Readonly<BattleGoods> {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return NO_BATTLE_GOODS;
  let goods: BattleGoods | undefined;
  for (let i = 0; i < misc.length; i++) {
    const equip = liveEquipOf(content, misc[i]);
    if (equip === undefined) continue;
    goods ??= {};
    goods.damageDealtPct ??= equip.damageDealtPct;
    goods.criticalHit ??= equip.criticalHit;
    goods.damageTakenPct ??= equip.damageTakenPct;
    goods.shock ??= equip.shockOnHit;
    goods.poison ??= equip.poisonOnHit;
    goods.fire ??= equip.fireOnHit;
    goods.burningShots ??= equip.burningShots;
    goods.rage ??= equip.rage;
    goods.agility ??= equip.agility;
    goods.thrown ??= equip.thrown;
    if (equip.mend !== undefined) goods[equip.mend.kind] ??= equip.mend;
  }
  return goods ?? NO_BATTLE_GOODS;
}

/** A rage's value in percent over one draught, its spent spell after it included: `raging` for its seconds
 *  and `spent` for the rest. */
function overRage(rage: EquipRage, raging: number, spent: number): number {
  return Math.floor((raging * rage.seconds + spent * rage.spentSeconds) / (rage.seconds + rage.spentSeconds));
}

/** Percent `fire` adds to what a blow of `weapon` takes, averaged over {@link REFERENCE_ARMOUR_MATERIALS}.
 *  Approximation: each blow that lights a man counts his whole burning, though one alight burns no hotter,
 *  and the strength amulet raises the fire with the blow, though it does not. */
function fireGainPct(fire: EquipFire, weapon: WeaponType): number {
  let plain = 0;
  let fiery = 0;
  for (const material of REFERENCE_ARMOUR_MATERIALS) {
    const blow = weaponDamageVsMaterial(weapon, material);
    const { hit, small, big } = fireVs(fire, material);
    const chances = ignitionChances(fire, blow + hit, HUMAN_HITPOINTS);
    plain += blow;
    fiery += hit + pctOf(pctOf(small, chances.small) + pctOf(big, chances.big), LINGERING_LANDED_PCT);
  }
  return plain <= 0 ? 0 : Math.floor((PERCENT * fiery) / plain);
}

/** Percent the opening throw of `thrown` adds to what `weapon` deals in a fight: its damage, and the blows
 *  its stun leaves the thrower free to land. One throw a fight, since it opens one and replaces no blow. */
function thrownGainPct(content: ContentSet, weapon: WeaponType, thrown: EquipThrown): number {
  let sum = 0;
  for (const material of REFERENCE_ARMOUR_MATERIALS) sum += weaponDamageVsMaterial(thrown, material);
  const damage = Math.floor(sum / REFERENCE_ARMOUR_MATERIALS.length);
  const rate = Math.max(1, weaponAttackScore(content, weapon));
  const gained = damage * SECONDS_PER_MINUTE + (thrown.stunSeconds ?? 0) * rate;
  return Math.floor((PERCENT * gained) / (rate * FIGHT_SECONDS));
}

/** Percent the electricity of `shock` adds to a blow of `weapon` at a grown person, its bolt at the bolt's
 *  chance, averaged over {@link REFERENCE_ARMOUR_MATERIALS}. Blind to the blows a bolt breaks. */
function shockRaisePct(shock: EquipClass['shockOnHit'], weapon: WeaponType | null): number {
  if (shock === undefined || weapon === null) return 0;
  const { damagePct, metalFactor, bolt } = shock;
  let sum = 0;
  for (const material of REFERENCE_ARMOUR_MATERIALS) {
    const factor = METAL_ARMOR_MATERIALS.has(material) ? metalFactor : 1;
    const blow = pctOf(weaponDamageVsMaterial(weapon, material), PERCENT + damagePct * factor);
    const chancePct = Math.min(
      PERCENT,
      Math.floor((bolt.chancePctPerTenth * HEALTH_TENTHS * blow) / HUMAN_HITPOINTS),
    );
    sum += factor * (damagePct + pctOf(bolt.damagePct, chancePct));
  }
  return Math.floor(sum / REFERENCE_ARMOUR_MATERIALS.length);
}

/** What `e` of armour `material` brings into a fight beyond his `weapon`: his amulets and battle goods, his
 *  fight experience, his nation's traits, his hitpoints now and his healing goods. Experience raises the
 *  blows of a melee `weapon` only, as it does in a swing. */
function fighterBuffsOf(
  world: World,
  content: ContentSet,
  e: Entity,
  weapon: WeaponType | null,
  material: number,
): FighterBuffs {
  const goods = battleGoodsOf(world, content, e);
  const experience = world.tryGet(e, SettlerProgress)?.experience;
  const dealtUnits =
    experience === undefined || weapon === null || isRangedWeapon(weapon)
      ? 0
      : fightUnitsWith(experience, weapon.mainType);
  // Our rule, as a blow lands: the experience and the amulet raises add.
  const amuletPct = (goods.damageDealtPct ?? PERCENT) + shockRaisePct(goods.shock, weapon);
  let dealtPct = Math.trunc(
    (PERCENT * dealtDamageFactor(dealtUnits, amuletPct)) / FIGHT_EXPERIENCE_FACTOR_SCALE,
  );
  const critical = goods.criticalHit;
  if (critical !== undefined) {
    dealtPct = Math.floor(
      (dealtPct * (PERCENT * PERCENT + critical.chancePct * (critical.damagePct - PERCENT))) /
        (PERCENT * PERCENT),
    );
  }
  const armedAtRange = weapon !== null && isRangedWeapon(weapon);
  const melee = weapon !== null && !armedAtRange;
  const rage = melee ? goods.rage : undefined;
  if (goods.poison !== undefined) {
    dealtPct = pctOf(dealtPct, PERCENT + pctOf(goods.poison.damagePct, LINGERING_LANDED_PCT));
  }
  if (goods.fire !== undefined && weapon !== null) {
    dealtPct = pctOf(dealtPct, PERCENT + fireGainPct(goods.fire, weapon));
  }
  if (goods.burningShots === true && !melee) dealtPct = pctOf(dealtPct, BURNING_ARROW_VS_BODY_PCT);
  if (rage !== undefined) {
    dealtPct = pctOf(dealtPct, overRage(rage, rage.attackPacePct, rage.spentAttackPacePct));
  }
  if (melee && goods.thrown !== undefined) {
    dealtPct = pctOf(dealtPct, PERCENT + thrownGainPct(content, weapon, goods.thrown));
  }
  // The damage rule of his side scales every blow he lands.
  dealtPct = scaledByRulePct(dealtPct, unitDamagePct(world, ownerOf(world, e)));
  const health = world.tryGet(e, Health);
  const hitpoints =
    health === undefined
      ? HUMAN_HITPOINTS
      : health.hitpoints + mendedInFight(health.max, goods.potion) + mendedInFight(health.max, goods.balm);
  let takenPct = Math.floor(
    ((goods.damageTakenPct ?? PERCENT) * fightExperienceTakenFactor(settlerFightUnits(world, e))) /
      FIGHT_EXPERIENCE_FACTOR_SCALE,
  );
  if (rage !== undefined) takenPct = pctOf(takenPct, overRage(rage, rage.damageTakenPct, PERCENT));
  const traits = soldierTraitsOf(world, content, e);
  takenPct = pctOf(takenPct, traits?.damageTakenPct[String(material)] ?? PERCENT);
  let arrowsTakenPct = PERCENT - (traits?.arrowBlock?.chancePct ?? 0);
  const agility = armedAtRange ? undefined : goods.agility;
  if (agility !== undefined) {
    arrowsTakenPct = pctOf(arrowsTakenPct, PERCENT - inFight(agility.dodgeChancePct, agility.seconds));
  }
  return { dealtPct, takenPct, arrowsTakenPct, hitpoints };
}

/** The hitpoints a healing good gives a man of `max` back while one fight lasts. */
function mendedInFight(max: number, mend: EquipMend | undefined): number {
  if (mend === undefined) return 0;
  return Math.floor((mendedHitpoints(mend, max) * Math.min(WOUNDED_SECONDS, mend.seconds)) / mend.seconds);
}

/** `pct` averaged over a fight whose first `seconds` it holds. */
function inFight(pct: number, seconds: number): number {
  return Math.floor((pct * Math.min(FIGHT_SECONDS, seconds)) / FIGHT_SECONDS);
}

/** A live fighter's points as anyone who sees him can read them: weapon, armour, goods, hitpoints. */
export function unitPoints(world: World, ctx: SystemContext, e: Entity): number {
  const weapon = armedWith(world, ctx, e)?.weapon ?? null;
  const material = targetMaterial(world, ctx, e);
  return fighterPoints(
    ctx.content,
    weapon,
    material,
    fighterBuffsOf(world, ctx.content, e, weapon, material),
  );
}

/** Whether a sighted `e` counts in an army: a person with hitpoints left. */
export function isLiveFighter(world: World, e: Entity): boolean {
  return world.has(e, Person) && hasHitpoints(world, e);
}

/** A fighter at zero hitpoints is a body awaiting removal, not a man. */
function hasHitpoints(world: World, e: Entity): boolean {
  return (world.tryGet(e, Health)?.hitpoints ?? 0) > 0;
}

/** A body of fighters: its head count and its points. */
export interface ArmyPoints {
  readonly men: number;
  readonly points: number;
}

/** Which fighters {@link armyPointsOf} counts, and how. */
export interface ArmyCount {
  /** Only the men this admits; absent, every one. */
  readonly counts?: (e: Entity) => boolean;
  /** The men holding a post, each weighed `weight` times; absent, like the rest. */
  readonly posted?: { readonly weight: number; readonly holds: (e: Entity) => boolean };
}

/**
 * `player`'s live fighters and their points, tower garrisons and men aboard a vehicle (who have no
 * `Position`) included. The live read, blind to the fog. Costs `player`'s fighters.
 */
export function armyPointsOf(
  world: World,
  ctx: SystemContext,
  player: number,
  { counts, posted }: ArmyCount = {},
): ArmyPoints {
  let men = 0;
  let points = 0;
  const ownedFighters = ownedFightersOf(world, ctx.content, player);
  for (let i = 0; i < ownedFighters.length; i++) {
    const e = ownedFighters[i] as Entity;
    if (!hasHitpoints(world, e) || counts?.(e) === false) continue;
    men++;
    const value = unitPoints(world, ctx, e);
    points += posted?.holds(e) === true ? value * posted.weight : value;
  }
  return { men, points };
}

/** The points of every live fighter of `player`'s, fit or not, each counted once. Costs `player`'s
 *  fighters. */
export function everyFighterPoints(world: World, ctx: SystemContext, player: number): number {
  return armyPointsOf(world, ctx, player).points;
}

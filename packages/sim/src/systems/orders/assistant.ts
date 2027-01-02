import {
  ASSISTANT_ARMING_INTENTS,
  ASSISTANT_COUNTER_MAX,
  ASSISTANT_COUNTER_MIN,
  ASSISTANT_EXPERIENCE_LIMIT_MAX,
  ASSISTANT_EXPERIENCE_LIMIT_MIN,
  ASSISTANT_GRANT_GROUPS,
  ASSISTANT_SETTING_COMPONENTS,
  ASSISTANT_WITHHELD_GRANTS,
  AssistantArmorOrders,
  type AssistantCounterKind,
  AssistantCounters,
  AssistantDraughtOrders,
  AssistantExperienceLimit,
  AssistantFoundsFamilies,
  AssistantGrants,
  AssistantMovesFlags,
  AssistantPairGrants,
  AssistantPostsGraduates,
  AssistantPractisesTrades,
  type AssistantSwitch,
  AssistantUpgradesTools,
  AssistantWeaponOrders,
  AssistantWeaponVetoes,
  assistantArmorOrdersEntity,
  assistantCountersAtDefault,
  assistantCountersEntity,
  assistantDraughtOrdersEntity,
  assistantExperienceLimitEntity,
  assistantWeaponOrdersEntity,
  DEFAULT_ASSISTANT_EXPERIENCE_LIMIT,
  defaultAssistantCounters,
  INFINITE_COUNTER_KINDS,
  PAIR_GRANT_UNITS,
  type PlayerGoodList,
  playerCarrier,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { unitsPerPlace } from '../equipment/index.js';
import { nationLine } from '../equipment/nation-line.js';
import { defaultWeaponLine } from '../equipment/weapon-line.js';
import { armorGoodsByProtection, weaponGoodsByStrength } from '../readviews/index.js';
import { INTENT_WEAPON_CLASS } from '../settlers/atomics/effects/goods/weapon-class.js';

/**
 * Toggle one good in `player`'s assistant grant list - see the command doc. The carrier lifecycle is
 * {@link setListed}'s.
 */
export function setAssistantGrant(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantGrant' }>,
): void {
  const good = contentIndex(ctx.content).goods.get(command.goodType);
  if (good?.equip === undefined) return; // only a wearable good is grantable
  const { player, goodType, enabled, units } = command;
  setListed(world, AssistantGrants, player, goodType, enabled);
  if (units === undefined) return;
  const pair = units >= PAIR_GRANT_UNITS && unitsPerPlace(ctx.content, goodType) >= PAIR_GRANT_UNITS;
  setListed(world, AssistantPairGrants, player, goodType, pair);
}

/** Revoke `goods` from `player`'s grant list, the strategic AI's teardown seam for the goods it published. */
export function revokeAssistantGrants(world: World, player: number, goods: readonly number[]): void {
  for (const good of goods) {
    setListed(world, AssistantGrants, player, good, false);
    setListed(world, AssistantPairGrants, player, good, false);
  }
}

/** Hand one carried good to the named groups of `player`'s men alone - see the command doc. The carrier
 *  lifecycle is {@link setListed}'s. */
export function setAssistantGrantAudience(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantGrantAudience' }>,
): void {
  const good = contentIndex(ctx.content).goods.get(command.goodType);
  if (good?.equip?.category !== 'misc') return; // boots and tools go to everyone the pass dresses
  const { player, goodType, groups } = command;
  for (const group of ASSISTANT_GRANT_GROUPS) {
    setListed(world, ASSISTANT_WITHHELD_GRANTS[group], player, goodType, !groups.includes(group));
  }
}

/** Hand `goods` to every group of `player`'s men again, the strategic AI's teardown seam. */
export function liftAssistantGrantLimits(world: World, player: number, goods: readonly number[]): void {
  for (const group of ASSISTANT_GRANT_GROUPS) {
    for (const good of goods) setListed(world, ASSISTANT_WITHHELD_GRANTS[group], player, good, false);
  }
}

/** Set the experience percent `player`'s hand-out of experience raises stops at - see the command doc. */
export function setAssistantExperienceLimit(
  world: World,
  command: Extract<Command, { kind: 'setAssistantExperienceLimit' }>,
): void {
  // A typed producer skips the payload parser, and a non-finite value would escape the clamp.
  if (!Number.isFinite(command.percent)) return;
  const { player } = command;
  const percent = Math.min(
    ASSISTANT_EXPERIENCE_LIMIT_MAX,
    Math.max(ASSISTANT_EXPERIENCE_LIMIT_MIN, Math.trunc(command.percent)),
  );
  const carrier = assistantExperienceLimitEntity(world, player);
  if (percent === DEFAULT_ASSISTANT_EXPERIENCE_LIMIT) {
    if (carrier !== null) world.destroy(carrier);
  } else if (carrier === null) world.add(world.create(), AssistantExperienceLimit, { player, percent });
  else if (world.get(carrier, AssistantExperienceLimit).percent !== percent) {
    world.mut(carrier, AssistantExperienceLimit).percent = percent;
  }
}

/** Switch `player`'s graduate posting on or off - see the command doc. */
export function setAssistantPostGraduates(
  world: World,
  command: Extract<Command, { kind: 'setAssistantPostGraduates' }>,
): void {
  setAssistantSwitch(world, AssistantPostsGraduates, command.player, command.enabled);
}

/** Switch whether `player`'s gatherers move their own flags - see the command doc. */
export function setAssistantMoveFlags(
  world: World,
  command: Extract<Command, { kind: 'setAssistantMoveFlags' }>,
): void {
  setAssistantSwitch(world, AssistantMovesFlags, command.player, command.enabled);
}

/** Switch whether `player`'s workers swap their tools for better ones - see the command doc. */
export function setAssistantUpgradeTools(
  world: World,
  command: Extract<Command, { kind: 'setAssistantUpgradeTools' }>,
): void {
  setAssistantSwitch(world, AssistantUpgradesTools, command.player, command.enabled);
}

/** Switch whether `player`'s assistant houses and weds its women - see the command doc. */
export function setAssistantFoundFamilies(
  world: World,
  command: Extract<Command, { kind: 'setAssistantFoundFamilies' }>,
): void {
  setAssistantSwitch(world, AssistantFoundsFamilies, command.player, command.enabled);
}

/** Switch whether `player`'s assistant sends workers to practise - see the command doc. */
export function setAssistantPractice(
  world: World,
  command: Extract<Command, { kind: 'setAssistantPractice' }>,
): void {
  setAssistantSwitch(world, AssistantPractisesTrades, command.player, command.enabled);
}

/** Put every assistant setting of `player` back to its default, as a machine takes his seat: it sets its own and
 *  would never lift one he left, such as a veto on a weapon. Births and drills under way go on; a recruit still
 *  waiting for his weapon is let go and booked again once the seat asks for him. */
export function resetAssistantSettings(world: World, player: number): void {
  for (const setting of ASSISTANT_SETTING_COMPONENTS) {
    const carrier = playerCarrier(world, setting, player);
    if (carrier !== null) world.destroy(carrier);
  }
}

/** Turn `player`'s `toggle` on or off: the carrier exists while it is on. */
export function setAssistantSwitch(
  world: World,
  toggle: AssistantSwitch,
  player: number,
  enabled: boolean,
): void {
  const carrier = playerCarrier(world, toggle, player);
  if (enabled && carrier === null) world.add(world.create(), toggle, { player });
  else if (!enabled && carrier !== null) world.destroy(carrier);
}

/** Veto or allow one weapon good in `player`'s recruit arming - see the command doc. */
export function setAssistantWeaponVeto(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantWeaponVeto' }>,
): void {
  if (!ctx.content.weapons.some((w) => w.goodType === command.goodType)) return; // arms no class
  setListed(world, AssistantWeaponVetoes, command.player, command.goodType, command.vetoed);
}

/** Set one weapon class's armor choice for `player` - see the command doc. A choice equal to the
 *  default drops the class's entry, and the carrier goes with the last entry. */
export function setAssistantArmorOrder(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantArmorOrder' }>,
): void {
  const goods = armorGoodsByProtection(ctx.content);
  const { player, intent, order, off } = command;
  if (!isPermutationOf(order, goods) || !off.every((good) => order.includes(good))) return;
  const offOnce = [...new Set(off)].sort((a, b) => a - b);
  const atDefault = offOnce.length === 0 && order.every((good, i) => good === goods[i]);
  const carrier = assistantArmorOrdersEntity(world, player);
  if (atDefault) {
    if (carrier === null || world.get(carrier, AssistantArmorOrders)[intent] === undefined) return;
    const block = world.mut(carrier, AssistantArmorOrders);
    block[intent] = undefined;
    if (ASSISTANT_ARMING_INTENTS.every((kind) => block[kind] === undefined)) world.destroy(carrier);
    return;
  }
  const choice = { order: [...order], off: offOnce };
  if (carrier === null) world.add(world.create(), AssistantArmorOrders, { player, [intent]: choice });
  else world.mut(carrier, AssistantArmorOrders)[intent] = choice;
}

/** Set one weapon class's weapon order for `player` - see the command doc. The default order drops the
 *  class's entry, and the carrier goes with the last entry. */
export function setAssistantWeaponOrder(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantWeaponOrder' }>,
): void {
  const { player, intent, order } = command;
  const byStrength = weaponGoodsByStrength(ctx.content, INTENT_WEAPON_CLASS[intent]);
  const goods = nationLine(world, ctx.content, player, byStrength);
  if (!isPermutationOf(order, goods)) return;
  const carrier = assistantWeaponOrdersEntity(world, player);
  if (order.every((good, i) => good === goods[i])) {
    if (carrier === null || world.get(carrier, AssistantWeaponOrders)[intent] === undefined) return;
    const block = world.mut(carrier, AssistantWeaponOrders);
    block[intent] = undefined;
    if (ASSISTANT_ARMING_INTENTS.every((kind) => block[kind] === undefined)) world.destroy(carrier);
    return;
  }
  if (carrier === null) world.add(world.create(), AssistantWeaponOrders, { player, [intent]: [...order] });
  else world.mut(carrier, AssistantWeaponOrders)[intent] = [...order];
}

/** Put every weapon class of `player` back on the default weapon order: the withdrawal a detached AI seat
 *  makes of the orders its garrison published. */
export function clearAssistantWeaponOrders(world: World, player: number): void {
  const carrier = assistantWeaponOrdersEntity(world, player);
  if (carrier !== null) world.destroy(carrier);
}

/** Set the weapon line of one good that has one for `player` - see the command doc. The default line drops
 *  the good's entry, and the carrier goes with the last entry. */
export function setAssistantDraughtOrder(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantDraughtOrder' }>,
): void {
  const { player, goodType, order, off } = command;
  const byDefault = defaultWeaponLine(ctx.content, goodType);
  const goods = nationLine(world, ctx.content, player, byDefault.order);
  if (goods.length === 0) return; // a good without a line
  if (!isPermutationOf(order, goods) || !off.every((good) => order.includes(good))) return;
  const offOnce = [...new Set(off)].sort((a, b) => a - b);
  const atDefault =
    offOnce.length === byDefault.off.length &&
    offOnce.every((good, i) => good === byDefault.off[i]) &&
    order.every((good, i) => good === goods[i]);
  const carrier = assistantDraughtOrdersEntity(world, player);
  const others =
    carrier === null
      ? []
      : world.get(carrier, AssistantDraughtOrders).lines.filter((line) => line.goodType !== goodType);
  const lines = atDefault
    ? others
    : [...others, { goodType, order: [...order], off: offOnce }].sort((a, b) => a.goodType - b.goodType);
  if (carrier === null) {
    if (lines.length > 0) world.add(world.create(), AssistantDraughtOrders, { player, lines });
  } else if (lines.length === 0) world.destroy(carrier);
  else world.mut(carrier, AssistantDraughtOrders).lines = lines;
}

/** Whether `order` holds every one of `goods` once and nothing else. */
function isPermutationOf(order: readonly number[], goods: readonly number[]): boolean {
  return order.length === goods.length && goods.every((good) => order.includes(good));
}

/** Lift every recruit weapon veto of `player`: the list is back to the default, nothing vetoed. */
export function clearAssistantWeaponVetoes(world: World, player: number): void {
  const carrier = playerCarrier(world, AssistantWeaponVetoes, player);
  if (carrier !== null) world.destroy(carrier);
}

/** Put `good` on or off `player`'s `list`: the carrier is created with the first good and destroyed with
 *  the last, and the goods stay ascending. */
function setListed(world: World, list: PlayerGoodList, player: number, good: number, listed: boolean): void {
  const carrier = playerCarrier(world, list, player);
  const current = carrier === null ? [] : world.get(carrier, list).goods;
  if (listed === current.includes(good)) return; // already in the wanted state
  if (!listed) {
    const goods = current.filter((g) => g !== good);
    if (carrier === null) return;
    if (goods.length === 0) world.destroy(carrier);
    else world.mut(carrier, list).goods = goods;
    return;
  }
  const goods = [...current, good].sort((a, b) => a - b);
  if (carrier === null) world.add(world.create(), list, { player, goods });
  else world.mut(carrier, list).goods = goods;
}

/**
 * Set one assistant production counter to an absolute state - see the command doc. Owns the
 * rules-singleton carrier lifecycle stated on {@link AssistantCounters}.
 */
export function setAssistantCounter(
  world: World,
  _ctx: SystemContext,
  command: Extract<Command, { kind: 'setAssistantCounter' }>,
): void {
  // A typed producer skips the payload parser, and a non-finite value would escape the clamp.
  if (!Number.isFinite(command.value)) return;
  const value = Math.min(ASSISTANT_COUNTER_MAX, Math.max(ASSISTANT_COUNTER_MIN, Math.trunc(command.value)));
  const infinite = command.infinite && INFINITE_COUNTER_KINDS.has(command.counter);
  const carrier = assistantCountersEntity(world, command.player);
  if (carrier === null) {
    if (value === 0 && !infinite) return; // already at the default - no carrier to make
    const counters = defaultAssistantCounters();
    counters[command.counter] = { value, infinite };
    world.add(world.create(), AssistantCounters, { player: command.player, counters });
    return;
  }
  const block = world.mut(carrier, AssistantCounters);
  block.counters[command.counter] = { value, infinite };
  if (assistantCountersAtDefault(block.counters)) world.destroy(carrier);
}

/**
 * Reset `kinds` of `player`'s counters to zero and finite, the strategic AI's teardown seam: a detached
 * module's standing queues stop while counters another hand set survive. Destroys the carrier at
 * all-default like any write.
 */
export function resetAssistantCounters(
  world: World,
  player: number,
  kinds: readonly AssistantCounterKind[],
): void {
  const carrier = assistantCountersEntity(world, player);
  if (carrier === null) return;
  const block = world.mut(carrier, AssistantCounters);
  for (const kind of kinds) block.counters[kind] = { value: 0, infinite: false };
  if (assistantCountersAtDefault(block.counters)) world.destroy(carrier);
}

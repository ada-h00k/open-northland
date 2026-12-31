import {
  ASSISTANT_GRANT_GROUPS,
  assistantExperienceLimit,
  assistantGrantedGoods,
  assistantWithheldGoods,
  DEFAULT_ASSISTANT_EXPERIENCE_LIMIT,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { World } from '../../../ecs/world.js';
import { goodTypeByContentId } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';

/** The goods the seat hands every settler through the assistant, one slot each as a store holds a unit.
 *  Owner ruling: the vikings live on mead, so bread goes to the children and, in the soldiers' outfit
 *  (`../military/outfit.ts`), to the fighters, and boots and tools speed every trade up; mead goes to every
 *  group of men, civilians included. The assistant gives a tool only to a trade that works with one, and
 *  beer, which only a nation that brews it ever stocks, to no fighter. Spices, which only the Saracens and
 *  Egyptians make, go as mead does. */
export const SETTLEMENT_GRANT_GOOD_IDS: readonly string[] = [
  'mead',
  'beer',
  'spice',
  'shoes',
  'tool_iron',
  'tool_wooden',
];

/** The good types of the {@link SETTLEMENT_GRANT_GOOD_IDS} that are wearables in this content set. */
export function settlementGrantGoods(ctx: SystemContext): number[] {
  return SETTLEMENT_GRANT_GOOD_IDS.flatMap((id) => {
    const good = goodTypeByContentId(ctx.content, id);
    return good?.equip === undefined ? [] : [good.typeId];
  });
}

/** The commands granting every man the settlement goods until they are: the same hand-out a player switches
 *  on, whose pass then sends a settler with a free slot to the store for one. Groups and an experience limit
 *  set otherwise, as a hand that played the seat before may have left them, are set right first. */
export function settlementGrantOrders(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const granted = assistantGrantedGoods(world, player);
  if (assistantExperienceLimit(world, player) !== DEFAULT_ASSISTANT_EXPERIENCE_LIMIT) {
    const percent = DEFAULT_ASSISTANT_EXPERIENCE_LIMIT;
    commands.push({ kind: 'setAssistantExperienceLimit', player, percent });
  }
  // The seat hands its parchments out itself (`parchments.ts`).
  for (const goodType of granted) {
    if (ctx.content.goods.find((g) => g.typeId === goodType)?.equip?.experienceGainPct !== undefined)
      commands.push({ kind: 'setAssistantGrant', player, goodType, enabled: false });
  }
  for (const goodType of settlementGrantGoods(ctx)) {
    if (
      ASSISTANT_GRANT_GROUPS.some((group) => assistantWithheldGoods(world, player, group).includes(goodType))
    )
      commands.push({
        kind: 'setAssistantGrantAudience',
        player,
        goodType,
        groups: [...ASSISTANT_GRANT_GROUPS],
      });
    if (!granted.includes(goodType))
      commands.push({ kind: 'setAssistantGrant', player, goodType, enabled: true });
  }
  return commands;
}

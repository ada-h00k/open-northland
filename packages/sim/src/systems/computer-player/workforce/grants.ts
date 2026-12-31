import {
  ASSISTANT_GRANT_GROUPS,
  type AssistantGrantGroup,
  assistantExperienceLimit,
  assistantGrantedGoods,
  assistantWithheldGoods,
  DEFAULT_ASSISTANT_EXPERIENCE_LIMIT,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { World } from '../../../ecs/world.js';
import { goodTypeByContentId } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';

/** The goods the seat hands out through the assistant, one slot each as a store holds a unit, and the groups of
 *  men who take them.
 *  Owner ruling: the vikings live on mead, so bread goes to the children and, in the soldiers' outfit
 *  (`../military/outfit.ts`), to the fighters, and boots and tools speed every trade up; mead goes to every
 *  group of men, civilians included. The assistant gives a tool only to a trade that works with one, and
 *  beer, which only a nation that brews it ever stocks, to no fighter. Spices, which only the Saracens and
 *  Egyptians make, go as mead does. Parchments go to the workers of every nation (owner ruling), whose every
 *  work they teach by. */
const SETTLEMENT_GRANTS = new Map<string, readonly AssistantGrantGroup[]>([
  ['mead', ASSISTANT_GRANT_GROUPS],
  ['beer', ASSISTANT_GRANT_GROUPS],
  ['spice', ASSISTANT_GRANT_GROUPS],
  ['shoes', ASSISTANT_GRANT_GROUPS],
  ['tool_iron', ASSISTANT_GRANT_GROUPS],
  ['tool_wooden', ASSISTANT_GRANT_GROUPS],
  ['parchment', ['workers']],
]);

/** One settlement good and the groups it goes to. */
interface SettlementGrant {
  readonly goodType: number;
  readonly groups: readonly AssistantGrantGroup[];
}

function settlementGrants(ctx: SystemContext): SettlementGrant[] {
  return [...SETTLEMENT_GRANTS].flatMap(([id, groups]) => {
    const good = goodTypeByContentId(ctx.content, id);
    return good?.equip === undefined ? [] : [{ goodType: good.typeId, groups }];
  });
}

/** The good types of the {@link SETTLEMENT_GRANTS} that are wearables in this content set. */
export function settlementGrantGoods(ctx: SystemContext): number[] {
  return settlementGrants(ctx).map(({ goodType }) => goodType);
}

/** The commands granting the settlement goods to their groups until they are: the same hand-out a player
 *  switches on, whose pass then sends a settler with a free slot to the store for one. Groups and an experience
 *  limit set otherwise, as a hand that played the seat before may have left them, are set right first. */
export function settlementGrantOrders(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const granted = assistantGrantedGoods(world, player);
  if (assistantExperienceLimit(world, player) !== DEFAULT_ASSISTANT_EXPERIENCE_LIMIT) {
    const percent = DEFAULT_ASSISTANT_EXPERIENCE_LIMIT;
    commands.push({ kind: 'setAssistantExperienceLimit', player, percent });
  }
  for (const { goodType, groups } of settlementGrants(ctx)) {
    const receives = (group: AssistantGrantGroup): boolean =>
      !assistantWithheldGoods(world, player, group).includes(goodType);
    if (ASSISTANT_GRANT_GROUPS.some((group) => receives(group) !== groups.includes(group)))
      commands.push({ kind: 'setAssistantGrantAudience', player, goodType, groups: [...groups] });
    if (!granted.includes(goodType))
      commands.push({ kind: 'setAssistantGrant', player, goodType, enabled: true });
  }
  return commands;
}

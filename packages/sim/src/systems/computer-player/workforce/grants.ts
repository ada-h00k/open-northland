import type { EquipCategory } from '@open-northland/data';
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
import { underAttack } from '../strategy/military.js';

/** The goods the seat hands out through the assistant, one slot each as a store holds a unit, and the groups of
 *  men who take them.
 *  Owner ruling: the vikings live on mead, so bread goes to the children and, in the soldiers' outfit
 *  (`../military/outfit.ts`), to the fighters, and boots and tools speed every trade up; mead goes to every
 *  group of men, civilians included. The assistant gives a tool only to a trade that works with one. Beer,
 *  which only a nation that brews it ever stocks, goes to the workers alone (owner ruling): it saves the work
 *  a talk would take. Spices, which only the Saracens and Egyptians make, go as mead does. Parchments go to
 *  the workers of every nation (owner ruling), whose every work they teach by. */
const SETTLEMENT_GRANTS = new Map<string, readonly AssistantGrantGroup[]>([
  ['mead', ASSISTANT_GRANT_GROUPS],
  ['beer', ['workers']],
  ['spice', ASSISTANT_GRANT_GROUPS],
  ['shoes', ASSISTANT_GRANT_GROUPS],
  ['tool_iron', ASSISTANT_GRANT_GROUPS],
  ['tool_wooden', ASSISTANT_GRANT_GROUPS],
  ['parchment', ['workers']],
]);

/** One settlement good and the groups it goes to. */
interface SettlementGrant {
  readonly goodType: number;
  readonly category: EquipCategory;
  readonly groups: readonly AssistantGrantGroup[];
}

function settlementGrants(ctx: SystemContext): SettlementGrant[] {
  return [...SETTLEMENT_GRANTS].flatMap(([id, groups]) => {
    const good = goodTypeByContentId(ctx.content, id);
    if (good?.equip === undefined) return [];
    return [{ goodType: good.typeId, category: good.equip.category, groups }];
  });
}

/** The good types of the {@link SETTLEMENT_GRANTS} that are wearables in this content set. */
export function settlementGrantGoods(ctx: SystemContext): number[] {
  return settlementGrants(ctx).map(({ goodType }) => goodType);
}

/** The commands granting the settlement goods to their groups until they are: the same hand-out a player
 *  switches on, whose pass then sends a settler with a free slot to the store for one. Groups and an experience
 *  limit set otherwise, as a hand that played the seat before may have left them, are set right first. While the
 *  seat is raided its fighters get none, as with their outfit (`../military/outfit.ts`), and nobody shoes, which the
 *  assistant cannot keep from them alone. */
export function settlementGrantOrders(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const granted = assistantGrantedGoods(world, player);
  if (assistantExperienceLimit(world, player) !== DEFAULT_ASSISTANT_EXPERIENCE_LIMIT) {
    const percent = DEFAULT_ASSISTANT_EXPERIENCE_LIMIT;
    commands.push({ kind: 'setAssistantExperienceLimit', player, percent });
  }
  const raided = underAttack(world, player);
  for (const { goodType, category, groups: usual } of settlementGrants(ctx)) {
    // Only what goes in a bag is handed out by group.
    const grouped = category === 'misc';
    const groups = raided && grouped ? usual.filter((group) => group !== 'soldiers') : usual;
    const enabled = !raided || category !== 'boots';
    const receives = (group: AssistantGrantGroup): boolean =>
      !assistantWithheldGoods(world, player, group).includes(goodType);
    if (grouped && ASSISTANT_GRANT_GROUPS.some((group) => receives(group) !== groups.includes(group)))
      commands.push({ kind: 'setAssistantGrantAudience', player, goodType, groups: [...groups] });
    if (granted.includes(goodType) !== enabled)
      commands.push({ kind: 'setAssistantGrant', player, goodType, enabled });
  }
  return commands;
}

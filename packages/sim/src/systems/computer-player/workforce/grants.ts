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
  'parchment',
  'shoes',
  'tool_iron',
  'tool_wooden',
];

/** The settlement goods kept to the workers: the seat makes parchments ahead of its learning trades alone
 *  (`craft-plans.ts`), so one a soldier or a civilian took would be missing at work. Authored. */
const WORKERS_ONLY_GOOD_IDS: ReadonlySet<string> = new Set(['parchment']);
const WORKERS_ALONE: readonly AssistantGrantGroup[] = ['workers'];

interface SettlementGrant {
  readonly goodType: number;
  readonly groups: readonly AssistantGrantGroup[];
}

/** The {@link SETTLEMENT_GRANT_GOOD_IDS} that are wearables in this content set, with who takes each. */
function settlementGrants(ctx: SystemContext): SettlementGrant[] {
  return SETTLEMENT_GRANT_GOOD_IDS.flatMap((id) => {
    const good = goodTypeByContentId(ctx.content, id);
    if (good?.equip === undefined) return [];
    const groups = WORKERS_ONLY_GOOD_IDS.has(id) ? WORKERS_ALONE : ASSISTANT_GRANT_GROUPS;
    return [{ goodType: good.typeId, groups }];
  });
}

/** The good types of the {@link settlementGrants}. */
export function settlementGrantGoods(ctx: SystemContext): number[] {
  return settlementGrants(ctx).map(({ goodType }) => goodType);
}

/** The commands granting the settlement goods to their groups of men until they are: the same hand-out a
 *  player switches on, whose pass then sends a settler with a free slot to the store for one. Groups and an
 *  experience limit set otherwise, as a hand that played the seat before may have left them, are set right
 *  first. */
export function settlementGrantOrders(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const granted = assistantGrantedGoods(world, player);
  const served = (goodType: number): readonly AssistantGrantGroup[] =>
    ASSISTANT_GRANT_GROUPS.filter(
      (group) => !assistantWithheldGoods(world, player, group).includes(goodType),
    );
  if (assistantExperienceLimit(world, player) !== DEFAULT_ASSISTANT_EXPERIENCE_LIMIT) {
    const percent = DEFAULT_ASSISTANT_EXPERIENCE_LIMIT;
    commands.push({ kind: 'setAssistantExperienceLimit', player, percent });
  }
  for (const { goodType, groups } of settlementGrants(ctx)) {
    if (served(goodType).join() !== groups.join())
      commands.push({ kind: 'setAssistantGrantAudience', player, goodType, groups: [...groups] });
    if (!granted.includes(goodType))
      commands.push({ kind: 'setAssistantGrant', player, goodType, enabled: true });
  }
  return commands;
}

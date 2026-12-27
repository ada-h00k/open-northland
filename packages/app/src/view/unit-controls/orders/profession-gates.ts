import { type ContentSet, postPlayedJob } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import {
  type Entity,
  entityById,
  MAX_UNIT_ORDER_MEMBERS,
  type PlayerCommand,
  systems,
  type UnitSelectionCommand,
  type WorldSnapshot,
} from '@open-northland/sim';
import {
  learningGateOf,
  num,
  ownerPlayerOf,
  playedJobType,
  settlerIdentityOf,
} from '@open-northland/world/game/snapshot/index';
import { technologyReason } from '@open-northland/world/game/technology';
import { goodLabel, type UnitPanelModelContext } from '../../../hud/details-panel/model/context.js';
import {
  type GoodGate,
  HIDDEN,
  harvestableGoodsFor,
  settlerGoodGate,
} from '../../../hud/details-panel/model/good-gate.js';
import { type JobGoodChoice, orderRecipients, type SettlerActionsOptions } from '../action-ring/index.js';
import type { TechnologyStatusRead } from '../types.js';
import type { AnsweredOrders } from './answered.js';
import { enqueueUnitSelection } from './group.js';

export interface ProfessionGateDeps {
  readonly content: ContentSet;
  readonly snapshot: () => WorldSnapshot;
  /** The professions open to each of `members` at the last answer, for the list the picker draws. A
   *  member not answered yet is missing. */
  readonly jobsOpenTo: (members: readonly number[]) => ReadonlyMap<number, ReadonlySet<number>>;
  /** The answer as of now, for the pick that orders. */
  readonly askCanChooseJob: (entity: number, jobType: number) => Promise<boolean>;
  readonly technologyStatus?: TechnologyStatusRead | undefined;
  readonly answered: AnsweredOrders;
  readonly enqueue: (command: PlayerCommand) => void;
  readonly onOrderLimit?: (() => void) | undefined;
}

type ProfessionGates = Pick<
  SettlerActionsOptions,
  'jobVisible' | 'jobUnlocked' | 'jobBlockedReason' | 'jobGoods' | 'onSetJob'
>;

/** The selected settlers the order reaches, and the professions they hold, as one snapshot shows them. */
interface OrderedGroup {
  readonly snapshot: WorldSnapshot;
  readonly ids: readonly number[];
  readonly members: readonly number[];
  readonly held: ReadonlySet<number>;
}

/** The profession list's rows for the selected settlers the order reaches, and the pick that changes
 *  those the sim lets take the trade. */
export function professionGates(deps: ProfessionGateDeps): ProfessionGates {
  /** Kept for the snapshot it was read off: every row of the list asks for the same group. */
  let group: OrderedGroup | null = null;
  const groupOf = (ids: readonly number[]): OrderedGroup => {
    const snapshot = deps.snapshot();
    if (group !== null && group.snapshot === snapshot && group.ids === ids) return group;
    const members = orderRecipients(deps.content, snapshot, ids, 'changeProfession');
    const held = new Set<number>();
    for (const id of members) {
      const ent = entityById(snapshot, id);
      // The row a settler shows as held is the job it is played as: an armed soldier holds his class, no
      // picker row.
      const job = ent === undefined ? undefined : playedJobType(deps.content, ent);
      if (job !== undefined) held.add(job);
    }
    group = { snapshot, ids, members, held };
    return group;
  };
  const takers = (ids: readonly number[], jobType: number): number[] => {
    const { members } = groupOf(ids);
    const open = deps.jobsOpenTo(members);
    return members.filter((id) => open.get(id)?.has(jobType) === true);
  };
  const mayTake = (ids: readonly number[], jobType: number): boolean => takers(ids, jobType).length > 0;
  const goodsContext: UnitPanelModelContext = {
    ...deps.content,
    people: deps.content,
    identityOf: (components) => settlerIdentityOf(deps.content, components),
    postJob: (post) => postPlayedJob(deps.content, post),
    houseNation: (house) => systems.houseNationOf(deps.content, house),
    houseCost: (house, upgradeTarget) => systems.houseCostOf(deps.content, house, upgradeTarget),
    goodAllowed: (good, tribe, player) =>
      deps.technologyStatus?.('good', good, tribe, player)?.allowed ?? true,
  };
  const goodGateOf = (snapshot: WorldSnapshot, id: number): GoodGate | undefined => {
    const ent = entityById(snapshot, id);
    return ent === undefined
      ? undefined
      : settlerGoodGate(goodsContext, ent.components, learningGateOf(snapshot, ent));
  };

  return {
    jobVisible: (ids, jobType) => mayTake(ids, jobType) || groupOf(ids).held.has(jobType),
    jobUnlocked: mayTake,
    jobBlockedReason: (ids, jobType) => {
      for (const id of groupOf(ids).members) {
        const ent = entityById(deps.snapshot(), id);
        if (ent === undefined) continue;
        const tribe = num((ent.components.Settler as { tribe?: unknown } | undefined)?.tribe);
        if (tribe === undefined) continue;
        const status = deps.technologyStatus?.('job', jobType, tribe, ownerPlayerOf(ent));
        if (status !== undefined) {
          const reason = technologyReason(deps.content, status);
          if (reason !== null) return reason;
        }
      }
      return messages().hud.technologyExperience;
    },
    jobGoods: (ids, jobType) => {
      if (deps.content.jobs.find((job) => job.typeId === jobType)?.changesProduction === false) return [];
      const goods = harvestableGoodsFor(deps.content, jobType);
      if (goods.length < 2) return [];
      const snapshot = deps.snapshot();
      const gates = takers(ids, jobType).flatMap((id) => goodGateOf(snapshot, id) ?? []);
      // A good shows while any settler taking the trade may see it, and opens while any one of them may
      // gather it; the pick holds only those to it.
      const choices = goods.flatMap((good): JobGoodChoice[] => {
        const verdicts = gates.map((gate) => gate(good.typeId));
        if (verdicts.length > 0 && verdicts.every((verdict) => verdict === HIDDEN)) return [];
        const open = verdicts.length === 0 || verdicts.includes(null);
        const reason = open ? undefined : verdicts.find((verdict) => typeof verdict === 'string');
        const label = goodLabel(goodsContext, good.typeId);
        return [
          { goodType: good.typeId, goodId: good.id, label, ...(reason === undefined ? {} : { reason }) },
        ];
      });
      return choices.length < 2 ? [] : choices;
    },
    onSetJob: (ids, jobType, goods) => {
      const asked = groupOf(ids).members;
      if (new Set(asked).size > MAX_UNIT_ORDER_MEMBERS) {
        deps.onOrderLimit?.();
        return;
      }
      deps.answered.after(Promise.all(asked.map((id) => deps.askCanChooseJob(id, jobType))), (verdicts) => {
        const snapshot = deps.snapshot();
        // A settler who may not gather a picked good gathers everything instead of standing idle.
        const goodsFor = (id: number): readonly number[] | undefined => {
          if (goods === undefined || goods.length === 0) return goods;
          const gate = goodGateOf(snapshot, id);
          return gate !== undefined && goods.every((good) => gate(good) === null) ? goods : [];
        };
        const commands: UnitSelectionCommand[] = asked.flatMap((id, index) => {
          if (verdicts[index] !== true) return [];
          const held = goodsFor(id);
          return [
            { kind: 'setJob', entity: id as Entity, jobType, ...(held === undefined ? {} : { goods: held }) },
          ];
        });
        enqueueUnitSelection(commands, deps.enqueue, deps.onOrderLimit);
      });
    },
  };
}

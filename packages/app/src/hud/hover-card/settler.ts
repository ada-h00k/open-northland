import { formatMessage, messages } from '@open-northland/i18n';
import { entityById, type WorldSnapshot } from '@open-northland/sim';
import { settlerName } from '@open-northland/world/game/character-names/index';
import { jobDisplayName } from '@open-northland/world/game/names';
import {
  isSettler,
  isWildlife,
  learningGateOf,
  type SnapshotEntity,
  settlerJobType,
  settlerTribeOf,
} from '@open-northland/world/game/snapshot/index';
import { technologyLabel } from '@open-northland/world/game/technology';
import { playedJobIn, type UnitPanelModelContext } from '../details-panel/model/context.js';
import { type ExperienceRowModel, experienceRowsOf, holdsTrade } from '../details-panel/model/settler.js';
import { settlerRole } from '../details-panel/model/settler-household.js';
import { unlockProgress } from '../details-panel/model/settler-unlocks.js';
import {
  lessonOrderOf,
  lessonSecondsLeft,
  productSelectionLabel,
  settlerProductSelection,
} from '../details-panel/model/settler-work.js';
import type { HoverCardFact, SettlerHoverModel } from './model.js';
import { type HoverOwnerContext, isForeign, namedOwner } from './owner.js';

/**
 * What the cursor card over a settler says: who it is and what it does, on one line. Short on purpose -
 * the details panel owns the rest, and the card has to stay readable over a crowded settlement. Another
 * seat's person, and to a spectator every one, adds a line naming its owner; the viewer's own worker names
 * the goods it is set to make after its trade, or "everything" while every open one runs, and adds its
 * trained tracks and the one profession it is nearest to unlocking.
 */

/** The details panel's reads, which the own worker's products come through, and whose the person is. */
export type SettlerHoverContext = UnitPanelModelContext & HoverOwnerContext;

/** The card's model for the settler under the cursor, or null when `entityId` is not a person. Wildlife
 *  and livestock draw as settlers too, and neither carries a name or a trade. */
export function settlerHoverModel(
  snapshot: WorldSnapshot,
  entityId: number,
  ctx: SettlerHoverContext,
): SettlerHoverModel | null {
  const ent = entityById(snapshot, entityId);
  if (ent === undefined || !isSettler(ent) || isWildlife(ent)) return null;
  const foreign = isForeign(ent, ctx);
  return {
    kind: 'settler',
    entityId,
    title: settlerName(ctx, ent),
    profession: jobDisplayName(ctx, playedJobIn(ctx, ent)),
    products: foreign ? null : selectedProducts(ctx, snapshot, ent),
    owner: namedOwner(ent, ctx),
    facts: foreign ? [] : [...lessonFacts(ctx, ent), ...trainingFacts(ctx, snapshot, ent)],
  };
}

/** The course a school pupil sits or waits for and the time it still takes: the trade, the good with its
 *  trade, or the trade a practice course is in. */
function lessonFacts(ctx: SettlerHoverContext, ent: SnapshotEntity): HoverCardFact[] {
  const order = lessonOrderOf(ent.components);
  if (order === undefined) return [];
  const { kind, typeId } = order.lesson;
  const copy = messages().hud.hoverCard;
  const tribe = settlerTribeOf(ent);
  const trade =
    kind !== 'good'
      ? typeId
      : tribe === undefined
        ? undefined
        : ctx.schoolMethodJob?.(tribe, typeId, settlerJobType(ent) ?? null);
  const tradeName = trade === undefined ? '' : technologyLabel(ctx, 'job', trade);
  const good = kind === 'good' ? technologyLabel(ctx, 'good', typeId) : '';
  const lesson = good === '' ? tradeName : tradeName === '' ? good : `${good} (${tradeName})`;
  return [
    {
      label: kind === 'practice' ? messages().hud.schoolPractise : copy.learning,
      value: formatMessage(copy.lessonLeft, { lesson, seconds: lessonSecondsLeft(order.drillTicksLeft) }),
    },
  ];
}

/** Experience lines the card lists before it counts the rest, so a veteran of many trades keeps a card
 *  that fits beside the cursor. */
const EXPERIENCE_FACTS_MAX = 5;

/** What a row reads: a share of its full, or a count for a bucket without one. */
function trainedText({ repeats, trade, fight, defence }: ExperienceRowModel): string {
  const pct = trade?.percent ?? fight?.sharePct ?? defence?.sharePct;
  return pct === undefined
    ? formatMessage(messages().hud.settlerPanel.repeats, { count: repeats })
    : `${pct}%`;
}

/** The own person's training, one line each: its trained tracks, the panel's Experience rows with the
 *  current trade's first, and the profession nearest to unlocking, the panel's first job unlock. */
function trainingFacts(
  ctx: SettlerHoverContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): HoverCardFact[] {
  const role = settlerRole(ctx, ent);
  const facts: HoverCardFact[] = [];
  const trainedRows = experienceRowsOf(ctx, snapshot, ent.components, role);
  for (const trained of trainedRows.slice(0, EXPERIENCE_FACTS_MAX)) {
    facts.push({
      label: trained.label,
      value: trainedText(trained),
    });
  }
  const hidden = trainedRows.length - EXPERIENCE_FACTS_MAX;
  if (hidden > 0)
    facts.push({ label: formatMessage(messages().hud.settlerPanel.moreRows, { count: hidden }), value: '' });
  if (!holdsTrade(role)) return facts;
  const nextJob = unlockProgress(ctx, ent.components, learningGateOf(snapshot)).find(
    (row) => row.target === 'job',
  );
  if (nextJob !== undefined) {
    facts.push({
      label: formatMessage(messages().hud.hoverCard.discovery, { job: nextJob.unlocks }),
      value: `${nextJob.current} / ${nextJob.required}`,
    });
  }
  return facts;
}

/** The products the worker is set to make, named; every open one running reads as one word. */
function selectedProducts(
  ctx: SettlerHoverContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): string | null {
  const selection = settlerProductSelection(ctx, snapshot, ent);
  return selection === null ? null : productSelectionLabel(selection);
}

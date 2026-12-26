import type { ContentSet } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { entityById, systems, type WorldSnapshot } from '@open-northland/sim';
import type { SystemConfirmCopy } from '@open-northland/ui/confirm';
import { type SnapshotEntity, settlerTribeOf } from '@open-northland/world/game/snapshot/index';
import type {
  SettlerProductionModel,
  SettlerProductionRow,
} from '../../../hud/details-panel/model/settler-work.js';
import { PENDING_TICKS } from './pending-trade-marks.js';

/** What a press in the Production section asks for: this good's new counter, and with `only` every other
 *  good stopped. */
export interface ProductionPress {
  readonly goodType: number;
  readonly count: number;
  readonly only: boolean;
}

export interface HerdQuestionDeps {
  readonly content: ContentSet;
  readonly snapshot: () => WorldSnapshot;
  readonly productionOf: (snapshot: WorldSnapshot, ent: SnapshotEntity) => SettlerProductionModel | null;
  readonly confirm: (copy: SystemConfirmCopy) => Promise<boolean>;
  /** A replay or a spectator's session, whose orders go nowhere and so are never asked about. */
  readonly readOnly: () => boolean;
}

/** Runs `order`, the press on `id`'s production, at once or after the player's yes. */
export type HerdQuestion = (id: number, press: ProductionPress, order: () => void) => void;

/** `rows` as they stand once `press` lands. */
function afterPress(rows: readonly SettlerProductionRow[], press: ProductionPress): SettlerProductionRow[] {
  return rows.map((row) => {
    if (row.goodType === press.goodType) return { ...row, count: press.count };
    return press.only ? { ...row, count: 0 } : row;
  });
}

const running = (rows: readonly SettlerProductionRow[]): readonly SettlerProductionRow[] =>
  rows.filter((row) => row.count > 0);

/**
 * The question before a breeder whose nation breeds several species on one feeding (`mixedHerd`) is held to
 * a single species, which gives that bonus up. A yes ends the asking until the map is loaded again; a no does
 * not, since nothing changed.
 */
export function createHerdQuestion(deps: HerdQuestionDeps): HerdQuestion {
  let accepted = false;
  /** Presses the snapshot may not show yet: a paused game applies none, a relayed one applies them late. */
  let sent: { readonly id: number; readonly press: ProductionPress; readonly tick: number }[] = [];

  /** The species `id` may breed for a nation with a mixed herd, with the sent presses applied; null for
   *  any other worker. */
  const speciesRows = (id: number): readonly SettlerProductionRow[] | null => {
    const snapshot = deps.snapshot();
    const ent = entityById(snapshot, id);
    if (ent === undefined) return null;
    const tribe = settlerTribeOf(ent);
    if (deps.content.tribes.find((row) => row.typeId === tribe)?.mixedHerd === undefined) return null;
    const production = deps.productionOf(snapshot, ent);
    if (production === null || production.kind === 'priest') return null;
    const species = production.rows.filter(
      (row) => row.locked === null && systems.livestockTribeOfGood(deps.content, row.goodType) !== null,
    );
    if (species.length === 0) return null;
    sent = sent.filter((held) => snapshot.tick - held.tick <= PENDING_TICKS);
    return sent.reduce<readonly SettlerProductionRow[]>(
      (rows, held) => (held.id === id ? afterPress(rows, held.press) : rows),
      species,
    );
  };

  return (id, press, order) => {
    const rows = accepted || deps.readOnly() ? null : speciesRows(id);
    if (rows === null) {
      order();
      return;
    }
    const [left, ...others] = running(afterPress(rows, press));
    if (left === undefined || others.length > 0 || running(rows).length < 2) {
      sent.push({ id, press, tick: deps.snapshot().tick });
      order();
      return;
    }
    const copy = messages().hud.settlerPanel;
    void deps
      .confirm({
        title: copy.loneSpeciesTitle,
        message: copy.loneSpeciesQuestion,
        cancel: copy.loneSpeciesKeep,
        confirm: formatMessage(copy.onlyThisLabel, { good: left.label }),
      })
      .then((yes) => {
        if (!yes) return;
        accepted = true;
        order();
      });
  };
}

import { Building } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { buildingTypeByContentId } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';
import { houseLookOf } from '../../readviews/index.js';
import { technologyReach } from '../technology/reach.js';
import { technologyTable } from '../technology/requirements.js';
import { ACTS, PASSED_OVER, passesOver, searchVerdict, type Verdict } from './commands.js';
import type { BuildDecision } from './decision.js';
import { TOWER_CONTENT_IDS, towerUpgradeWaits } from './ground/front.js';
import { placementSpot, siteCommand } from './ground/placement.js';
import { laneTiers, type OpenLane } from './lanes.js';
import {
  type BuildLine,
  type BuildLineId,
  type BuildOrder,
  type BuildOrderEntry,
  isLaneEntry,
  type LineStatuses,
  linesByPriority,
  type SiteEntry,
  type StepKey,
  stepKey,
} from './order/entries.js';
import { seatDefenceFirst } from './order/seat-order.js';
import { outrunsSites } from './site-budget.js';
import { advanceFrontier, awaitingRebuild, holdRebuildUnderAttack } from './steps/frontier.js';
import { stepHeld } from './steps/holds.js';
import type { DecisionMemo } from './steps/memo.js';
import { paperedPlacement, stepTiers } from './steps/papers.js';
import type { StalledSearches } from './steps/stalled-searches.js';
import { nothingToUpgrade, upgradeCandidate, upgradeFilter } from './steps/status.js';
import { billSourced, sourcedTiers } from './supply/bill-sources.js';
import { directTier } from './supply/direct-tier.js';
import { upgradeReach } from './supply/upgrade-reach.js';
import { suppliedUpgrade } from './supply/upgrade-supply.js';
import { towerUpgradePays } from './supply/upper-tower.js';
import { towersWanted } from './towers/tower-defence.js';
import {
  atUnlockStep,
  deadlineStep,
  firstRankStep,
  type LineTurn,
  lockPasses,
  neverWithoutStep,
  stepLocked,
  TURN,
  turnOrder,
} from './turns.js';

/** What a {@link LineWalk} reads of its seat and decision. */
export interface WalkedOrder {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly terrain: TerrainGraph;
  readonly player: number;
  readonly owned: readonly Entity[];
  /** The seat's open construction sites. */
  readonly sites: readonly Entity[];
  readonly order: BuildOrder;
  readonly statuses: LineStatuses;
  readonly memo: DecisionMemo;
  readonly searches: StalledSearches;
  /** The goods the seat's buildings make, read once a bill asks. */
  readonly made: () => ReadonlySet<number>;
  /** Null for a seat with no placement tribe, which raises no building; its upgrades still run. */
  readonly decision: BuildDecision | null;
}

/**
 * One decision's walk over the order's lines: which step each line stands at, whether it may act, and with
 * what command.
 *
 * An unmet step with no legal action stalls its line rather than being skipped, so no later site of the
 * line draws off the goods it waits for: a step whose bill has no source yet ({@link billSourced}), a
 * placement that found no spot ({@link StalledSearches}), and an upgrade while a bill good only it or
 * another site could make is not yet in store, or while it would idle a good's last working maker
 * ({@link suppliedUpgrade}). An upgrade raises its building straight to the highest tier that step and the
 * unmet upgrade steps right after it in its line want, as far as the seat has the tiers enabled
 * ({@link upgradeReach}) and the store backs the merged bill. A placement or a ring raises the highest tier
 * the same tests allow straight away ({@link directTier}). A step whose building the seat has not discovered
 * yet holds its line too, while the technology module earns it, so a later step never runs ahead of the
 * workshop it feeds on; one whose discovery can never come is skipped (`entryStatus`), and a seat with no
 * technology table, whose lock can only be a ban, passes it. A step's `holdUntil` holds its line the same
 * way, on the cases `StepHold` names. The exceptions are passed over instead ({@link Verdict}): a serving
 * placement with no room beside what it serves, a grass building other than an `essential` one with no grass
 * left in reach, and a coverage step with no target it can cover.
 */
export class LineWalk {
  readonly lines: readonly BuildLine[];
  /** Whether a locked step holds its line while the technology module earns its discovery. With nothing gated
   *  for the seat (no technology table) the lock can only be a ban, and the step is passed over. */
  private readonly lockHolds: boolean;
  /** One search per step a decision: the lanes and the lines share each verdict. */
  private readonly verdicts = new Map<StepKey, Verdict>();

  constructor(private readonly at: WalkedOrder) {
    this.lines = linesByPriority(at.order);
    this.lockHolds = technologyReach(at.world, at.ctx, at.player, at.memo) !== null;
  }

  /** Whether the lanes open past the unmet `step` of `line` (`openLanes`). */
  passedOver(line: BuildLine, step: number): boolean {
    const entry = line.steps[step];
    if (entry === undefined) return true;
    if (this.held(entry)) return false;
    if (this.locked(entry)) return !this.lockHolds;
    return this.sourced(entry) && this.verdictOf(line, step).kind === 'pass';
  }

  /** Whether `lane` has work it may do. */
  laneWorks(lane: OpenLane): boolean {
    return this.unmet(lane.line, lane.step) && !this.held(lane.entry);
  }

  /** Whether every good of `entry`'s bill has a source. */
  sourced(entry: BuildOrderEntry): boolean {
    return billSourced(this.at.world, this.at.ctx, this.at.player, entry, this.at.made);
  }

  /** Whether some line still has an unmet step. */
  hasWork(): boolean {
    return this.lines.some((line) => this.firstUnmet(line) >= 0);
  }

  /** A line that stands met moves its frontier now, whichever line acts first, so its later losses wait. */
  advanceMetLines(): void {
    for (const line of this.lines) if (this.firstUnmet(line) < 0) this.advancePast(line);
  }

  /** Pushes out the rebuild wait of every line's lost step ({@link holdRebuildUnderAttack}). */
  holdRebuilds(): void {
    const { world, ctx, player } = this.at;
    for (const line of this.lines) {
      const step = this.firstUnmet(line);
      const entry = line.steps[step];
      if (entry !== undefined) holdRebuildUnderAttack(world, player, line.id, step, entry, ctx.tick);
    }
  }

  /** The lines in the order a free site goes to them ({@link turnOrder}). */
  turns(foodFailing: boolean): readonly LineTurn[] {
    const { world, ctx, player, owned, statuses, memo, decision } = this.at;
    return turnOrder({
      world,
      ctx,
      player,
      owned,
      lines: this.lines,
      statuses,
      memo,
      gated: this.lockHolds && decision !== null ? technologyTable(ctx.content, decision.tribe) : null,
      defending: seatDefenceFirst(world, ctx, player),
      foodFailing,
      passed: (entry) => lockPasses(entry) && this.locked(entry),
      ready: (entry) => !this.held(entry) && !(this.locked(entry) && this.lockHolds),
    });
  }

  /** Whether the line may take the earned workshops' site over the pace: its turn's own, or a step on its
   *  military deadline, which a defence line ranks under its defence turn while the seat's defence comes
   *  first. */
  takesExtraSite({ line, turn, extraSite }: LineTurn): boolean {
    if (extraSite) return true;
    const next = line.steps[this.firstUnmet(line)];
    return turn === TURN.defence && next !== undefined && deadlineStep(next);
  }

  /** The command of `line`'s first unmet step that is not passed over, or null while that step holds the
   *  line or the line has none. `paced` keeps the line within its lookahead on its rising sites. */
  lineCommand(line: BuildLine, paced: boolean): PlayerCommand | null {
    const { world, ctx, player, owned, memo } = this.at;
    for (let step = 0; step < line.steps.length; step++) {
      const entry = line.steps[step] as BuildOrderEntry;
      if (isLaneEntry(entry) || !this.unmet(line.id, step)) continue;
      if (this.held(entry)) return null;
      // A ring step raises one site at a time, so its slow far sites never take every free site.
      if ((entry.kind === 'towerCoverage' || entry.kind === 'storeCoverage') && this.coverageRising(entry))
        return null;
      if (this.locked(entry)) {
        if (this.lockHolds && !lockPasses(entry)) return null;
        continue;
      }
      // An upgrade with nothing left below its tier is passed over, so a seat of fewer towers than the
      // army line upgrades still reaches the catapult joinery behind them; so is a tower's that does not
      // pay yet.
      if (entry.kind === 'upgrade' && (this.upgradesNothing(entry) || this.towerWaits(entry))) continue;
      if (!this.sourced(entry)) return null;
      const verdict = this.verdictOf(line, step);
      if (verdict.kind === 'pass') continue;
      if (awaitingRebuild(world, player, line.id, step, entry, ctx.tick)) return null;
      if (paced && outrunsSites(world, ctx, player, owned, line.steps, step, memo)) return null;
      return this.act(line, step, entry, verdict.placement);
    }
    this.advancePast(line);
    return null;
  }

  /** The command of the first `atUnlock` step that heads its line and may act, or null. The step goes up the
   *  moment its building unlocks: over the pace, ahead of the lanes and the turns, and past the lookahead on
   *  its line's rising sites; a hold, a locked tier or a bill with no source still waits. */
  atUnlockCommand(): PlayerCommand | null {
    for (const line of this.lines) {
      const command = this.unlockedCommand(line);
      if (command !== null) return command;
    }
    return null;
  }

  /** The command of the first unmet `neverWithout` step that may act, wherever it stands in its line, or
   *  null. */
  neverWithoutCommand(): PlayerCommand | null {
    for (const line of this.lines) {
      for (const [step, entry] of line.steps.entries()) {
        if (!neverWithoutStep(entry) || !this.unmet(line.id, step)) continue;
        if (this.held(entry) || this.locked(entry) || !this.sourced(entry)) continue;
        const verdict = this.verdictOf(line, step);
        if (verdict.kind !== 'pass') return this.act(line, step, entry, verdict.placement);
      }
    }
    return null;
  }

  private unlockedCommand(line: BuildLine): PlayerCommand | null {
    for (const [step, entry] of line.steps.entries()) {
      if (isLaneEntry(entry) || !this.unmet(line.id, step)) continue;
      if (!atUnlockStep(entry) || this.held(entry)) return null;
      if (this.locked(entry)) {
        if (this.lockHolds && !lockPasses(entry)) return null;
        continue;
      }
      if (!this.sourced(entry)) return null;
      const verdict = this.verdictOf(line, step);
      if (verdict.kind !== 'pass') return this.act(line, step, entry, verdict.placement);
    }
    return null;
  }

  /** A placing paper the seat holds turns the site `command` would open into a finished building
   *  (`./steps/papers.ts`). */
  papered(command: PlayerCommand, entry: SiteEntry): PlayerCommand {
    if (command.kind !== 'placeBuilding') return command;
    const { world, ctx, terrain, player, order } = this.at;
    return paperedPlacement(world, ctx, terrain, player, order, command, stepTiers(ctx, entry));
  }

  /** The command of the step its line acts on now, `found` when its verdict's search placed it already, or
   *  null while the step finds nothing to do. */
  private act(
    line: BuildLine,
    step: number,
    entry: BuildOrderEntry,
    found: PlayerCommand | null,
  ): PlayerCommand | null {
    this.at.searches.acting(line.id, step);
    const command = found ?? this.stepCommand(line, step, entry);
    return command === null || entry.kind === 'upgrade' || entry.kind === 'collector'
      ? command
      : this.papered(command, entry);
  }

  private stepCommand(line: BuildLine, step: number, entry: BuildOrderEntry): PlayerCommand | null {
    switch (entry.kind) {
      case 'place': {
        const { ctx, player, searches, decision } = this.at;
        if (decision === null || searches.waits(line.id, step, ctx.tick)) return null;
        const type = directTier(decision, entry);
        if (type === undefined) return null; // unreachable after 'skip', kept for the type system
        const spot = placementSpot(decision, type, entry);
        searches.searched(line.id, step, ctx.tick, spot !== null, true);
        return spot === null ? null : siteCommand(ctx, type, spot, decision.tribe, player);
      }
      case 'upgrade':
        return this.upgradeCommand(line, step, entry);
      case 'collector':
        return null; // the workforce module hires it
      case 'towerCoverage':
      case 'storeCoverage':
        return null; // a seat with no placement tribe holds here; any other found a spot or was passed over
      case 'housing':
        return null; // always a lane, never a line's step
    }
  }

  private upgradeCommand(
    line: BuildLine,
    step: number,
    entry: Extract<BuildOrderEntry, { kind: 'upgrade' }>,
  ): PlayerCommand | null {
    const { world, ctx, player, owned, statuses, memo, made } = this.at;
    const target = buildingTypeByContentId(ctx.content, entry.building);
    if (target === undefined) return null; // unreachable after 'skip', kept for the type system
    if (towerUpgradeWaits(world, ctx, player, entry.building)) return null;
    const accept = upgradeFilter(world, ctx, player, entry, memo);
    const candidate = upgradeCandidate(world, ctx, owned, target, accept);
    if (candidate === null) return null;
    // A jump stops below a tier whose bill has no source yet, and one the store cannot back yet falls
    // back to the highest tier it can, down to the next one.
    const lineStatus = statuses.get(line.id) ?? [];
    const wanted = upgradeReach(world, ctx, player, line.steps, lineStatus, step, candidate);
    const from = houseLookOf(ctx.content, world.get(candidate, Building));
    const tiers = sourcedTiers(world, ctx, player, from, wanted, made);
    const reach = suppliedUpgrade(world, ctx, player, owned, candidate, tiers, firstRankStep(entry));
    return reach === undefined ? null : { kind: 'upgradeBuilding', building: candidate, target: reach };
  }

  private upgradesNothing(entry: Extract<BuildOrderEntry, { kind: 'upgrade' }>): boolean {
    const { world, ctx, player, owned, memo } = this.at;
    const target = buildingTypeByContentId(ctx.content, entry.building);
    const accept = upgradeFilter(world, ctx, player, entry, memo);
    return target !== undefined && nothingToUpgrade(world, ctx, owned, target, accept);
  }

  /** Whether `entry` lifts a tower, which does not pay yet ({@link towerUpgradePays}). */
  private towerWaits(entry: Extract<BuildOrderEntry, { kind: 'upgrade' }>): boolean {
    const { world, ctx, player, owned } = this.at;
    const target = buildingTypeByContentId(ctx.content, entry.building);
    if (target === undefined || !TOWER_CONTENT_IDS.includes(target.id)) return false;
    const lower = ctx.content.buildings.find((type) => type.upgradeTarget === target.typeId);
    const wish = towersWanted(world, ctx, player, owned);
    return lower !== undefined && !towerUpgradePays(world, ctx, player, owned, lower, wish);
  }

  private coverageRising(entry: OpenLane['entry']): boolean {
    const { world, ctx, sites } = this.at;
    const chain = laneTiers(ctx, entry);
    return sites.some((e) => chain.has(world.get(e, Building).buildingType));
  }

  private verdictOf(line: BuildLine, step: number): Verdict {
    const key = stepKey(line.id, step);
    const known = this.verdicts.get(key);
    if (known !== undefined) return known;
    const { ctx, searches, decision } = this.at;
    const entry = line.steps[step];
    let verdict = ACTS;
    if (entry !== undefined && passesOver(ctx, entry, decision?.tribe)) {
      if (searches.waits(line.id, step, ctx.tick)) verdict = PASSED_OVER;
      else if (decision !== null) {
        verdict = searchVerdict(decision, entry);
        searches.searched(line.id, step, ctx.tick, verdict.kind === 'act', false);
      }
    }
    this.verdicts.set(key, verdict);
    return verdict;
  }

  private locked(entry: BuildOrderEntry): boolean {
    const { world, ctx, player, owned, decision, memo } = this.at;
    return stepLocked(world, ctx, player, owned, decision?.tribe, entry, memo);
  }

  private held(entry: BuildOrderEntry): boolean {
    const { world, ctx, player, owned, order, statuses, memo } = this.at;
    return stepHeld(world, ctx, player, owned, order, statuses, entry, memo);
  }

  private unmet(line: BuildLineId, step: number): boolean {
    return this.at.statuses.get(line)?.[step] === 'unmet';
  }

  private firstUnmet(line: BuildLine): number {
    return line.steps.findIndex((entry, step) => !isLaneEntry(entry) && this.unmet(line.id, step));
  }

  private advancePast(line: BuildLine): void {
    advanceFrontier(this.at.world, this.at.player, line.id, line.steps.length);
  }
}

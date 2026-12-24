/** Frame pixels one cache of building bakes may work through in a budgeted frame: about a large house. */
export const BUILDING_PIXELS_PER_FRAME = 256 * 256;

/**
 * What one cache may bake in a drawn frame. A bake is synchronous, so without a ceiling a jump to a town
 * not seen before, or switching the enhancement on over one, would bake everything in view in that frame.
 * Each cache has a budget of its own: a frame's work is at most their sum. A frame's first bake always
 * runs, so a backlog always drains.
 */
export class BakeBudget {
  /** The ceiling binds only a frame its owner opens as budgeted. A cache driven outside a draw loop, such as
   *  an art-gallery preview, would otherwise spend its one budget and never bake again. */
  private budgeted = false;
  private spent = 0;
  private short = false;
  private turnedAway = 0;

  /** @param perFrame the ceiling, in the unit {@link spend} is asked in. */
  constructor(private readonly perFrame: number) {}

  /** Whether the open frame turned a bake away, so some callers hold a stand-in and need to ask again. */
  get deferred(): boolean {
    return this.short;
  }

  /** Bakes turned away, ever: a caller comparing it around a request learns that its answer is a stand-in
   *  to ask for again. */
  get deferrals(): number {
    return this.turnedAway;
  }

  /** Open a drawn frame; an unbudgeted one bakes all it is asked for. */
  beginFrame(budgeted: boolean): void {
    this.budgeted = budgeted;
    this.spent = 0;
    this.short = false;
  }

  /** Take a bake of `cost` out of the open frame's budget; false leaves it to a later frame. */
  spend(cost: number): boolean {
    if (this.budgeted && this.spent > 0 && this.spent + cost > this.perFrame) {
      this.short = true;
      this.turnedAway++;
      return false;
    }
    this.spent += cost;
    return true;
  }
}

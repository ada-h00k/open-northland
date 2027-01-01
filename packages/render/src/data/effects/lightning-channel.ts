/**
 * The jagged channel of a lightning bolt, built by midpoint displacement, with thinner branches forking off
 * it and branches of branches. Shape constants tuned by eye.
 */

/** Each halving keeps this share of the previous one's displacement. */
const ROUGHNESS = 0.55;
/** Branches fork at halving levels in this range with this chance per new midpoint and generation, and
 *  run this share of their parent's length at this angle (radians) off its heading; each level deeper
 *  halves the length. */
const BRANCH_LEVELS = { from: 1, to: 4 } as const;
const BRANCH_CHANCE: readonly number[] = [0.2, 0.16];
const BRANCH_LENGTH_SHARE = { min: 0.25, max: 0.6 } as const;
const BRANCH_ANGLE = { min: 0.35, max: 1 } as const;
/** A branch has this many fewer halvings than its parent. */
const BRANCH_LEVEL_DROP = 2;

export type LightningPoint = readonly [number, number];

/** One polyline of a bolt: the main channel is generation 0, its branches 1, theirs 2. */
export interface LightningPath {
  readonly points: readonly LightningPoint[];
  readonly generation: number;
}

export interface LightningShape {
  /** The first sideways displacement as a share of the channel's length. */
  readonly displacement: number;
  /** Halvings of the main channel: 2^levels segments. */
  readonly levels: number;
  /** Multiplies the length of every branch; 0 grows none. */
  readonly branchReach: number;
  /** The next random number in [0, 1). */
  readonly draw: () => number;
}

/** The channel `from`..`to` and its branches; a path comes after the branches that fork off it. */
export function lightningPaths(
  from: LightningPoint,
  to: LightningPoint,
  shape: LightningShape,
): LightningPath[] {
  const paths: LightningPath[] = [];
  growChannel(from, to, shape, shape.levels, 0, paths);
  return paths;
}

function growChannel(
  from: LightningPoint,
  to: LightningPoint,
  shape: LightningShape,
  levels: number,
  generation: number,
  out: LightningPath[],
): void {
  const { draw } = shape;
  let points: LightningPoint[] = [from, to];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  let offset = shape.displacement * length;
  const branchChance = shape.branchReach > 0 ? (BRANCH_CHANCE[generation] ?? 0) : 0;
  for (let level = 0; level < levels; level++) {
    const next: LightningPoint[] = [from];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1] ?? from;
      const b = points[i] ?? to;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const span = Math.hypot(dx, dy) || 1;
      const shift = (draw() - 0.5) * 2 * offset;
      const mid: LightningPoint = [
        (a[0] + b[0]) / 2 - (dy / span) * shift,
        (a[1] + b[1]) / 2 + (dx / span) * shift,
      ];
      next.push(mid, b);
      const forks = level >= BRANCH_LEVELS.from && level <= BRANCH_LEVELS.to && draw() < branchChance;
      if (!forks) continue;
      const side = draw() < 0.5 ? -1 : 1;
      const angle =
        Math.atan2(dy, dx) + side * (BRANCH_ANGLE.min + draw() * (BRANCH_ANGLE.max - BRANCH_ANGLE.min));
      const share = BRANCH_LENGTH_SHARE.min + draw() * (BRANCH_LENGTH_SHARE.max - BRANCH_LENGTH_SHARE.min);
      const reach = (length * share * shape.branchReach) / 2 ** (level - BRANCH_LEVELS.from);
      const end: LightningPoint = [mid[0] + Math.cos(angle) * reach, mid[1] + Math.sin(angle) * reach];
      growChannel(mid, end, shape, Math.max(1, levels - BRANCH_LEVEL_DROP), generation + 1, out);
    }
    points = next;
    offset *= ROUGHNESS;
  }
  out.push({ points, generation });
}

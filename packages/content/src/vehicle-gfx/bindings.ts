import { UNLOADED_GOOD_TYPE, type VehicleGait, type VehicleGraphics } from '@open-northland/data';
import {
  type ClothIndexRanges,
  type FrameListAnim,
  VEHICLE_ATTACK_TICKS,
  type VehicleLook,
  type VehicleTribeLooks,
} from '@open-northland/render';
import { COMPASS_POINTS } from '@open-northland/sim';
import { ATTACK_ATOMIC } from '../catalog/atomics.js';
import { PLAYER_COLOR_COUNT } from '../catalog/roster.js';
import { atomicClipTicks, servedShadowStem } from '../ir/joins.js';
import type { ContentIr } from '../ir/rows.js';
import { frameListsByFacing } from '../settler-gfx/index.js';

// The pure vehicle-look join: the IR's `vehicleGraphics` rows (one per tribe and type, clips already
// resolved to bob ids of the row's body) become the renderer's per-tribe `VehicleLook`s over the atlases
// that loaded. Byte loading lives in `./load.ts`.

/** The vehicle job's standing wait (`[gfxanimatomic]` action 2): a ship with its sails set. */
const WAIT_ACTION = 2;
/** The ships' second hull (action 4): sails furled, crates on deck (observation of the `ls_vehicles`
 *  frames, docs/formats/VEHICLES.md "Graphics"), drawn while the ship lies moored. A land vehicle's is the picture its building site
 *  rises as, the Byzantine catapult without its fires. */
const MOORED_WAIT_ACTION = 4;
/** The pipeline's suffix for an indexed body atlas (`stages/vehicle-colors.ts`). */
const INDEXED_SUFFIX = 'indexed';
/**
 * The palette indices a ship library paints its sails with: the cream ramp, then the 32-entry band the
 * `human_shipNN` palettes differ in. Observation of the decoded frames, where no other part of a hull
 * draws from either range.
 */
const SHIP_SAIL_RANGES: ClothIndexRanges = [104, 111, 128, 159];

/** The palette indices that are sail in each indexed atlas of `stems`. */
export function shipSailRanges(stems: Iterable<string>): Readonly<Record<string, ClothIndexRanges>> {
  const ranges: Record<string, ClothIndexRanges> = {};
  for (const stem of stems) {
    if (stem.endsWith(`.${INDEXED_SUFFIX}`)) ranges[stem] = SHIP_SAIL_RANGES;
  }
  return ranges;
}

/** Whether `row` draws per owner: its body palette starts the family whose LUT loaded. */
function drawsPerOwner(row: VehicleGraphics, ownerFamily: string | undefined): boolean {
  return ownerFamily !== undefined && row.playerPalettes !== undefined && row.bodyPalette === ownerFamily;
}

/**
 * The served atlas stem of a row's body: baked under its palette (`cr_veh_body_00.goods01`), or the
 * indexed body (`ls_vehicles.indexed`) when the row draws per owner through `ownerFamily`'s LUT.
 */
export function vehicleAtlasStem(row: VehicleGraphics, ownerFamily?: string): string {
  const body = row.body.slice(row.body.lastIndexOf('/') + 1).replace(/\.bmd$/i, '');
  return `${body}.${drawsPerOwner(row, ownerFamily) ? INDEXED_SUFFIX : row.bodyPalette}`;
}

/** The served stems of a row's body with its paint in each player colour, by slot (the pipeline's
 *  `<body>.<palette>_player_NN`); none for a row without paint, or one the owner LUT colours whole. */
function vehicleOwnerStems(row: VehicleGraphics, ownerFamily?: string): readonly string[] {
  if (row.playerRange === undefined || drawsPerOwner(row, ownerFamily)) return [];
  const own = vehicleAtlasStem(row);
  return Array.from(
    { length: PLAYER_COLOR_COUNT },
    (_, player) => `${own}_player_${String(player).padStart(2, '0')}`,
  );
}

/** The first palette family the rows name (the ships' `human_ship01`): the one family a sheet's single
 *  vehicle LUT serves. A second family would draw its baked first member. */
export function vehicleOwnerFamily(rows: readonly VehicleGraphics[]): string | undefined {
  return rows.find((row) => row.playerPalettes !== undefined)?.bodyPalette;
}

/** The atlases a binding over `rows` draws from: every body under {@link vehicleAtlasStem} and in each
 *  owner's paint, with each body's shadow twin. */
export function vehicleAtlasStems(
  rows: readonly VehicleGraphics[],
  ownerFamily?: string,
): {
  stems: Set<string>;
  shadowByStem: Map<string, string>;
} {
  const stems = new Set<string>();
  const shadowByStem = new Map<string, string>();
  for (const row of rows) {
    const shadow = servedShadowStem(row.shadowBody);
    for (const stem of [vehicleAtlasStem(row, ownerFamily), ...vehicleOwnerStems(row, ownerFamily)]) {
      stems.add(stem);
      if (shadow !== undefined && !shadowByStem.has(stem)) shadowByStem.set(stem, shadow);
    }
  }
  return { stems, shadowByStem };
}

/** The frame ids a loaded family atlas can draw (a 0x0 frame is not one), by served stem. */
export type DrawableFrames = ReadonlyMap<string, ReadonlySet<number>>;

/**
 * A clip as a per-facing frame list in the atlas's own id space, looping unless it names the `ticks` one
 * play spans, or `undefined` when the atlas lacks any frame it names, which would draw the placeholder.
 * Dropping it lets the state fall back down the look's chain.
 */
function clipAnim(
  dirFrames: readonly (readonly number[])[],
  drawable: ReadonlySet<number>,
  ticks?: number,
): FrameListAnim | undefined {
  if (dirFrames.every((list) => list.length === 0)) return undefined;
  for (const list of dirFrames) for (const bob of list) if (!drawable.has(bob)) return undefined;
  return {
    start: 0,
    frameLists: frameListsByFacing(dirFrames),
    ...(ticks !== undefined ? { ticks } : { loop: true }),
  };
}

/** The source's `<dir>` ids clockwise from north, the order a hull's full turn is numbered in. */
const DIRS_CLOCKWISE = [6, 5, 0, 1, 7, 2, 3, 4] as const;
const POINTS_PER_DIR = COMPASS_POINTS / DIRS_CLOCKWISE.length;

/** The frame a one-frame-per-direction clip shows at each of {@link DIRS_CLOCKWISE}. */
function framesClockwise(dirFrames: readonly (readonly number[])[]): readonly (number | undefined)[] {
  return DIRS_CLOCKWISE.map((dir) => dirFrames[dir]?.[0]);
}

/** `turn` when it draws a frame of its own at every compass point, else `undefined`: a hull missing any
 *  of them snaps from facing to facing. */
function fullTurn(turn: readonly number[], drawable: ReadonlySet<number>): readonly number[] | undefined {
  const drawn = new Set(turn.filter((bob) => drawable.has(bob)));
  return turn.length === COMPASS_POINTS && drawn.size === COMPASS_POINTS ? turn : undefined;
}

/** A drive's `gfxturnframelist` lists, each running from its direction to the next, joined into a turn. */
function gaitTurn(gait: VehicleGait, drawable: ReadonlySet<number>): readonly number[] | undefined {
  const turn = DIRS_CLOCKWISE.flatMap((dir) => gait.turnFrames?.[dir] ?? []);
  const opens = framesClockwise(gait.dirFrames).every((bob, i) => turn[i * POINTS_PER_DIR] === bob);
  return opens ? fullTurn(turn, drawable) : undefined;
}

/**
 * The turns a row's hulls have every frame of. The moored hull may be on no drive, so without a turn
 * holding its frames it takes the drive's shifted onto them: a library lays both hulls out alike
 * (observation of `ls_vehicles`, 66 frames apart).
 */
function hullTurns(row: VehicleGraphics, drawable: ReadonlySet<number>): readonly (readonly number[])[] {
  const turns: (readonly number[])[] = [];
  for (const gait of row.gaits) {
    const turn = gaitTurn(gait, drawable);
    if (turn !== undefined && !turns.some((known) => known[0] === turn[0])) turns.push(turn);
  }
  const base = turns[0];
  const moored = row.clips.find((clip) => clip.action === MOORED_WAIT_ACTION);
  const lies = moored === undefined ? [] : framesClockwise(moored.dirFrames);
  const north = lies[0];
  if (base?.[0] === undefined || north === undefined || turns.some((turn) => turn[0] === north)) return turns;
  const shift = north - base[0];
  const shifted = base.map((bob) => bob + shift);
  if (lies.some((bob, i) => bob !== shifted[i * POINTS_PER_DIR])) return turns;
  const turn = fullTurn(shifted, drawable);
  return turn === undefined ? turns : [...turns, turn];
}

/**
 * One row's look over its loaded atlas, or `undefined` without a wait to stand on (a row with neither a
 * wait nor a drive, the shipped ox-less cart of two tribes, binds nothing and its tribe falls back). A
 * drive with no wait stands on its first frame.
 */
export function vehicleLook(
  row: VehicleGraphics,
  frames: DrawableFrames,
  ownerFamily?: string,
  attackTicks: number = VEHICLE_ATTACK_TICKS,
): VehicleLook | undefined {
  const layer = vehicleAtlasStem(row, ownerFamily);
  const drawable = frames.get(layer);
  if (drawable === undefined) return undefined;
  const clipOf = (action: number): FrameListAnim | undefined => {
    const clip = row.clips.find((c) => c.action === action);
    return clip === undefined ? undefined : clipAnim(clip.dirFrames, drawable);
  };
  // The shot's lists stretch over one attack clip, as the original plays a `gfxanimmode 0` list.
  const attackClip = row.clips.find((c) => c.action === ATTACK_ATOMIC);
  const attack = attackClip === undefined ? undefined : clipAnim(attackClip.dirFrames, drawable, attackTicks);
  let moving: FrameListAnim | undefined;
  let loadedMoving: FrameListAnim | undefined;
  const movingByGood: Record<number, FrameListAnim> = {};
  for (const gait of row.gaits) {
    const anim = clipAnim(gait.dirFrames, drawable);
    if (anim === undefined) continue;
    if (gait.goodType === UNLOADED_GOOD_TYPE) moving ??= anim;
    else {
      movingByGood[gait.goodType] = anim;
      loadedMoving ??= anim;
    }
  }
  const wait = clipOf(WAIT_ACTION);
  const idle = wait ?? (moving === undefined ? undefined : holdFirstFrame(moving));
  if (idle === undefined) return undefined;
  const mooredIdle = clipOf(MOORED_WAIT_ACTION);
  const turns = hullTurns(row, drawable);
  const ownerStems = vehicleOwnerStems(row, ownerFamily);
  return {
    layer,
    ...(ownerStems.length > 0
      ? { ownerLayers: ownerStems.map((stem) => (frames.has(stem) ? stem : layer)) }
      : {}),
    idle,
    ...(mooredIdle !== undefined ? { mooredIdle } : {}),
    ...(moving !== undefined ? { moving } : {}),
    ...(Object.keys(movingByGood).length > 0 ? { movingByGood } : {}),
    ...(loadedMoving !== undefined ? { loadedMoving } : {}),
    ...(attack !== undefined ? { attack } : {}),
    ...(turns.length > 0 ? { turns } : {}),
    ...(drawsPerOwner(row, ownerFamily) ? { indexed: true } : {}),
  };
}

/** The drive's first frame per facing, as a standing pose. */
function holdFirstFrame(anim: FrameListAnim): FrameListAnim {
  return { start: anim.start, frameLists: anim.frameLists.map((list) => list.slice(0, 1)), loop: true };
}

/**
 * A look with a wait but no drive (the shipped Byzantine carts, the Saracen ox cart) takes the drives of
 * `base`, the base tribe's look of its type, when both draw from the same atlas, so its wheels turn
 * instead of sliding. The original looks a drive up by exact tribe and would slide; this is our
 * approximation.
 */
function withBaseDrives(look: VehicleLook, base: VehicleLook | undefined): VehicleLook {
  if (look.moving !== undefined || look.loadedMoving !== undefined) return look;
  if (base?.layer !== look.layer || base.moving === undefined) return look;
  return {
    ...look,
    moving: base.moving,
    ...(base.movingByGood !== undefined ? { movingByGood: base.movingByGood } : {}),
    ...(base.loadedMoving !== undefined ? { loadedMoving: base.loadedMoving } : {}),
  };
}

/** The `vehicleGraphics` rows of the served IR; empty without one. */
export function vehicleGraphicsRows(ir: ContentIr | null): readonly VehicleGraphics[] {
  return ir?.vehicleGraphics ?? [];
}

/** The ticks of the attack clip each row's tribe binds for its job, per tribe resolved once. */
export function vehicleAttackClipTicks(ir: ContentIr | null): (row: VehicleGraphics) => number | undefined {
  const byTribe = new Map<number, ReturnType<typeof atomicClipTicks>>();
  return (row) => {
    let ticks = byTribe.get(row.tribe);
    if (ticks === undefined) {
      ticks = atomicClipTicks(ir, row.tribe);
      byTribe.set(row.tribe, ticks);
    }
    return ticks(row.job, ATTACK_ATOMIC);
  };
}

/** What a tribe's looks bind by besides its rows and their atlases. */
export interface VehicleLookOptions {
  /** The types that ride the swell at sea; absent draws every vehicle rigid. */
  readonly ships?: ReadonlySet<number>;
  /** The palette family whose LUT loaded; its rows bind the indexed body. */
  readonly ownerFamily?: string;
  /** The ticks of the attack clip a row's tribe binds for its job, which the sim times the shot by. */
  readonly attackTicks?: (row: VehicleGraphics) => number | undefined;
}

/**
 * The looks of one tribe over its `rows` whose atlas loaded. `base` are the looks of the world's base
 * tribe, whose drives they borrow; absent for the base tribe itself.
 */
export function vehicleTribeLooks(
  rows: readonly VehicleGraphics[],
  frames: DrawableFrames,
  options: VehicleLookOptions = {},
  base?: VehicleTribeLooks,
): VehicleTribeLooks {
  const looks: Record<number, VehicleLook> = {};
  for (const row of rows) {
    const look = vehicleLook(row, frames, options.ownerFamily, options.attackTicks?.(row));
    if (look === undefined) continue;
    const driven = withBaseDrives(look, base?.[row.vehicleType]);
    looks[row.vehicleType] =
      options.ships?.has(row.vehicleType) === true ? { ...driven, afloat: true } : driven;
  }
  return looks;
}

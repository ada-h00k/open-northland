import { Container, Mesh, MeshGeometry, Sprite } from 'pixi.js';
import {
  BLOOD_AIR_TICKS,
  type BloodDrop,
  type BloodMark,
  bloodDroplet,
  GROUND_SQUASH,
  newBloodDropPose,
  smoothUnit,
} from '../../data/effects/blood.js';
import type { BloodPalette } from '../../data/effects/blood-appearance.js';
import { screenDepth } from '../../data/scene/index.js';
import { GroundPlaces } from '../overlays/ground-places.js';
import { packedInQuads, worldBatched } from '../world-batch/batcher.js';
import type { SurfaceContact } from './surfaces.js';
import type { BloodTextures } from './textures.js';

/** A burst paints over the fighters of its ground point, by half a paint step. */
const BURST_DEPTH_EPS = 0.125;
/** Ticks a ground point keeps its nodes for the next burst: longer than a fighter's pause between blows. */
const BURST_KEEP_TICKS = 72;
/** The jet's life in sim ticks, within BLOOD_AIR_TICKS: it opens, holds a moment, then thins away. */
const JET_SPREAD_TICKS = 3;
const JET_HOLD_TICKS = 1.5;
const JET_THIN_TICKS = 8;
/** How much wider the jet gets while it thins, and how far of its height it sags. */
const JET_THIN_GROWTH = 0.45;
const JET_SAG = 0.25;
/** Above 1 the opacity drops fast first and lingers faint. */
const JET_FADE_POWER = 1.8;
const JET_ANCHOR_X = 0.1;
/** The jet takes another stain than the ground mark of the same seed. */
const JET_SEED_STEP = 3;
/** World px across a drop of size 1. */
const DROP_PX = 2;

const QUAD_FLOATS = 8;
const QUAD_VERTICES = 4;
const QUAD_INDICES = 6;
/** Drops a mesh's room grows by, so a later burst seldom needs a larger one. */
const DROP_ROOM_STEP = 4;

/** Where a burst stands, as the layer keeps it for the mark: the lifted ground point in world px, the
 *  ground row before the lift, and per drop the scenery that catches it. */
export interface BurstGround {
  readonly x: number;
  readonly y: number;
  readonly baseY: number;
  readonly contacts?: readonly (SurfaceContact | undefined)[];
}

interface Flight {
  readonly ground: BurstGround;
  /** The wound's height over the ground: where the jet opens and how far it falls. */
  readonly rise: number;
  readonly drops: readonly BloodDrop[];
}

function dropGeometry(room: number): MeshGeometry {
  const indices = new Uint32Array(room * QUAD_INDICES);
  for (let quad = 0; quad < room; quad++) {
    const v = quad * QUAD_VERTICES;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], quad * QUAD_INDICES);
  }
  const floats = room * QUAD_FLOATS;
  const geometry = new MeshGeometry({
    positions: new Float32Array(floats),
    uvs: new Float32Array(floats),
    indices,
  });
  geometry.batchMode = 'batch';
  return geometry;
}

/**
 * One burst's drops as one element of the world batch, written in world px. A drop out of the air is a
 * quad of no size: a sprite shown or hidden rebuilds its depth band.
 */
class DropMesh extends Mesh<MeshGeometry> {
  private palette: BloodPalette | undefined;

  constructor(private readonly textures: BloodTextures) {
    super({ geometry: dropGeometry(DROP_ROOM_STEP), texture: textures.atlas });
  }

  /** Take on a burst of `drops` drops. */
  dress(drops: number, palette: BloodPalette): void {
    const old = this.geometry;
    const grows = drops * QUAD_FLOATS > old.positions.length;
    if (grows) {
      this.geometry = dropGeometry(Math.ceil(drops / DROP_ROOM_STEP) * DROP_ROOM_STEP);
      old.destroy(true);
    }
    if (!grows && palette === this.palette) return;
    this.palette = palette;
    const { x0, y0, x1, y1, x2, y2, x3, y3 } = this.textures.droplet(palette).uvs;
    const uvs = this.geometry.uvs;
    for (let at = 0; at < uvs.length; at += QUAD_FLOATS) uvs.set([x0, y0, x1, y1, x2, y2, x3, y3], at);
  }

  /** Start the drops over, all of them hidden. */
  begin(): void {
    this.geometry.positions.fill(0);
  }

  /** Show drop `i` round `(x, y)`, `length` px long along the unit vector `(dirX, dirY)`. */
  place(i: number, x: number, y: number, dirX: number, dirY: number, length: number, width: number): void {
    const positions = this.geometry.positions;
    const alongX = (dirX * length) / 2;
    const alongY = (dirY * length) / 2;
    const acrossX = (-dirY * width) / 2;
    const acrossY = (dirX * width) / 2;
    const at = i * QUAD_FLOATS;
    positions[at] = x - alongX - acrossX;
    positions[at + 1] = y - alongY - acrossY;
    positions[at + 2] = x + alongX - acrossX;
    positions[at + 3] = y + alongY - acrossY;
    positions[at + 4] = x + alongX + acrossX;
    positions[at + 5] = y + alongY + acrossY;
    positions[at + 6] = x - alongX + acrossX;
    positions[at + 7] = y - alongY + acrossY;
  }

  end(): void {
    this.onViewUpdate();
  }

  override destroy(): void {
    const geometry = this.geometry;
    super.destroy();
    geometry.destroy(true);
  }
}

/** What one burst draws with: its jet, then its drops over it. */
class BurstNode extends Container {
  readonly jet = worldBatched(new Sprite());
  readonly drops: DropMesh;
  /** The mark it is dressed for; undefined while it hangs hidden. */
  mark: BloodMark | undefined;

  constructor(textures: BloodTextures) {
    super();
    this.jet.anchor.set(JET_ANCHOR_X, 0.5);
    this.drops = packedInQuads(worldBatched(new DropMesh(textures)));
    this.addChild(this.jet, this.drops);
  }
}

function hideBurst(node: BurstNode): void {
  node.mark = undefined;
  node.jet.scale.set(0);
  node.drops.begin();
  node.drops.end();
}

/** The airborne phase of the bursts, the only blood in the depth-sorted sprite layer. */
export class BloodAir {
  private readonly bursts: GroundPlaces<BloodMark, BurstNode>;
  private readonly flights = new Map<BloodMark, Flight>();
  private readonly pose = newBloodDropPose();

  constructor(
    spriteLayer: Container,
    private readonly textures: BloodTextures,
  ) {
    this.bursts = new GroundPlaces(spriteLayer, () => new BurstNode(textures), hideBurst, BURST_KEEP_TICKS);
  }

  has(mark: BloodMark): boolean {
    return this.flights.has(mark);
  }

  /** Send up `mark`'s burst, over the ones already in the air at its ground point. */
  raise(mark: BloodMark, ground: BurstGround, rise: number, drops: readonly BloodDrop[]): void {
    const depth = screenDepth(ground.x, ground.baseY, 'settler') + BURST_DEPTH_EPS;
    this.flights.set(mark, { ground, rise, drops });
    this.bursts.add(mark, depth, mark.spawnTick);
  }

  /** Drop every burst whose mark is not among `marks`. */
  keepOnly(marks: ReadonlySet<BloodMark>): void {
    for (const mark of this.flights.keys()) if (!marks.has(mark)) this.end(mark);
  }

  /** Draw the bursts at `time`, those whose ground is not `watched` hidden. */
  draw(time: number, watched: (mark: BloodMark) => boolean): void {
    for (const mark of this.flights.keys()) if (time - mark.spawnTick >= BLOOD_AIR_TICKS) this.end(mark);
    this.bursts.draw(time, (node, mark) => {
      const flight = this.flights.get(mark);
      if (flight === undefined) return;
      node.visible = watched(mark);
      if (node.mark !== mark) this.dress(node, mark, flight.drops.length);
      this.animate(node, mark, flight, time);
    });
  }

  clear(): void {
    this.bursts.clear();
    this.flights.clear();
  }

  private end(mark: BloodMark): void {
    this.bursts.remove(mark);
    this.flights.delete(mark);
  }

  private dress(node: BurstNode, mark: BloodMark, drops: number): void {
    node.mark = mark;
    node.jet.texture = this.textures.stain(mark.seed + JET_SEED_STEP, mark.palette);
    node.jet.rotation = Math.atan2(Math.sin(mark.heading) * GROUND_SQUASH, Math.cos(mark.heading));
    node.drops.dress(drops, mark.palette);
  }

  private animate(node: BurstNode, mark: BloodMark, { ground, rise, drops }: Flight, time: number): void {
    const { x, y, contacts } = ground;
    const age = time - mark.spawnTick;
    // The jet bursts open, then thins like mist: it keeps widening and sags a little while it fades,
    // fast at first with a long faint tail, so it never stands still and dims.
    const spread = smoothUnit(age / JET_SPREAD_TICKS);
    const thin = Math.max(0, Math.min(1, (age - JET_HOLD_TICKS) / JET_THIN_TICKS));
    const strength = (mark.profile === 'blunt' ? 0.5 : 0.85) * Math.sqrt(mark.amount * mark.volume);
    const widened = strength * (1 + JET_THIN_GROWTH * thin);
    const { jet } = node;
    jet.alpha = (1 - thin) ** JET_FADE_POWER;
    jet.position.set(x, y - rise * (1 - JET_SAG * thin * thin));
    jet.scale.set((0.25 + spread * 0.7) * widened, (0.23 + spread * 0.2) * widened);
    const pose = this.pose;
    node.drops.begin();
    for (let i = 0; i < drops.length; i++) {
      const drop = drops[i];
      if (drop === undefined) continue;
      bloodDroplet(drop, age, pose);
      const contact = contacts?.[i];
      if (!pose.visible || pose.landed || (contact !== undefined && age >= contact.age)) continue;
      const width = drop.size * DROP_PX;
      node.drops.place(i, x + pose.x, y + pose.y, pose.dirX, pose.dirY, width * pose.stretch, width);
    }
    node.drops.end();
  }
}

import { entitiesWith, entityById, type SimEvent, type WorldSnapshot } from '@open-northland/sim';
import { Container, Sprite, type Texture } from 'pixi.js';
import { frac } from '../../data/effects/index.js';
import { clamp01, easeOutCubic, lerp } from '../../data/math.js';
import { isVisible, type Viewport } from '../../data/projection/index.js';
import { SHADOW_DEPTH_EPS, SIGN_DEPTH_EPS, screenDepth } from '../../data/scene/index.js';
import type { ElevationField } from '../../data/terrain/index.js';
import type { DrawnGeometry, DrawnWalker } from '../sprite-pool/index.js';
import { worldBatched } from '../world-batch/batcher.js';
import { softLight } from './additive-light.js';
import { badgeAnchor, type DoorBadge } from './building-signs/door-badge.js';
import { SIGN_BAND_BOTTOM, SIGN_STEP } from './building-signs/sign-gfx.js';
import { retireUndrawn } from './retained-pool.js';
import { WalkerHits } from './walker-hits.js';

/**
 * The light of a temple's rites. A rite called down lets a shaft of light fall from the sky on its owner's temples, and
 * Divine Care a small one on the soldier it keeps alive. While a rite works, a faint halo stands behind everyone
 * it is for: the craftsmen of a golden age and the signs that stand for them while they work indoors, and each
 * soldier whose care is not spent. Our own effect. Extents in world px at zoom 1 and times in sim ticks,
 * authored by eye.
 */

/** A warm white: a deeper gold turns lime over grass. */
const SKY_LIGHT = 0xfff1cf;
const HALO_LIGHT = 0xffdf9a;

interface ShaftLook {
  readonly ticks: number;
  /** Ticks the light takes to come up. */
  readonly riseTicks: number;
  readonly alpha: number;
  readonly width: number;
  readonly height: number;
  /** The turns, in radians, of its fainter side rays from the middle one. */
  readonly sideRays: readonly number[];
  readonly motes: number;
}
const TEMPLE_SHAFT: ShaftLook = {
  ticks: 66,
  riseTicks: 9,
  alpha: 0.27,
  width: 250,
  height: 760,
  sideRays: [-0.11, 0.1],
  motes: 9,
};
const SOLDIER_SHAFT: ShaftLook = {
  ticks: 22,
  riseTicks: 2,
  alpha: 0.46,
  width: 58,
  height: 230,
  sideRays: [],
  motes: 3,
};
/** How far the light leans, in radians: it falls from the upper left, as the sun that casts the shadows. */
const SHAFT_LEAN = -0.34;
/** The width of a shaft over a house, as a share of the house's drawn width. */
const SHAFT_OF_HOUSE = 0.8;
/** The part of a shaft's life past which it fades. */
const SHAFT_FADES_AT = 0.55;
/** How a shaft's light wavers: by how much, and over how many ticks. */
const WAVER = 0.12;
const WAVER_TICKS = 13;
/** A side ray against the middle one. */
const SIDE_RAY_ALPHA = 0.55;
const SIDE_RAY_WIDTH = 0.5;
/** The width of a shaft in the sky, as a share of its width on the ground. */
const SHAFT_SKY_WIDTH = 0.6;
/** The share of a shaft's length, from the sky down, over which it comes up. */
const SHAFT_HEAD = 0.7;
/** The share of a shaft's length, at its foot, over which it dissolves. */
const SHAFT_FOOT = 0.16;
/** The light lying where the shaft falls: its height and strength against the shaft's width and light. */
const POOL_HEIGHT = 0.5;
const POOL_WIDTH = 1.25;
const POOL_ALPHA = 0.55;

const MOTE_RADIUS = 3;
const MOTE_ALPHA = 0.65;
/** The shares of a shaft's life its motes set out over, and each sinks for. */
const MOTE_SPREAD = 0.5;
const MOTE_LIFE = 0.45;
/** How far up the shaft a mote starts to sink, and the share of its width they keep to. */
const MOTE_DROP = 0.3;
const MOTE_SPAN = 0.8;

const HALO_WIDTH = 46;
const HALO_HEIGHT = 66;
const HALO_ABOVE_FEET = 19;
/** The halo behind a craftsman's sign at the door, and how far above the building's depth it lies: under the
 *  sign. */
const SIGN_HALO_WIDTH = 62;
const SIGN_HALO_HEIGHT = 54;
const SIGN_HALO_DEPTH = SIGN_DEPTH_EPS / 2;
const HALO_MIN_ALPHA = 0.3;
const HALO_MAX_ALPHA = 0.5;
const HALO_PERIOD_TICKS = 42;

/** How much of each light hides what it lies on rather than brightens it. */
const SHAFT_COVER = 0.55;
const HALO_COVER = 0.5;
const SHAFT_FRAME_WIDTH = 64;
const SHAFT_FRAME_HEIGHT = 256;
const DISC_FRAME_PX = 64;

/** The streams of the random numbers. */
const SEED_DELAY = 0;
const SEED_X = 1;
const SEED_STREAMS = 2;
const SEED_PHASE = 0;

interface Shaft {
  readonly spawnTick: number;
  readonly look: ShaftLook;
}

interface ShaftNode {
  readonly root: Container;
  readonly pool: Sprite;
  readonly ray: Sprite;
  readonly sideRays: readonly Sprite[];
  readonly motes: readonly Sprite[];
  readonly width: number;
}

/** The jobs a golden age serves in each building type that crafts. */
export type RiteCrafts = ReadonlyMap<number, ReadonlySet<number>>;

export interface RiteLightFrame {
  readonly snapshot: WorldSnapshot;
  /** The drawn humans on the map ground whose halos may show, off the pool's culled draw list. */
  readonly walkers: readonly DrawnWalker[];
  /** The door signs drawn, whose craftsmen's halos may show. */
  readonly badges: readonly DoorBadge[];
  readonly elevation?: ElevationField | undefined;
  readonly drawn: DrawnGeometry;
  readonly viewport: Viewport;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}

/** Whether `ref` holds one of the craftsmen's jobs at a workshop of one of `players`. */
function craftsFor(
  snapshot: WorldSnapshot,
  ref: number,
  crafts: RiteCrafts,
  players: ReadonlySet<number>,
): boolean {
  const comps = entityById(snapshot, ref)?.components;
  const player = (comps?.Owner as { player?: unknown } | undefined)?.player;
  if (typeof player !== 'number' || !players.has(player)) return false;
  const workplace = (comps?.JobAssignment as { workplace?: unknown } | undefined)?.workplace;
  if (typeof workplace !== 'number') return false;
  const house = entityById(snapshot, workplace)?.components.Building as
    | { buildingType?: unknown }
    | undefined;
  const jobs = typeof house?.buildingType === 'number' ? crafts.get(house.buildingType) : undefined;
  const job = (comps?.Settler as { jobType?: unknown } | undefined)?.jobType;
  return typeof job === 'number' && jobs?.has(job) === true;
}

/** The players whose golden age works at the snapshot's tick. */
function goldenAgePlayers(snapshot: WorldSnapshot): ReadonlySet<number> {
  const players = new Set<number>();
  for (const { components } of entitiesWith(snapshot, 'RunningRites')) {
    const { runs } = components.RunningRites as {
      runs: readonly { readonly player: number; readonly rite: string; readonly until: number }[];
    };
    for (const run of runs)
      if (run.rite === 'goldenAge' && run.until > snapshot.tick) players.add(run.player);
  }
  return players;
}

function isCared(snapshot: WorldSnapshot, ref: number): boolean {
  const care = entityById(snapshot, ref)?.components.DivineCare as { until?: unknown } | undefined;
  return typeof care?.until === 'number' && care.until > snapshot.tick;
}

export class RiteLightLayer {
  private readonly shafts = new Map<number, Shaft>();
  private readonly shaftNodes = new Map<number, ShaftNode>();
  private readonly halos = new Map<number, Sprite>();
  /** The halos behind door signs, by the settler each sign stands for. */
  private readonly signHalos = new Map<number, Sprite>();
  private readonly seen = new Set<number>();
  private crafts: RiteCrafts = new Map();
  private readonly blest = new WalkerHits((snapshot, ref) =>
    isCared(snapshot, ref) || craftsFor(snapshot, ref, this.crafts, this.ageOf(snapshot)) ? true : undefined,
  );
  private ageSnapshot: WorldSnapshot | undefined;
  private agePlayers: ReadonlySet<number> = new Set();
  private shaftTexture: Texture | undefined;
  private discTexture: Texture | undefined;

  /** Everything sits in the depth-sorted sprite layer, so what stands in front of a light covers it. */
  constructor(private readonly spriteLayer: Container) {}

  setCrafts(crafts: RiteCrafts): void {
    this.crafts = crafts;
    this.blest.forget();
  }

  ingest(events: readonly SimEvent[], tick: number): void {
    for (const ev of events) {
      if (ev.kind === 'riteCalled')
        for (const temple of ev.temples) this.shafts.set(temple, { spawnTick: tick, look: TEMPLE_SHAFT });
      if (ev.kind === 'savedByCare') this.shafts.set(ev.entity, { spawnTick: tick, look: SOLDIER_SHAFT });
    }
  }

  draw(frame: RiteLightFrame): void {
    this.drawShafts(frame);
    this.drawHalos(frame);
    this.drawSignHalos(frame);
  }

  destroy(): void {
    for (const node of this.shaftNodes.values()) destroyShaft(node);
    for (const halo of this.halos.values()) halo.destroy();
    for (const halo of this.signHalos.values()) halo.destroy();
    this.shafts.clear();
    this.shaftNodes.clear();
    this.halos.clear();
    this.signHalos.clear();
    this.shaftTexture?.destroy(true);
    this.discTexture?.destroy(true);
  }

  private ageOf(snapshot: WorldSnapshot): ReadonlySet<number> {
    if (snapshot !== this.ageSnapshot) {
      this.ageSnapshot = snapshot;
      this.agePlayers = goldenAgePlayers(snapshot);
    }
    return this.agePlayers;
  }

  private drawShafts({ drawn, viewport, renderTime }: RiteLightFrame): void {
    this.seen.clear();
    for (const [id, shaft] of this.shafts) {
      const age = renderTime - shaft.spawnTick;
      if (age >= shaft.look.ticks) {
        this.shafts.delete(id);
        continue;
      }
      const feet = drawn.anchorOf(id);
      const depth = drawn.depthOf?.(id);
      if (age < 0 || feet === undefined || depth === undefined) continue;
      if (!isVisible(viewport, feet.x, feet.y)) continue;
      const bounds = shaft.look === TEMPLE_SHAFT ? drawn.boundsOf(id) : undefined;
      // A house only remembered under the fog has no bounds, and its light would tell that it still stands.
      if (shaft.look === TEMPLE_SHAFT && bounds === undefined) continue;
      const node = this.shaftOf(id, shaft.look, bounds && (bounds.maxX - bounds.minX) * SHAFT_OF_HOUSE);
      // A house's light falls on its middle, a man's on his feet.
      const x = bounds === undefined ? feet.x : (bounds.minX + bounds.maxX) / 2;
      const y = bounds === undefined ? feet.y : lerp(bounds.maxY, bounds.minY, POOL_HEIGHT / 2);
      node.root.position.set(x, y);
      node.root.zIndex = depth + SHADOW_DEPTH_EPS;
      poseShaft(node, shaft.look, age, id ^ shaft.spawnTick);
      this.seen.add(id);
    }
    retireUndrawn(this.shaftNodes, this.seen, destroyShaft);
  }

  private drawHalos({ snapshot, walkers, drawn, viewport, renderTime }: RiteLightFrame): void {
    this.seen.clear();
    for (const { ref } of this.blest.of(snapshot, walkers)) {
      const feet = drawn.anchorOf(ref);
      const depth = drawn.depthOf?.(ref);
      if (feet === undefined || depth === undefined || !isVisible(viewport, feet.x, feet.y)) continue;
      const halo = this.haloOf(this.halos, ref, HALO_WIDTH, HALO_HEIGHT);
      halo.position.set(feet.x, feet.y - HALO_ABOVE_FEET);
      halo.zIndex = depth - SHADOW_DEPTH_EPS;
      halo.alpha = haloAlpha(renderTime, ref);
      this.seen.add(ref);
    }
    retireUndrawn(this.halos, this.seen, (halo) => halo.destroy());
  }

  private drawSignHalos({ snapshot, badges, elevation, viewport, renderTime }: RiteLightFrame): void {
    this.seen.clear();
    const players = this.ageOf(snapshot);
    for (const badge of players.size === 0 ? [] : badges) {
      if (badge.player === undefined || !players.has(badge.player)) continue;
      const anchor = badgeAnchor(badge, elevation);
      if (!isVisible(viewport, anchor.depthX, anchor.depthY)) continue;
      const depth = screenDepth(anchor.depthX, anchor.depthY, 'building') + SIGN_HALO_DEPTH;
      for (let row = 0; row < badge.rows.length; row++) {
        const settler = badge.rows[row]?.settler;
        if (settler === undefined || !craftsFor(snapshot, settler, this.crafts, players)) continue;
        const halo = this.haloOf(this.signHalos, settler, SIGN_HALO_WIDTH, SIGN_HALO_HEIGHT);
        halo.position.set(anchor.x, anchor.y - SIGN_BAND_BOTTOM - (row + 0.5) * SIGN_STEP);
        halo.zIndex = depth;
        halo.alpha = haloAlpha(renderTime, settler);
        this.seen.add(settler);
      }
    }
    retireUndrawn(this.signHalos, this.seen, (halo) => halo.destroy());
  }

  private shaftOf(id: number, look: ShaftLook, width = look.width): ShaftNode {
    let node = this.shaftNodes.get(id);
    if (node === undefined) {
      this.shaftTexture ??= softLight(SHAFT_FRAME_WIDTH, SHAFT_FRAME_HEIGHT, SHAFT_COVER, shaftStrength);
      const texture = this.shaftTexture;
      const root = new Container();
      const pool = this.disc(SKY_LIGHT, width * POOL_WIDTH, width * POOL_WIDTH * POOL_HEIGHT);
      const rayAt = (turn: number): Sprite => {
        const ray = worldBatched(new Sprite(texture));
        ray.anchor.set(0.5, 0);
        ray.tint = SKY_LIGHT;
        ray.rotation = turn;
        // The ray hangs from the sky and turns round the spot it falls on.
        ray.position.set(Math.sin(turn) * look.height, -Math.cos(turn) * look.height);
        return ray;
      };
      const ray = rayAt(SHAFT_LEAN);
      const sideRays = look.sideRays.map((turn) => rayAt(SHAFT_LEAN + turn));
      const motes = Array.from({ length: look.motes }, () =>
        this.disc(SKY_LIGHT, 2 * MOTE_RADIUS, 2 * MOTE_RADIUS),
      );
      root.addChild(pool, ...sideRays, ray, ...motes);
      this.spriteLayer.addChild(root);
      node = { root, pool, ray, sideRays, motes, width };
      this.shaftNodes.set(id, node);
    }
    return node;
  }

  private haloOf(halos: Map<number, Sprite>, ref: number, width: number, height: number): Sprite {
    let halo = halos.get(ref);
    if (halo === undefined) {
      halo = this.disc(HALO_LIGHT, width, height);
      this.spriteLayer.addChild(halo);
      halos.set(ref, halo);
    }
    return halo;
  }

  private disc(tint: number, width: number, height: number): Sprite {
    this.discTexture ??= softLight(DISC_FRAME_PX, DISC_FRAME_PX, HALO_COVER, (across, down) =>
      clamp01(1 - Math.hypot(across, 2 * down - 1)),
    );
    const disc = worldBatched(new Sprite(this.discTexture));
    disc.anchor.set(0.5);
    disc.tint = tint;
    disc.scale.set(width / DISC_FRAME_PX, height / DISC_FRAME_PX);
    return disc;
  }
}

/** How wide a shaft stands as its light comes up, as a share of its width. */
const SHAFT_OPENS_FROM = 0.45;

const smooth = (share: number): number => share * share * (3 - 2 * share);

/** A halo's strength for the body `seed`: a slow swell, out of step with its neighbours'. */
function haloAlpha(renderTime: number, seed: number): number {
  const turn = (renderTime / HALO_PERIOD_TICKS + frac(seed, SEED_PHASE)) * Math.PI * 2;
  return lerp(HALO_MIN_ALPHA, HALO_MAX_ALPHA, (1 + Math.sin(turn)) / 2);
}

/** The light of a shaft: narrow and faint in the sky, wide and strong toward the ground, soft at its sides. */
function shaftStrength(across: number, down: number): number {
  const side = clamp01(1 - Math.abs(across) / lerp(SHAFT_SKY_WIDTH, 1, down));
  const foot = clamp01((1 - down) / SHAFT_FOOT);
  return smooth(side) * smooth(clamp01(down / SHAFT_HEAD)) * smooth(foot);
}

function poseShaft(node: ShaftNode, look: ShaftLook, age: number, seed: number): void {
  const spent = age / look.ticks;
  const risen = easeOutCubic(clamp01(age / look.riseTicks));
  const fade = clamp01((1 - spent) / (1 - SHAFT_FADES_AT));
  const waver = 1 - WAVER * (1 + Math.sin((age / WAVER_TICKS) * Math.PI * 2)) * 0.5;
  const light = look.alpha * risen * fade * waver;
  const width = node.width * lerp(SHAFT_OPENS_FROM, 1, risen);
  const length = look.height / SHAFT_FRAME_HEIGHT;
  node.ray.scale.set(width / SHAFT_FRAME_WIDTH, length);
  node.ray.alpha = light;
  for (const ray of node.sideRays) {
    ray.scale.set((width * SIDE_RAY_WIDTH) / SHAFT_FRAME_WIDTH, length);
    ray.alpha = light * SIDE_RAY_ALPHA;
  }
  node.pool.alpha = light * POOL_ALPHA;
  for (let i = 0; i < node.motes.length; i++) {
    const mote = node.motes[i];
    if (mote === undefined) continue;
    const stream = i * SEED_STREAMS;
    const life = (spent - frac(seed, stream + SEED_DELAY) * MOTE_SPREAD) / MOTE_LIFE;
    // Alpha, not visibility, hides a mote: a visibility change rebuilds the layer's draw instructions.
    mote.alpha = life <= 0 || life >= 1 ? 0 : MOTE_ALPHA * Math.sin(Math.PI * life);
    const up = look.height * MOTE_DROP * (1 - clamp01(life));
    mote.position.set(
      (frac(seed, stream + SEED_X) - 0.5) * node.width * MOTE_SPAN + Math.sin(SHAFT_LEAN) * up,
      -Math.cos(SHAFT_LEAN) * up,
    );
  }
}

function destroyShaft(node: ShaftNode): void {
  node.root.destroy({ children: true });
}

import { entityById, type SimEvent, type WorldSnapshot } from '@open-northland/sim';
import { type Container, Sprite } from 'pixi.js';
import { aabbIntersects, ONE, tileToScreen, type Viewport } from '../../data/projection/index.js';
import { SIGN_DEPTH_EPS, screenDepth } from '../../data/scene/index.js';
import { type ParticleRef, particleFrame } from '../../data/sprites/index.js';
import { type ElevationField, terrainLiftAt } from '../../data/terrain/index.js';
import type { DrawnGeometry } from '../sprite-pool/index.js';
import { layeredLayerFor } from '../sprite-pool/layers/layered.js';
import type { SpriteSheet } from '../textures/sprite-sheet.js';
import type { TextureCache } from '../textures/texture-cache.js';
import { worldBatched } from '../world-batch/batcher.js';
import type { DoorBadge } from './building-signs/door-badge.js';
import { retireUndrawn } from './retained-pool.js';

/** `give_birth` has the stork at 160 and birth at 235 in `atomicanimations.ini`.
 * The sim still compresses that sequence into MakingLove; align the flight's delivery with its birth.
 * One authored frame per tick and the house base anchor are presentation approximations. */
const STORK_BIRTH_FRAME = 75;

/** `MakingLove` as a snapshot carries it: `startedAt` anchors a running session's ticks, else `elapsed`
 *  holds them. */
interface LoveClock {
  readonly elapsed: number;
  readonly startedAt?: number;
  readonly duration: number;
}
interface Flight {
  readonly home: number;
  readonly start: number;
  delivered: boolean;
}
interface FamilyFrame {
  readonly snapshot: WorldSnapshot;
  readonly drawn: DrawnGeometry;
  readonly doorBadges: readonly DoorBadge[];
  readonly elevation: ElevationField;
  readonly viewport: Viewport;
  readonly renderTime: number;
}

/** Authored heart plume, one a home, and a complete stork flight for every couple, including the departure
 * after delivery. Only visible homes and the bounded set of live flights are visited; no settler/world scan. */
export class FamilyEffectsLayer {
  private readonly nodes = new Map<string, Sprite>();
  private readonly seen = new Set<string>();
  private readonly visibleHomes = new Set<number>();
  /** By the mother, or by the newborn for a flight only its birth told of. */
  private readonly flights = new Map<number, Flight>();
  private readonly births = new Map<number, number>();

  constructor(
    private readonly spriteLayer: Container,
    private readonly textures: TextureCache,
    private readonly sheet: SpriteSheet | undefined,
  ) {}

  ingest(events: readonly SimEvent[], tick: number): void {
    if (this.sheet?.bindings.familyEffects?.stork === undefined) return;
    for (const ev of events) {
      if (ev.kind === 'settlerBorn') this.births.set(ev.entity, tick);
    }
  }

  draw(frame: FamilyFrame): void {
    this.seen.clear();
    this.visibleHomes.clear();
    for (const badge of frame.doorBadges) this.visibleHomes.add(badge.id);
    const binding = this.sheet?.bindings.familyEffects;
    if (binding !== undefined) {
      for (const badge of frame.doorBadges) {
        if (badge.lovingWives === undefined || frame.drawn.anchorOf(badge.id) === undefined) continue;
        // The plume follows the couple longest at it, so another one joining never restarts it.
        let longest: number | undefined;
        for (const wife of badge.lovingWives) {
          const love = entityById(frame.snapshot, wife)?.components.MakingLove as LoveClock | undefined;
          if (love === undefined) continue;
          const worked = love.startedAt === undefined ? love.elapsed : frame.snapshot.tick - love.startedAt;
          longest = Math.max(longest ?? worked, worked);
          const untilBirth = love.duration - worked;
          if (binding.stork === undefined || untilBirth > STORK_BIRTH_FRAME) continue;
          const start = frame.snapshot.tick + untilBirth - STORK_BIRTH_FRAME;
          if (this.flights.get(wife)?.start !== start)
            this.flights.set(wife, { home: badge.id, start, delivered: false });
        }
        if (binding.hearts !== undefined && longest !== undefined) {
          const elapsed = longest + frame.renderTime - frame.snapshot.tick;
          this.place(`hearts:${badge.id}`, badge.id, binding.hearts, elapsed, frame);
        }
      }
      // A frame may batch past the approach. Birth events recover that flight without replaying arrival.
      for (const [baby, tick] of this.births) {
        const residence = entityById(frame.snapshot, baby)?.components.Residence as
          | { home: number }
          | undefined;
        if (residence === undefined) continue;
        const flight = this.flightBringing(frame.snapshot, baby);
        if (flight !== undefined) flight.delivered = true;
        else
          this.flights.set(baby, {
            home: residence.home,
            start: tick - STORK_BIRTH_FRAME,
            delivered: true,
          });
      }
      if (binding.stork !== undefined) this.drawFlights(frame, binding.stork);
    }
    this.births.clear();
    retireUndrawn(this.nodes, this.seen, (node) => node.destroy());
  }

  /** The flight whose mother bore `baby`. */
  private flightBringing(snapshot: WorldSnapshot, baby: number): Flight | undefined {
    for (const [mother, flight] of this.flights) {
      const marriage = entityById(snapshot, mother)?.components.Marriage as
        | { child: number | null }
        | undefined;
      if (marriage?.child === baby) return flight;
    }
    return undefined;
  }

  private drawFlights(frame: FamilyFrame, stork: ParticleRef): void {
    for (const [id, flight] of this.flights) {
      const { home, start, delivered } = flight;
      const age = frame.renderTime - start;
      if (
        entityById(frame.snapshot, home) === undefined ||
        particleFrame(stork, age) === undefined ||
        (!delivered && entityById(frame.snapshot, id)?.components.MakingLove === undefined)
      ) {
        this.flights.delete(id);
        continue;
      }
      if (this.visibleHomes.has(home) && frame.drawn.anchorOf(home) !== undefined)
        this.place(`stork:${id}`, home, stork, age, frame);
    }
  }

  private place(key: string, home: number, ref: ParticleRef, age: number, frame: FamilyFrame): void {
    const bob = particleFrame(ref, age);
    const sheet = this.sheet;
    const position = entityById(frame.snapshot, home)?.components.Position as
      | { x: number; y: number }
      | undefined;
    if (bob === undefined || sheet === undefined || position === undefined) return;
    const resolved = layeredLayerFor(sheet, 'projectile', { layer: ref.layer, bob });
    if (resolved === null) return;
    const tileX = position.x / ONE;
    const tileY = position.y / ONE;
    const base = tileToScreen(tileX, tileY);
    const { scale, frame: cell } = resolved;
    // Stork offsets already contain its whole approach and departure: never centre each cropped frame.
    const x = base.x + cell.offsetX * scale;
    const y = base.y - terrainLiftAt(frame.elevation, tileX, tileY) + cell.offsetY * scale;
    if (
      !aabbIntersects(frame.viewport, {
        minX: x,
        minY: y,
        maxX: x + cell.width * scale,
        maxY: y + cell.height * scale,
      })
    )
      return;
    let node = this.nodes.get(key);
    if (node === undefined) {
      node = worldBatched(new Sprite());
      this.spriteLayer.addChild(node);
      this.nodes.set(key, node);
    }
    node.texture = this.textures.get(resolved.source, cell);
    node.scale.set(scale);
    node.position.set(x, y);
    node.zIndex = screenDepth(base.x, base.y, 'building') + SIGN_DEPTH_EPS;
    this.seen.add(key);
  }

  destroy(): void {
    for (const node of this.nodes.values()) node.destroy();
    this.nodes.clear();
    this.flights.clear();
    this.births.clear();
  }
}

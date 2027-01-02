import { TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import {
  type Container,
  Geometry,
  RenderContainer,
  RenderTexture,
  Shader,
  State,
  Texture,
  type TextureSource,
  UniformGroup,
  WebGLRenderer,
} from 'pixi.js';
import { isVisible, type Viewport } from '../../../data/projection/index.js';
import { buildSpriteScene, type DrawItem } from '../../../data/scene/index.js';
import type { ElevationField } from '../../../data/terrain/index.js';
import { isIndexedSource } from '../../pixel-art/registry.js';
import { glProgramFor } from '../../shaders/program-source.js';
import { type ResolvedLayer, resolveLayers } from '../../sprite-pool/index.js';
import { type SpriteSheet, settlerLookupsOf } from '../../textures/sprite-sheet.js';
import { retireUndrawn } from '../retained-pool.js';
import { crowdShares } from './glimpse-crowd.js';
import { GLIMPSE_MARGIN_PX, GLIMPSE_SOURCE } from './glimpse-shader.js';

export interface GlimpseFrame {
  readonly snapshot: WorldSnapshot;
  /** The people hidden from the viewer. The sprite pool withholds them, so nothing picks them, marks
   *  them or casts their shadow. Pass a new set on every change. */
  readonly hidden: ReadonlySet<number>;
  readonly elevation: ElevationField;
  readonly viewport: Viewport;
  readonly fogVisible?: ((x: number, y: number) => boolean) | undefined;
  /** Interpolated render clock (`tick + alpha`), so a pause holds the light still. */
  readonly renderTime: number;
}

/** Radians one man's light runs ahead of the next by entity id, so neighbours do not waver as one. */
const PHASE_STEP = 2.4;
const QUAD = { corners: [0, 0, 1, 0, 1, 1, 0, 1], indices: [0, 1, 2, 0, 2, 3] } as const;
/** The copy of what lies behind a man grows in steps of this many pixels a side. */
const COPY_STEP_PX = 64;
/** The bind group slot of the renderer's global uniforms. */
const GLOBAL_UNIFORMS_GROUP = 100;

/** A part of a man: its page, its frame there and its place (see {@link GLIMPSE_SOURCE}). */
interface Part {
  readonly source: TextureSource;
  readonly frame: readonly [number, number, number, number];
  readonly place: readonly [number, number, number, number];
}

const NO_PART: Part = { source: Texture.EMPTY.source, frame: [0, 0, 0, 0], place: [0, 0, 1, 0] };

interface Glimpse {
  readonly node: RenderContainer;
  x: number;
  y: number;
  phase: number;
  seconds: number;
  /** The share of the bend the crowd round him leaves him ({@link crowdShares}). */
  share: number;
  body: Part;
  head: Part;
  /** The quad from the feet: corner and size, world px. */
  box: readonly [number, number, number, number];
}

/**
 * The bent light over each man hidden from the viewer ({@link GLIMPSE_SOURCE}), in the depth-sorted sprite
 * layer, so whoever stands before him covers it. Each man costs a copy of the few pixels behind him and one
 * quad.
 */
export class GlimpseLayer {
  private readonly glimpses = new Map<number, Glimpse>();
  private readonly seen = new Set<number>();
  private items: readonly DrawItem[] = [];
  private shares: readonly number[] = [];
  private itemsOf: { readonly snapshot: WorldSnapshot; readonly hidden: ReadonlySet<number> } | undefined;
  private readonly geometry = new Geometry({
    attributes: { aPosition: { buffer: new Float32Array(QUAD.corners), format: 'float32x2' } },
    indexBuffer: new Uint32Array(QUAD.indices),
  });
  private readonly state = State.for2d();
  private readonly uniforms = new UniformGroup({
    uFeet: { value: new Float32Array(2), type: 'vec2<f32>' },
    uBox: { value: new Float32Array(4), type: 'vec4<f32>' },
    uBehindRect: { value: new Float32Array(4), type: 'vec4<f32>' },
    uPxPerWorld: { value: new Float32Array(2), type: 'vec2<f32>' },
    uBodyFrame: { value: new Float32Array(4), type: 'vec4<f32>' },
    uBodyPlace: { value: new Float32Array(4), type: 'vec4<f32>' },
    uHeadFrame: { value: new Float32Array(4), type: 'vec4<f32>' },
    uHeadPlace: { value: new Float32Array(4), type: 'vec4<f32>' },
    uClock: { value: new Float32Array(3), type: 'vec3<f32>' },
  });
  private shader: Shader | undefined;
  private behind: RenderTexture | undefined;

  constructor(
    private readonly spriteLayer: Container,
    private readonly sheet: SpriteSheet | undefined,
  ) {}

  draw(frame: GlimpseFrame): void {
    if (frame.hidden.size === 0 && this.glimpses.size === 0) return;
    this.seen.clear();
    for (const [index, item] of this.itemsIn(frame).entries()) {
      const y = item.y - (item.lift ?? 0);
      if (!isVisible(frame.viewport, item.x, y)) continue;
      const [body, head] = (resolveLayers(this.sheet, item, frame.snapshot.tick) ?? [])
        .filter(isFigure)
        .map(partOf);
      if (body === undefined) continue;
      const glimpse = this.glimpseOf(item.ref);
      glimpse.x = item.x;
      glimpse.y = y;
      glimpse.seconds = frame.renderTime / TICKS_PER_SECOND;
      glimpse.share = this.shares[index] ?? 1;
      glimpse.body = body;
      glimpse.head = head ?? NO_PART;
      glimpse.box = boxOf(head === undefined ? [body] : [body, head]);
      glimpse.node.zIndex = item.depth;
      this.seen.add(item.ref);
    }
    retireUndrawn(this.glimpses, this.seen, retire);
  }

  private itemsIn({ snapshot, hidden, elevation, fogVisible }: GlimpseFrame): readonly DrawItem[] {
    if (this.itemsOf?.snapshot === snapshot && this.itemsOf.hidden === hidden) return this.items;
    this.itemsOf = { snapshot, hidden };
    this.items =
      hidden.size === 0
        ? []
        : buildSpriteScene(snapshot, {
            onlyRefs: hidden,
            elevation,
            fogVisible,
            ...settlerLookupsOf(this.sheet),
          });
    this.shares = crowdShares(this.items);
    return this.items;
  }

  private glimpseOf(ref: number): Glimpse {
    const held = this.glimpses.get(ref);
    if (held !== undefined) return held;
    const node = new RenderContainer((renderer) => {
      if (renderer instanceof WebGLRenderer) this.bend(renderer, glimpse);
    });
    const glimpse: Glimpse = {
      node,
      x: 0,
      y: 0,
      phase: ref * PHASE_STEP,
      seconds: 0,
      share: 1,
      body: NO_PART,
      head: NO_PART,
      box: [0, 0, 0, 0],
    };
    this.spriteLayer.addChild(node);
    this.glimpses.set(ref, glimpse);
    return glimpse;
  }

  /** Copy what the target holds under the man and draw it back bent. */
  private bend(renderer: WebGLRenderer, glimpse: Glimpse): void {
    const { x, y, box } = glimpse;
    const targets = renderer.renderTarget;
    const { viewport } = targets;
    const { projectionMatrix: projection, worldTransformMatrix: camera } =
      renderer.globalUniforms.globalUniformData;
    // World px to target px: the camera and the projection scale and move, and never turn.
    const scaleX = ((projection.a * camera.a) / 2) * viewport.width;
    const scaleY = ((projection.d * camera.d) / 2) * viewport.height;
    const moveX = viewport.x + ((projection.a * camera.tx + projection.tx + 1) / 2) * viewport.width;
    const moveY = viewport.y + ((projection.d * camera.ty + projection.ty + 1) / 2) * viewport.height;
    const left = (x + box[0]) * scaleX + moveX;
    const right = left + box[2] * scaleX;
    const top = (y + box[1]) * scaleY + moveY;
    const bottom = top + box[3] * scaleY;
    const x0 = Math.max(viewport.x, Math.floor(Math.min(left, right)));
    const x1 = Math.min(viewport.x + viewport.width, Math.ceil(Math.max(left, right)));
    const y0 = Math.max(viewport.y, Math.floor(Math.min(top, bottom)));
    const y1 = Math.min(viewport.y + viewport.height, Math.ceil(Math.max(top, bottom)));
    if (x1 <= x0 || y1 <= y0) return;
    const behind = this.behindOf(x1 - x0, y1 - y0);
    // A blit and the way back through Pixi, as the shore waves' ground lift copies its ground.
    const { gl } = renderer;
    const drawn = targets.getGpuRenderTarget(targets.renderTarget);
    const copy = targets.getGpuRenderTarget(targets.getRenderTarget(behind));
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawn.resolveTargetFramebuffer ?? null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copy.framebuffer);
    gl.blitFramebuffer(x0, y0, x1, y1, 0, 0, x1 - x0, y1 - y0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.framebuffer ?? null);
    targets.adaptor.bindFramebuffer(drawn.framebuffer ?? null);
    const shader = this.shaderOver(behind.source);
    const values = this.uniforms.uniforms as Record<string, Float32Array>;
    values.uFeet?.set([x, y]);
    values.uBox?.set(box);
    values.uBehindRect?.set([x0, y0, x1 - x0, y1 - y0]);
    values.uPxPerWorld?.set([scaleX, scaleY]);
    values.uBodyFrame?.set(glimpse.body.frame);
    values.uBodyPlace?.set(glimpse.body.place);
    values.uHeadFrame?.set(glimpse.head.frame);
    values.uHeadPlace?.set(glimpse.head.place);
    values.uClock?.set([glimpse.seconds, glimpse.phase, glimpse.share]);
    this.uniforms.update();
    shader.resources.uBody = glimpse.body.source;
    shader.resources.uHead = glimpse.head.source;
    shader.groups[GLOBAL_UNIFORMS_GROUP] = renderer.globalUniforms.bindGroup;
    renderer.encoder.draw({ geometry: this.geometry, shader, state: this.state });
  }

  private shaderOver(behind: TextureSource): Shader {
    this.shader ??= new Shader({
      glProgram: glProgramFor(GLIMPSE_SOURCE),
      resources: { glimpse: this.uniforms, uBody: behind, uHead: behind, uBehind: behind },
    });
    this.shader.resources.uBehind = behind;
    return this.shader;
  }

  private behindOf(width: number, height: number): RenderTexture {
    const held = this.behind;
    if (held !== undefined && held.source.pixelWidth >= width && held.source.pixelHeight >= height)
      return held;
    const step = (px: number, have: number): number =>
      Math.max(have, Math.ceil(px / COPY_STEP_PX) * COPY_STEP_PX);
    const next = RenderTexture.create({
      width: step(width, held?.source.pixelWidth ?? 0),
      height: step(height, held?.source.pixelHeight ?? 0),
      resolution: 1,
      antialias: false,
    });
    next.source.scaleMode = 'linear';
    // The shader lets go of the old copy before it is destroyed.
    if (this.shader !== undefined) this.shader.resources.uBehind = next.source;
    held?.destroy(true);
    this.behind = next;
    return next;
  }

  destroy(): void {
    for (const glimpse of this.glimpses.values()) retire(glimpse);
    this.glimpses.clear();
    this.shader?.destroy();
    this.behind?.destroy(true);
    this.geometry.destroy(true);
  }
}

/** The man himself: neither his shadow nor the glow round a hero. */
const isFigure = (layer: ResolvedLayer): boolean =>
  layer.shadow !== true && layer.castReplaced !== true && layer.glow === undefined;

function partOf({ source, frame, scale, dx = 0, dy = 0 }: ResolvedLayer): Part {
  return {
    source,
    frame: [frame.x, frame.y, frame.width, frame.height],
    place: [frame.offsetX * scale + dx, frame.offsetY * scale + dy, scale, isIndexedSource(source) ? 1 : 0],
  };
}

function boxOf(parts: readonly Part[]): readonly [number, number, number, number] {
  const left = Math.min(...parts.map(({ place }) => place[0])) - GLIMPSE_MARGIN_PX;
  const top = Math.min(...parts.map(({ place }) => place[1])) - GLIMPSE_MARGIN_PX;
  const right = Math.max(...parts.map(({ place, frame }) => place[0] + frame[2] * place[2]));
  const bottom = Math.max(...parts.map(({ place, frame }) => place[1] + frame[3] * place[2]));
  return [left, top, right + GLIMPSE_MARGIN_PX - left, bottom + GLIMPSE_MARGIN_PX - top];
}

function retire({ node }: Glimpse): void {
  node.destroy();
}

import { type Container, Texture } from 'pixi.js';
import { flameFrame, frac } from '../../../data/effects/index.js';
import { LightSiteList } from '../../../data/lighting/light-sites.js';
import {
  type DamageEffectTextures,
  FIRE_FRAMES,
  FIRE_VARIANTS,
} from '../../building-damage/effect-textures.js';
import { EmberDots, type FireSource, FireSprites } from './fire-sprites.js';

/** A flame draws in front of the shot or body it burns on at the same ground point. */
export const FLAME_DEPTH_EPS = 0.01;

export const FIRE_CORE = 0xfff2b0;
export const FIRE_GLOW = 0xff8a2a;
export const GLOW_ALPHA = 0.4;
export const PUFF_ALPHA = 0.5;
export const PUFF_TINT = 0x6a6058;
export const EMBER_ALPHA = 0.85;
export const EMBER_BRIGHT = 0xffc65a;
const EMBER_DARK = 0xe0662a;

/** Where the flame art's foot sits in its tile, as the damage pass anchors it. */
const FLAME_ANCHOR_Y = 0.91;
const FLAME_ALPHA = 0.95;
/** Lights handed to the night pass in one frame, a bound on what a siege can cost. */
const MAX_LIGHTS = 40;
/** Arrows are drawn first and stop here, so the fires and fireballs after them keep a share. */
const MAX_ARROW_LIGHTS = 28;

/** How a sprite of a fire's own art stands: the point of its height set on its place, and the share of its
 *  daylight colours it keeps at night. */
export interface SheetStand {
  readonly footY: number;
  readonly nightLit: number;
}

/**
 * Paints one frame's fire: flames and smoke at a point (world px) and a depth in the depth-sorted sprite
 * layer, embers, sparks and arrow heads, dots of a few pixels, over every sprite in {@link embers}, and the
 * lights they cast. Flames and smoke draw through the world batcher from the damage pass's one flame atlas,
 * so a frame's fire costs no draw call of its own. Sprites are kept, so a frame makes one only when a kind of
 * fire shows more than ever before.
 */
export class FireBrush {
  private readonly flames: FireSprites;
  private readonly puffs: FireSprites;
  private readonly dots = new EmberDots();
  /** What lit the ground in the last drawn frame, for the light pass of the next one. */
  private readonly lights = new LightSiteList();
  private art: DamageEffectTextures | undefined;
  private renderTime = 0;

  constructor(
    parent: Container,
    private readonly loadArt: (() => DamageEffectTextures) | undefined,
  ) {
    this.flames = new FireSprites(parent, 0.5, FLAME_ANCHOR_Y);
    this.puffs = new FireSprites(parent, 0.5, 0.5);
  }

  /** The dots' layer, for the painter's order over the sprites. */
  get embers(): Container {
    return this.dots.container;
  }

  begin(renderTime: number): void {
    this.renderTime = renderTime;
    this.flames.begin();
    this.dots.begin();
    this.puffs.begin();
    this.lights.clear();
  }

  end(): void {
    this.flames.end();
    this.dots.end();
    this.puffs.end();
  }

  /** Whether there is art to paint with. Asking makes the art, so ask only once something burns. */
  ready(): boolean {
    this.art = this.loadArt?.();
    return this.art !== undefined && this.art.flames.length > 0;
  }

  /** The flames and smoke painted from now on belong to `id`'s fire of `kind`. */
  source(kind: FireSource, id: number): void {
    this.flames.from(kind, id);
    this.puffs.from(kind, id);
  }

  /** One flame with its foot at the point; `widen` stretches it sideways and `lean` tilts it, radians. */
  flame(
    seed: number,
    x: number,
    y: number,
    depth: number,
    scale: number,
    alpha: number,
    widen = 1,
    lean = 0,
  ): void {
    if (alpha <= 0 || scale <= 0) return;
    const variant = Math.floor(frac(seed, 1) * FIRE_VARIANTS);
    const frame = variant * FIRE_FRAMES + flameFrame(seed, this.renderTime, FIRE_FRAMES);
    const sprite = this.flames.next();
    sprite.texture = this.art?.flames[frame] ?? Texture.EMPTY;
    sprite.position.set(x, y);
    sprite.scale.set((frac(seed, 2) < 0.5 ? -scale : scale) * widen, scale);
    sprite.rotation = lean;
    sprite.alpha = alpha * FLAME_ALPHA;
    sprite.zIndex = depth;
  }

  /** One soft round blot of the smoke art: smoke in a dark tint, a glow in a fiery one. */
  puff(pick: number, x: number, y: number, depth: number, scale: number, alpha: number, tint: number): void {
    const smoke = this.art?.smoke;
    if (alpha <= 0 || scale <= 0 || smoke === undefined || smoke.length === 0) return;
    const puff = this.puffs.next();
    puff.texture = smoke[Math.abs(pick) % smoke.length] ?? Texture.EMPTY;
    puff.position.set(x, y);
    puff.scale.set(scale);
    puff.alpha = alpha;
    puff.tint = tint;
    puff.zIndex = depth;
  }

  /** One sprite of a fire's own art; `lean` slants it about its foot, radians, to the left when positive. */
  sheetSprite(
    texture: Texture,
    { footY, nightLit }: SheetStand,
    x: number,
    y: number,
    depth: number,
    scaleX: number,
    scaleY: number,
    alpha: number,
    lean = 0,
  ): void {
    if (alpha <= 0) return;
    const sprite = this.flames.next();
    sprite.texture = texture;
    sprite.anchor.set(0.5, footY);
    sprite.position.set(x, y);
    sprite.scale.set(scaleX, scaleY);
    sprite.skew.set(lean, 0);
    sprite.nightLit = nightLit;
    sprite.alpha = alpha;
    sprite.zIndex = depth;
  }

  dot(x: number, y: number, size: number, alpha: number, tint: number): void {
    if (alpha <= 0) return;
    const dot = this.dots.next();
    dot.position.set(x, y);
    dot.scale.set(size / Texture.WHITE.width);
    dot.alpha = alpha;
    dot.tint = tint;
  }

  /** Ember `i` of a run, bright and dark ones by turns. */
  ember(i: number, x: number, y: number, size: number, alpha: number): void {
    this.dot(x, y, size, alpha, i % 2 === 0 ? EMBER_BRIGHT : EMBER_DARK);
  }

  light(kind: 'fire' | 'burningArrow', seed: number, x: number, y: number): void {
    const room = kind === 'burningArrow' ? MAX_ARROW_LIGHTS : MAX_LIGHTS;
    if (this.lights.sites.length < room) this.lights.push(kind, seed, x, y);
  }

  /** Append what burned in the last painted frame. */
  collectLights(out: LightSiteList): void {
    for (const { kind, seed, x, y } of this.lights.sites) out.push(kind, seed, x, y);
  }

  destroy(): void {
    this.flames.destroy();
    this.dots.destroy();
    this.puffs.destroy();
  }
}

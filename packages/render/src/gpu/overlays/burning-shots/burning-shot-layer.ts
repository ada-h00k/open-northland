import type { SimEvent } from '@open-northland/sim';
import type { Container } from 'pixi.js';
import type { LightSiteList } from '../../../data/lighting/light-sites.js';
import type { DamageEffectTextures } from '../../building-damage/effect-textures.js';
import { BodyFireArt } from './body-fire-art.js';
import { BurningBodies } from './burning-bodies.js';
import { FireBrush } from './fire-brush.js';
import { FlyingFire } from './flying-fire.js';
import type { BurningShotFrame } from './frame.js';
import { LandedFire } from './landed-fire.js';

/**
 * The fire of a fight. What a burning shot shows beyond the shot itself: the flame an arrow and a stone carry
 * and the embers behind them, the fireball a burning stone bursts into, the fire it leaves on the ground while
 * the sim's `GroundFire` burns, and the flame an arrow leaves where it lands; and the fire on bodies set
 * alight (`Ablaze`). All of it Open Northland's own.
 */
export class BurningShotLayer {
  private readonly brush: FireBrush;
  private readonly flying: FlyingFire;
  private readonly landed: LandedFire;
  private readonly bodies: BurningBodies;

  constructor(
    spriteLayer: Container,
    /** The shared smoke and fire art, asked for only once something burns; without it nothing draws. */
    art: (() => DamageEffectTextures) | undefined,
    bodyArt: BodyFireArt = new BodyFireArt(),
  ) {
    this.brush = new FireBrush(spriteLayer, art);
    this.flying = new FlyingFire(this.brush);
    this.landed = new LandedFire(this.brush);
    this.bodies = new BurningBodies(this.brush, bodyArt);
  }

  /** The layer of the embers, sparks and arrow heads, for the painter's order over the sprites. */
  get embers(): Container {
    return this.brush.embers;
  }

  /** Take in the burning shots that came down this frame. */
  ingest(events: readonly SimEvent[], tick: number): void {
    this.landed.ingest(events, tick);
  }

  draw(frame: BurningShotFrame): void {
    this.brush.begin(frame.renderTime);
    this.landed.retireSpent(frame.renderTime);
    this.flying.sync(frame);
    const { snapshot } = frame;
    const shots = (this.flying.burns() || this.landed.burns(snapshot)) && this.brush.ready();
    if (shots) this.flying.draw(frame);
    this.bodies.draw(frame);
    if (shots) this.landed.draw(frame);
    this.brush.end();
  }

  /** Hand the night's light pass what burned in the last drawn frame. */
  collectLights(out: LightSiteList): void {
    this.brush.collectLights(out);
  }

  destroy(): void {
    this.brush.destroy();
    this.flying.destroy();
    this.bodies.destroy();
  }
}

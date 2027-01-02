import type { EntitySnapshot, SimEvent, WorldSnapshot } from '@open-northland/sim';
import type { Container } from 'pixi.js';
import type { LightSiteList } from '../../../data/lighting/light-sites.js';
import { ablazeOf } from '../../../data/scene/index.js';
import type { DamageEffectTextures } from '../../building-damage/effect-textures.js';
import { BakedFireArt, BODY_FIRE_BAKE, ROOF_FIRE_BAKE } from './baked-fire-art.js';
import { BurningBodies } from './burning-bodies.js';
import { BurningStructures } from './burning-structures.js';
import { FireBrush } from './fire-brush.js';
import { FlyingFire } from './flying-fire.js';
import type { BurningShotFrame } from './frame.js';
import { LandedFire } from './landed-fire.js';

/**
 * The fire of a fight: what a burning arrow and stone carry, strike and leave on the ground (the sim's
 * `GroundFire`), and the fire on bodies, buildings and vehicles set alight (`Ablaze`). Our own effect.
 */
export class BurningShotLayer {
  private readonly brush: FireBrush;
  private readonly flying: FlyingFire;
  private readonly landed: LandedFire;
  private readonly bodies: BurningBodies;
  private readonly structures: BurningStructures;
  private readonly ablaze: { readonly bodies: EntitySnapshot[]; readonly structures: EntitySnapshot[] } = {
    bodies: [],
    structures: [],
  };

  constructor(
    spriteLayer: Container,
    /** The shared smoke and fire art, asked for only once something burns; without it nothing draws. */
    art: (() => DamageEffectTextures) | undefined,
    bodyArt: BakedFireArt = new BakedFireArt(BODY_FIRE_BAKE),
    roofArt: BakedFireArt = new BakedFireArt(ROOF_FIRE_BAKE),
  ) {
    this.brush = new FireBrush(spriteLayer, art);
    this.flying = new FlyingFire(this.brush);
    this.landed = new LandedFire(this.brush);
    this.bodies = new BurningBodies(this.brush, bodyArt);
    this.structures = new BurningStructures(this.brush, roofArt);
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
    const { bodies, structures } = this.sortAblaze(snapshot);
    // A structure's smoke is the shared art's, which is made on the first ask.
    if (structures.length > 0) this.brush.ready();
    else if (shots) this.structures.warm();
    this.bodies.draw(frame, bodies);
    this.structures.draw(frame, structures);
    if (shots) this.landed.draw(frame);
    this.brush.end();
  }

  /** What is on fire, people and beasts apart from buildings and vehicles; valid until the next call. */
  private sortAblaze(snapshot: WorldSnapshot): BurningShotLayer['ablaze'] {
    const { bodies, structures } = this.ablaze;
    bodies.length = 0;
    structures.length = 0;
    for (const entity of ablazeOf(snapshot))
      ('Building' in entity.components || 'Vehicle' in entity.components ? structures : bodies).push(entity);
    return this.ablaze;
  }

  /** Hand the night's light pass what burned in the last drawn frame. */
  collectLights(out: LightSiteList): void {
    this.brush.collectLights(out);
  }

  destroy(): void {
    this.brush.destroy();
    this.flying.destroy();
    this.bodies.destroy();
    this.structures.destroy();
  }
}

import { Container } from 'pixi.js';
import { flameSeed, lightFlicker, litUp, WORK_FLICKER } from '../../data/lighting/light-sites.js';
import type { BodyLights } from '../../data/lighting/night-openings.js';
import { NO_WORK, type WorkLight, workColour } from '../../data/lighting/work-light.js';
import { SelectionSprite } from '../selection/sprite-effect.js';
import { worldBatched } from '../world-batch/batcher.js';
import { steppedShare } from './night-mask.js';
import type { PaintedOpenings } from './opening-page.js';

/** The packed `aNight` of a texel the night leaves in its own colour. */
const FULLY_LIT = 1;

/** The lit openings of one drawn body, marked in the night's lit mask so it leaves them bright. The caller
 *  stands {@link container} on the body's draw anchor, over the body. */
export class OpeningSprites {
  readonly container = new Container();
  /** One per lamp group, then one per work light. */
  private readonly sprites: SelectionSprite[];
  private readonly shares: number[];
  private lampsShown = true;

  constructor(
    pictures: readonly PaintedOpenings[],
    private readonly lights: Pick<BodyLights, 'groups' | 'works'>,
    scale: number,
  ) {
    this.sprites = pictures.map(({ texture, left, top }) => {
      const sprite = worldBatched(new SelectionSprite(texture));
      sprite.position.set(left * scale, top * scale);
      sprite.scale.set(scale);
      sprite.nightLit = FULLY_LIT;
      sprite.alpha = 0;
      return sprite;
    });
    this.shares = pictures.map(() => 0);
    if (this.sprites.length > 0) this.container.addChild(...this.sprites);
  }

  /** Show the lamps under a night `level`, each group from its own point of the dusk, and the work lights as
   *  far up as `work` says, all as far as `fade` leaves the body drawn. */
  light(seed: number, level: number, fade = 1, work: WorkLight = NO_WORK): void {
    const { groups, works } = this.lights;
    groups.forEach(({ yields }, group) => {
      this.show(group, litUp(seed, level, group) * fade * (yields ? 1 - work.share : 1));
    });
    works.forEach(({ colours }, i) => {
      const at = groups.length + i;
      const flicker = work.share === 0 ? 0 : lightFlicker(WORK_FLICKER, flameSeed(seed, i), work.seconds);
      this.show(at, work.share * fade * flicker);
      const sprite = this.sprites[at];
      if (sprite !== undefined && work.share > 0) sprite.tint = workColour(colours, seed, i, work.seconds);
    });
  }

  /** Put the lamps out for a view drawn by day, or light them again; the work lights stay. */
  showLamps(shown: boolean): void {
    this.lampsShown = shown;
    this.lights.groups.forEach((_, group) => {
      this.apply(group);
    });
  }

  private show(at: number, share: number): void {
    const stepped = steppedShare(share);
    if (stepped === this.shares[at]) return;
    this.shares[at] = stepped;
    this.apply(at);
  }

  private apply(at: number): void {
    const sprite = this.sprites[at];
    if (sprite === undefined) return;
    const lamp = at < this.lights.groups.length;
    sprite.alpha = lamp && !this.lampsShown ? 0 : (this.shares[at] ?? 0);
  }

  /** Free the nodes; a body destroyed with its container took them already. */
  destroy(): void {
    if (!this.container.destroyed) this.container.destroy({ children: true });
  }
}

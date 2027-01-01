import { Container, Sprite, Texture } from 'pixi.js';
import { drawRenderGroup } from '../../pixi-app/inherited-group-uniforms.js';
import { SelectionSprite } from '../../selection/sprite-effect.js';
import { worldBatched } from '../../world-batch/batcher.js';

/** What burns. With its id it names the sprites it keeps from frame to frame. */
export type FireSource = 'arrow' | 'stone' | 'groundFire' | 'burst' | 'mark' | 'body';

interface SpriteGroup {
  readonly sprites: SelectionSprite[];
  used: number;
  shown: number;
}

/** The groups of one kind of fire, by the burning thing's id, and the spent ones. */
interface FireGroups {
  readonly burning: Map<number, SpriteGroup>;
  readonly spent: SpriteGroup[];
}

const newGroups = (): FireGroups => ({ burning: new Map(), spent: [] });

/**
 * Sprites of the depth-sorted layer, a group per burning thing. Each thing keeps its own, so one that goes
 * out does not hand its neighbours' sprites on to other depths: a sprite that changes depth band rebuilds
 * both bands. A spent group waits hidden for the next fire of its kind, which draws about as many sprites:
 * an arrow's one flame in a fireball's group would leave the rest hidden in the bands.
 */
export class FireSprites {
  private readonly kinds: Readonly<Record<FireSource, FireGroups>> = {
    arrow: newGroups(),
    stone: newGroups(),
    groundFire: newGroups(),
    burst: newGroups(),
    mark: newGroups(),
    body: newGroups(),
  };
  private readonly everyKind = Object.values(this.kinds);
  /** The fire {@link from} named last, and its group once it drew a sprite. */
  private groups: FireGroups | undefined;
  private id = 0;
  private group: SpriteGroup | undefined;

  constructor(
    private readonly parent: Container,
    private readonly anchorX: number,
    private readonly anchorY: number,
  ) {}

  begin(): void {
    for (const { burning } of this.everyKind) for (const group of burning.values()) group.used = 0;
    this.groups = undefined;
    this.group = undefined;
  }

  /** The sprites handed out from now on belong to the `kind` fire `id`. */
  from(kind: FireSource, id: number): void {
    this.groups = this.kinds[kind];
    this.id = id;
    this.group = this.groups.burning.get(id);
  }

  next(): SelectionSprite {
    const group = this.group ?? this.open();
    let sprite = group.sprites[group.used];
    if (sprite === undefined) {
      sprite = worldBatched(new SelectionSprite());
      sprite.anchor.set(this.anchorX, this.anchorY);
      this.parent.addChild(sprite);
      group.sprites.push(sprite);
    }
    group.used++;
    sprite.visible = true;
    sprite.tint = 0xffffff;
    sprite.rotation = 0;
    return sprite;
  }

  private open(): SpriteGroup {
    const { groups } = this;
    if (groups === undefined) throw new Error('a fire sprite is asked for before its source is named');
    const group = groups.spent.pop() ?? { sprites: [], used: 0, shown: 0 };
    groups.burning.set(this.id, group);
    this.group = group;
    return group;
  }

  end(): void {
    for (const { burning, spent } of this.everyKind) {
      for (const [id, group] of burning) {
        for (let i = group.used; i < group.shown; i++) {
          const sprite = group.sprites[i];
          if (sprite !== undefined) sprite.visible = false;
        }
        group.shown = group.used;
        if (group.used > 0) continue;
        burning.delete(id);
        spent.push(group);
      }
    }
  }

  destroy(): void {
    for (const { burning, spent } of this.everyKind) {
      for (const group of [...burning.values(), ...spent])
        for (const sprite of group.sprites) sprite.destroy();
      burning.clear();
      spent.length = 0;
    }
  }
}

/** The embers, sparks and arrow heads: unsorted dots in one render group of their own, so they never touch
 *  the depth bands. A spare dot stays in the group at alpha 0, because hiding it would rebuild the group;
 *  the group is left out of the draw while it shows none, because hiding it would rebuild the world's. */
export class EmberDots {
  readonly container = new Container({ isRenderGroup: true, label: 'embers' });
  private readonly dots: Sprite[] = [];
  private used = 0;
  private shown = 0;

  begin(): void {
    this.used = 0;
  }

  next(): Sprite {
    let dot = this.dots[this.used];
    if (dot === undefined) {
      dot = worldBatched(new Sprite(Texture.WHITE));
      dot.anchor.set(0.5);
      this.container.addChild(dot);
      this.dots.push(dot);
    }
    this.used++;
    return dot;
  }

  end(): void {
    for (let i = this.used; i < this.shown; i++) {
      const dot = this.dots[i];
      if (dot !== undefined) dot.alpha = 0;
    }
    this.shown = this.used;
    drawRenderGroup(this.container.renderGroup, this.used > 0);
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.dots.length = 0;
  }
}

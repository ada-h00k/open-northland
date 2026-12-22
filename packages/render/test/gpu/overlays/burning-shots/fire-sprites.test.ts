import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { FireSprites } from '../../../../src/gpu/overlays/burning-shots/fire-sprites.js';

const FIREBALL_FLAMES = 6;

/** Draw one frame of arrows, one flame each, and return the sprite each one got. */
function frame(flames: FireSprites, arrows: readonly number[]) {
  flames.begin();
  const sprites = arrows.map((id) => {
    flames.from('arrow', id);
    return flames.next();
  });
  flames.end();
  return sprites;
}

describe('FireSprites', () => {
  it('leaves the other arrows their sprites when one lands, and hands its own to the next shot', () => {
    const layer = new Container();
    const flames = new FireSprites(layer, 0.5, 0.5);
    const [landed, second, third] = frame(flames, [1, 2, 3]);

    const left = frame(flames, [2, 3]);
    expect(left[0]).toBe(second);
    expect(left[1]).toBe(third);
    expect(landed?.visible).toBe(false);

    expect(frame(flames, [2, 3, 4])[2]).toBe(landed);
    expect(landed?.visible).toBe(true);
    expect(layer.children).toHaveLength(3);
  });

  it('hands a spent fireball on to the next fireball, never to an arrow', () => {
    const layer = new Container();
    const flames = new FireSprites(layer, 0.5, 0.5);
    /** One frame of a fireball, if one burns, and of an arrow. */
    const burn = (fireball: number | undefined, arrow: number): void => {
      flames.begin();
      if (fireball !== undefined) {
        flames.from('burst', fireball);
        for (let i = 0; i < FIREBALL_FLAMES; i++) flames.next();
      }
      flames.from('arrow', arrow);
      flames.next();
      flames.end();
    };

    for (let shot = 1; shot < 10; shot += 2) {
      burn(shot, shot);
      burn(undefined, shot + 1);
    }

    expect(layer.children).toHaveLength(FIREBALL_FLAMES + 2);
  });

  it('keeps no group for a fire that draws nothing', () => {
    const layer = new Container();
    const puffs = new FireSprites(layer, 0.5, 0.5);
    puffs.begin();
    puffs.from('stone', 1);
    const smoke = puffs.next();
    puffs.end();

    puffs.begin();
    puffs.end();
    puffs.begin();
    puffs.from('stone', 2);
    puffs.from('stone', 3);
    expect(puffs.next()).toBe(smoke);
    puffs.end();
  });
});

import { describe, expect, it } from 'vitest';
import { roofSeats } from '../../../src/data/effects/roof-seats.js';

const WIDTH = 160;
const HEIGHT = 120;
const WALL_TOP = 40;
const CHIMNEY = { left: 70, right: 84, top: 5 };

/** A house with a level roof line at {@link WALL_TOP}, and a chimney on it. */
function house(chimney: boolean): Uint8Array {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 10; x < WIDTH - 10; x++) {
      const onChimney = chimney && x >= CHIMNEY.left && x < CHIMNEY.right && y >= CHIMNEY.top;
      if (y >= WALL_TOP || onChimney) rgba[(y * WIDTH + x) * 4 + 3] = 255;
    }
  return rgba;
}

describe('the seats of a fire read off a picture', () => {
  it('stand along the roof line and on the roof under it, inside the walls', () => {
    const seats = roofSeats(house(false), WIDTH, HEIGHT, 1, 1);
    const ridge = seats.filter((seat) => seat.on === 'ridge');
    const face = seats.filter((seat) => seat.on === 'face');
    expect(ridge.length).toBeGreaterThan(2);
    expect(face.length).toBeGreaterThan(2);
    for (const seat of ridge) expect(seat.y).toBe(WALL_TOP);
    for (const seat of face) {
      expect(seat.y).toBeGreaterThan(WALL_TOP);
      expect(seat.y).toBeLessThan((WALL_TOP + HEIGHT) / 2 + 5);
    }
    for (const seat of seats) {
      expect(seat.x).toBeGreaterThanOrEqual(10);
      expect(seat.x).toBeLessThan(WIDTH - 10);
    }
  });

  it('keep off a chimney', () => {
    expect(roofSeats(house(true), WIDTH, HEIGHT, 1, 1)).toEqual(roofSeats(house(false), WIDTH, HEIGHT, 1, 1));
  });

  it('lie as far apart on the map whatever the scale of the picture', () => {
    const plain = roofSeats(house(false), WIDTH, HEIGHT, 1, 1);
    const shrunk = roofSeats(house(false), WIDTH, HEIGHT, 0.5, 1);
    expect(shrunk.length).toBeLessThan(plain.length);
  });

  it('are none on an empty picture', () => {
    expect(roofSeats(new Uint8Array(WIDTH * HEIGHT * 4), WIDTH, HEIGHT, 1, 1)).toEqual([]);
  });
});

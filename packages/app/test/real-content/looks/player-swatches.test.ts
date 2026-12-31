import { PLAYER_SWATCH_COLORS } from '@open-northland/content/catalog/roster';
import type { ContentIr } from '@open-northland/content/ir/rows';
import { humanPaletteBook } from '@open-northland/content/sprite-sheet/human-palettes';
import { PLAYER_COLOR_NAMES } from '@open-northland/data';
import { createHumanPaletteColours, GLOW_PALETTE_INDEX } from '@open-northland/render';
import { describe, expect, it } from 'vitest';
import { hasRealIr, rawIrUnderTest } from '../helpers.js';

const RGB = 3;
/** Below this channel spread a colour is a grey, whose hue says nothing. */
const GREYISH_SPREAD = 26;
/** How far a hand-picked swatch may lean from the team ramp's middle step. */
const HUE_TOLERANCE_DEGREES = 20;
/** Well past the 9 degrees between the yellow and the olive the original draws as neon. */
const YELLOW_NEON_MIN_HUE_DEGREES = 40;

/** Shown greener than it is drawn: the original's green is a yellow-green, which the minimap's lift would
 *  turn all but yellow. */
const PURER_SWATCHES: readonly string[] = ['green'];

type Channels = readonly [number, number, number];

const spreadOf = (c: Channels): number => Math.max(...c) - Math.min(...c);

function hueOf(c: Channels): number {
  const [r, g, b] = c;
  const max = Math.max(...c);
  const spread = spreadOf(c);
  const sector = max === r ? (g - b) / spread : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  return (sector * 60 + 360) % 360;
}

function hueApart(a: Channels, b: Channels): number {
  const apart = Math.abs(hueOf(a) - hueOf(b));
  return Math.min(apart, 360 - apart);
}

const unpacked = (rgb: number): Channels => [(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff];

/** Each colour's clothes on the map, by the ramp step a unit's outline is drawn in. */
function drawnColours(): Channels[] {
  const book = humanPaletteBook(rawIrUnderTest() as ContentIr);
  if (book === undefined) throw new Error('the served content has no human palettes');
  const team = createHumanPaletteColours();
  const at = GLOW_PALETTE_INDEX * RGB;
  return PLAYER_COLOR_NAMES.map((_name, player) => {
    book.composeTeam(player, team);
    return [team.body[at] ?? 0, team.body[at + 1] ?? 0, team.body[at + 2] ?? 0];
  });
}

describe.runIf(hasRealIr())('the player colours on the map', () => {
  it('match the hue the menus and the minimap show for them', () => {
    const drawn = drawnColours();
    const strayed = PLAYER_COLOR_NAMES.filter((name, player) => {
      const colour = drawn[player];
      const swatch = unpacked(PLAYER_SWATCH_COLORS[player] ?? 0);
      if (colour === undefined || spreadOf(colour) < GREYISH_SPREAD || PURER_SWATCHES.includes(name))
        return false;
      return hueApart(colour, swatch) > HUE_TOLERANCE_DEGREES;
    });
    expect(strayed).toEqual([]);
  });

  it('keep neon apart from yellow', () => {
    const drawn = drawnColours();
    const yellow = drawn[PLAYER_COLOR_NAMES.indexOf('yellow')];
    const neon = drawn[PLAYER_COLOR_NAMES.indexOf('neon')];
    if (yellow === undefined || neon === undefined) throw new Error('a player colour is missing');
    expect(hueApart(yellow, neon)).toBeGreaterThan(YELLOW_NEON_MIN_HUE_DEGREES);
  });
});

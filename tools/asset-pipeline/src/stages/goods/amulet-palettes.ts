/** A colour of a palette, 0..255 each. */
type Rgb = readonly [number, number, number];

/** A palette made by running another one's brightness through three colours, from its dark to its light. */
export interface AmuletPalette {
  readonly name: string;
  readonly ramp: readonly [dark: Rgb, middle: Rgb, light: Rgb];
}

/** The palettes of the amulets Open Northland adds, which recolour the amulet bob the pack's share. */
export const ENGINE_AMULET_PALETTES = {
  /** Glacial blue to white ice. */
  amulet_frost: {
    name: 'goods_amulet_frost',
    ramp: [
      [16, 46, 96],
      [74, 188, 245],
      [236, 250, 255],
    ],
  },
  /** Dying ember to the yellow heart of a flame. */
  amulet_fire: {
    name: 'goods_amulet_fire',
    ramp: [
      [84, 10, 6],
      [244, 96, 18],
      [255, 238, 150],
    ],
  },
  /** A storm cloud's indigo to the pale yellow of a bolt. */
  amulet_thunder: {
    name: 'goods_amulet_thunder',
    ramp: [
      [24, 20, 74],
      [98, 92, 236],
      [255, 250, 186],
    ],
  },
} as const satisfies Readonly<Record<string, AmuletPalette>>;

/** The shipped palette whose brightness the added ones keep. */
export const AMULET_SOURCE_PALETTE = 'goods_iron';

const RED_LUMA = 0.299;
const GREEN_LUMA = 0.587;
const BLUE_LUMA = 0.114;
const CHANNEL_MAX = 255;
const CHANNELS = 3;

/** `source`, a 768-byte RGB palette, with each colour's brightness laid on `ramp`. */
export function rampedPalette(source: Uint8Array, [dark, middle, light]: AmuletPalette['ramp']): Uint8Array {
  const out = new Uint8Array(source.length);
  for (let i = 0; i + 2 < source.length; i += CHANNELS) {
    const luma =
      (RED_LUMA * (source[i] ?? 0) + GREEN_LUMA * (source[i + 1] ?? 0) + BLUE_LUMA * (source[i + 2] ?? 0)) /
      CHANNEL_MAX;
    const [from, to] = luma <= 0.5 ? [dark, middle] : [middle, light];
    const t = luma <= 0.5 ? luma * 2 : (luma - 0.5) * 2;
    for (let c = 0; c < CHANNELS; c++) {
      const start = from[c] ?? 0;
      out[i + c] = Math.round(start + ((to[c] ?? 0) - start) * t);
    }
  }
  return out;
}

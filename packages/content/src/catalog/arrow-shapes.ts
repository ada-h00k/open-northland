import type { ShotShape } from '@open-northland/render';

/**
 * How a bow's arrow draws in flight, as multiples of the one authored arrow sprite, so a long bow's shot
 * reads apart from a short bow's at a glance. Open Northland's presentation. Keyed by `ir.json` weapon
 * id-slug.
 */
const LONG_ARROW: ShotShape = { length: 1.3, thickness: 1.25 };
const SHORT_ARROW: ShotShape = { length: 0.8, thickness: 1 };

const ARROW_SHAPE_BY_ID: Readonly<Record<string, ShotShape>> = {
  long_bow: LONG_ARROW,
  hero_bow: LONG_ARROW,
};

/** Where the middle of the javelin and the balance point of the throwing axe lie in the last frame the hand
 *  holds them ({@link ShotShape.thrownFrom}): measured on the drawn throws, within a few px. The throws draw S
 *  as SE, and N as NE; two of the five nations draw it as NW, a few px off for the axe and a hand's breadth
 *  for the javelin. */
const JAVELIN_THROWN_FROM: ShotShape['thrownFrom'] = [
  { x: -19, y: -23 },
  { x: -21, y: -34 },
  { x: -3, y: -40 },
  { x: 16, y: -35 },
  { x: 20, y: -26 },
  { x: 4, y: -19 },
  { x: 4, y: -19 },
  { x: 16, y: -35 },
];
const THROWING_AXE_THROWN_FROM: ShotShape['thrownFrom'] = [
  { x: -16, y: -30 },
  { x: -10, y: -38 },
  { x: 8, y: -32 },
  { x: 13, y: -37 },
  { x: 15, y: -29 },
  { x: 0, y: -25 },
  { x: 0, y: -25 },
  { x: 13, y: -37 },
];

/** The thrown goods as their own sprites draw them. */
export const JAVELIN_SHAPE: ShotShape = { length: 1, thickness: 1, thrownFrom: JAVELIN_THROWN_FROM };
export const THROWING_AXE_SHAPE: ShotShape = {
  length: 1,
  thickness: 1,
  thrownFrom: THROWING_AXE_THROWN_FROM,
};
/** The javelin of a pack without its sprite, drawn with its arrow. */
export const JAVELIN_ARROW_SHAPE: ShotShape = {
  length: 1.9,
  thickness: 1.4,
  thrownFrom: JAVELIN_THROWN_FROM,
};
/** The throwing axe of a pack without its sprite, drawn with its arrow: short and thick. */
export const THROWING_AXE_ARROW_SHAPE: ShotShape = {
  length: 0.7,
  thickness: 1.6,
  thrownFrom: THROWING_AXE_THROWN_FROM,
};

/** How much of its way a bolt lobs: a tenth of an arrow's arc, so it reads as a straight, hard shot. Tuned
 *  by eye. */
const BOLT_ARC_PEAK_FRACTION = 0.012;
/** The groove of a crossbow held at the shoulder, over the feet: measured on the drawn release frames, the
 *  middle of the facings. */
const BOLT_LAUNCH_HEIGHT_PX = 19;
/** A crossbow's bolt as its own sprite draws it. */
export const BOLT_SHAPE: ShotShape = {
  length: 1,
  thickness: 1,
  peakFraction: BOLT_ARC_PEAK_FRACTION,
  launchHeight: BOLT_LAUNCH_HEIGHT_PX,
};
/** The bolt of a pack without its sprite, drawn with its arrow: a little shorter and twice as thick. */
export const BOLT_ARROW_SHAPE: ShotShape = {
  length: 0.9,
  thickness: 2,
  peakFraction: BOLT_ARC_PEAK_FRACTION,
  launchHeight: BOLT_LAUNCH_HEIGHT_PX,
};

/** The arrow every other shooter looses, a hunter or a building firing from its walls among them. */
export const DEFAULT_ARROW_SHAPE = SHORT_ARROW;

/** The arrow of a weapon id that draws one of its own. */
export function arrowShapeById(id: string): ShotShape | undefined {
  return ARROW_SHAPE_BY_ID[id];
}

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

/** A thrown good as its own sprite draws it, on the flat arc of a throw. */
export const THROWN_SHAPE: ShotShape = { length: 1, thickness: 1, thrown: true };
/** The javelin of a pack without its sprite, drawn with its arrow. */
export const JAVELIN_ARROW_SHAPE: ShotShape = { length: 1.9, thickness: 1.4, thrown: true };
/** The throwing axe of a pack without its sprite, drawn with its arrow: short and thick. */
export const THROWING_AXE_ARROW_SHAPE: ShotShape = { length: 0.7, thickness: 1.6, thrown: true };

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

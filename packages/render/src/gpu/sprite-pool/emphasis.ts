import type { DrawItem } from '../../data/scene/index.js';
import {
  DRIVERLESS_OUTLINE,
  type SelectionStyle,
  TARGET_MARK_LIFT,
  TARGET_MARK_STYLE,
  type TargetFlash,
  type TargetFlashTone,
  targetMarkBreath,
} from '../selection/style.js';
import type { PoolFrame } from './sprite-pool.js';

/** The amber of a selected gatherer's work flag. Artistic choice. */
const FLAG_OUTLINE = 0xffc020;
/** A lift that lights nothing and leaves only the wide outline band. */
const UNLIT_WIDE_BAND = 0;

/** How one entity is made to stand out. */
export interface Emphasis {
  readonly style: SelectionStyle | undefined;
  /** The outline's colour, `owner` for the tint of whoever owns it; absent is the selection's ivory. */
  readonly outline?: number | 'owner';
  readonly flash: TargetFlash | undefined;
  /** A lift towards `liftTone`'s colour, which also widens the outline's band. */
  readonly lift?: number;
  readonly liftTone?: TargetFlashTone;
}

export type EmphasisFrame = Pick<
  PoolFrame,
  | 'selection'
  | 'selectionStyle'
  | 'selectionTime'
  | 'hovered'
  | 'flagged'
  | 'flashes'
  | 'marks'
  | 'fadeOccluders'
  | 'viewerSeat'
>;

/** One shared object, since most drawn entities take no emphasis on any frame. */
const PLAIN: Emphasis = { style: undefined, flash: undefined };

/**
 * The emphasis `item` draws. Artistic approximation of the original's hovered-target contour, like the
 * selection outline: a flag keeps its amber, a selected entity its own style, a pick's target its mark, and
 * while no pick is armed anything else the cursor rests over draws the ivory outline.
 */
export function emphasisOf(
  item: Pick<DrawItem, 'ref' | 'kind' | 'ghost' | 'portraitOnly' | 'driverless' | 'player'>,
  frame: EmphasisFrame,
): Emphasis {
  // Ghosts and portrait insets never take an emphasis.
  if (item.ghost === true || item.portraitOnly === true) return PLAIN;
  const { ref } = item;
  const hovered = frame.hovered === ref;
  const flash = frame.flashes?.get(ref);
  if (frame.flagged?.has(ref) === true) return { style: 'outline', outline: FLAG_OUTLINE, flash };
  const selected = frame.selection?.has(ref) === true;
  const tone = selected ? undefined : frame.marks?.get(ref);
  if (tone !== undefined && tone !== 'refused') {
    const { outline, liftTone } = TARGET_MARK_STYLE[tone];
    // A doomed target is only ever the one aimed at.
    const aimed = tone === 'doomed' || hovered;
    const lift = aimed ? TARGET_MARK_LIFT : targetMarkBreath(frame.selectionTime ?? 0);
    return { style: 'outline', outline, flash, lift, liftTone };
  }
  const picking = frame.marks !== undefined;
  const style = selected ? frame.selectionStyle : hovered && !picking ? 'outline' : undefined;
  // Under the see-through view a vehicle without another outline wears its owner's colour, or shows that
  // it needs a driver. An armed pick marks its own targets only.
  const located =
    frame.fadeOccluders === true &&
    item.kind === 'vehicle' &&
    !picking &&
    style !== 'outline' &&
    style !== 'pulse';
  if (located) {
    return item.driverless === true && item.player !== undefined && item.player === frame.viewerSeat
      ? { style: 'outline', outline: DRIVERLESS_OUTLINE, flash, lift: UNLIT_WIDE_BAND }
      : { style: 'outline', outline: 'owner', flash };
  }
  return style === undefined && flash === undefined ? PLAIN : { style, flash };
}

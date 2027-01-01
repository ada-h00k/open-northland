import { messages } from '@open-northland/i18n';
import { GLYPH } from '@open-northland/ui/icons';
import type { SegmentedOption } from '@open-northland/ui/parts/segmented';
import type { GroupStance } from '../details-panel/model/index.js';

/** The strip's glyphs: four names do not fit it. */
const STANCE_GLYPH: Readonly<Record<GroupStance, string>> = {
  attack: GLYPH.swords,
  defend: GLYPH.shield,
  ignore: GLYPH.eyeStruck,
  holdFire: GLYPH.hand,
};

/** One stance of a panel's strip as its glyph; the tooltip is `head`, the stance's name unless the panel has
 *  more to say of it, over what the stance does. */
export function stanceOption(stance: GroupStance, head?: string): SegmentedOption {
  const { hud } = messages();
  const label = hud[stance];
  return { label, icon: STANCE_GLYPH[stance], tooltip: `${head ?? label}\n${hud.stanceTips[stance]}` };
}

import { GOOD_BOW_LONG, GOOD_CROSSBOW } from '@open-northland/content/catalog/ids/index';
import { sandboxContent } from '@open-northland/world/game/sandbox/content/index';
import { describe, expect, it } from 'vitest';
import { weaponEffectText } from '../../../../src/hud/details-panel/model/good-effect.js';

describe("a weapon's effect line", () => {
  it('says how much truer a crossbow shoots, and nothing of a weapon that only wounds', () => {
    const { weapons } = sandboxContent();
    expect(weaponEffectText(weapons, GOOD_CROSSBOW)).toBe('Celność większa o 15 pkt proc. niż z łuku');
    expect(weaponEffectText(weapons, GOOD_BOW_LONG)).toBe('');
    expect(weaponEffectText(undefined, GOOD_CROSSBOW)).toBe('');
  });
});

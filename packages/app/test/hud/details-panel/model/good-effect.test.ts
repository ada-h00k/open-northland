import { EQUIP_CLASS_BY_SLUG, GOOD_BOW_LONG, GOOD_CROSSBOW } from '@open-northland/content/catalog/ids/index';
import { components } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/content/index';
import { describe, expect, it } from 'vitest';
import {
  equipDurability,
  goodEffectClauses,
  goodEffectText,
  useCountText,
  weaponEffectText,
} from '../../../../src/hud/details-panel/model/good-effect.js';

describe("a weapon's effect line", () => {
  it('says how much truer a crossbow shoots, and nothing of a weapon that only wounds', () => {
    const { weapons } = sandboxContent();
    expect(weaponEffectText(weapons, GOOD_CROSSBOW)).toBe('Celność większa o 15 pkt proc. niż z łuku');
    expect(weaponEffectText(weapons, GOOD_BOW_LONG)).toBe('');
    expect(weaponEffectText(undefined, GOOD_CROSSBOW)).toBe('');
  });
});

describe('the uses of a good', () => {
  it.each([
    ['tool_iron', '100 użyć'],
    ['shoes', '100 punktów'],
    ['mead', '100 łyków'],
  ])('are counted in the unit of %s', (slug, text) => {
    const equip = EQUIP_CLASS_BY_SLUG.get(slug);
    if (equip === undefined) throw new Error(`the catalogue lost ${slug}`);
    expect(useCountText(equip, 100)).toBe(text);
  });
});

describe("a carried good's effect line", () => {
  it('has one clause for each thing a good restores', () => {
    const clauses = goodEffectClauses({
      category: 'misc',
      wears: true,
      uses: 2,
      restorePct: { hunger: 50, fatigue: 50 },
    });
    expect(clauses).toHaveLength(2);
    expect(clauses.every((clause) => clause.includes('50'))).toBe(true);
  });

  it('gives the damage Greek Fire adds to a shot at a body and at a structure', () => {
    const jar = EQUIP_CLASS_BY_SLUG.get('greek_fire');
    if (jar === undefined) throw new Error('the catalogue lost Greek fire');
    const clauses = goodEffectClauses(jar);
    const added = [components.BURNING_ARROW_VS_BODY_PCT, components.BURNING_ARROW_VS_STRUCTURE_PCT];
    for (const pct of added) expect(clauses.join()).toContain(`+${pct - 100}%`);
  });

  it('says the same in the tooltip and on the Knowledge card of every carried good', () => {
    for (const equip of EQUIP_CLASS_BY_SLUG.values()) {
      if (equip.category !== 'misc') continue;
      const clauses = goodEffectClauses(equip);
      expect(clauses.join()).not.toMatch(/[{}]|undefined|NaN/);
      expect(goodEffectText(equip, false)).toContain(clauses.join(' · '));
    }
  });

  it('counts the uses only where they are asked for, and says when a good never wears out', () => {
    const vial = EQUIP_CLASS_BY_SLUG.get('poison');
    const amulet = EQUIP_CLASS_BY_SLUG.get('amulet_speed');
    if (vial === undefined || amulet === undefined) throw new Error('the catalogue lost a good');
    const uses = equipDurability(vial) ?? '';
    expect(uses).toContain(String(vial.uses));
    expect(goodEffectText(vial)).toContain(uses);
    expect(goodEffectText(vial, false)).not.toContain(uses);
    expect(goodEffectText(amulet, false)).toContain(equipDurability(amulet));
  });
});

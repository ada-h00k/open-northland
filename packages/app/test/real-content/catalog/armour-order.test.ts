import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

/**
 * Our balance rule over the real pack: metal guards a soldier at least as well as the tunic and the tunic as
 * leather, with the share his nation takes in each. The pack's own build checks its weapons; the thrown goods
 * are the engine's, so only here do they meet the nations' shares.
 */

const { CHAIN, LEATHER, PLATE, WOOL } = systems.ARMOR_MATERIAL;
const PERCENT = 100;
/** Each pair as the armour that may guard worse, then the one that may not. */
const ORDER = [
  [LEATHER, WOOL],
  [WOOL, CHAIN],
  [WOOL, PLATE],
] as const;

describe.runIf(hasRealIr())('the order of armour against thrown goods over the real IR', () => {
  it('lets no throw wound a soldier of any nation more through the better armour', async () => {
    const { content } = (await loadContentUnderTest()).merge;
    const throws = content.goods.flatMap((good) => {
      const damage = good.equip?.thrown?.damage;
      return damage === undefined ? [] : [{ id: good.id, damage }];
    });
    const shares = content.tribes.map((tribe) => ({
      id: tribe.id,
      pct: tribe.soldier?.damageTakenPct ?? {},
    }));
    expect(throws.map(({ id }) => id).sort()).toEqual(['javelin', 'throwing_axe']);
    expect(shares.some(({ pct }) => Object.values(pct).some((share) => share > PERCENT))).toBe(true);
    const wrong = throws.flatMap(({ id, damage }) =>
      shares.flatMap((tribe) => {
        const taken = (material: number): number =>
          (damage[String(material)] ?? 0) * (tribe.pct[String(material)] ?? PERCENT);
        return ORDER.filter(([worse, better]) => taken(worse) < taken(better)).map(
          ([worse, better]) => `${id} on ${tribe.id}: ${worse} < ${better}`,
        );
      }),
    );
    expect(wrong).toEqual([]);
  });
});

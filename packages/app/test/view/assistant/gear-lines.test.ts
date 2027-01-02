import type { Command } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { assistantWeaponLineSeam, assistantWeaponSeam } from '../../../src/view/assistant/gear-lines.js';

const SWORD_LONG = 40;
const SWORD_SHORT = 41;
const SEAT = 2;

describe('assistantWeaponSeam', () => {
  it('reads a vetoed weapon as off, and writes the whole line', () => {
    const sent: Command[] = [];
    const seam = assistantWeaponSeam(
      {
        assistantWeaponOrder: () => [SWORD_LONG, SWORD_SHORT],
        assistantWeaponVetoes: () => [SWORD_SHORT],
      },
      () => SEAT,
      (c) => sent.push(c),
    );
    expect(seam.read('trainSword')).toEqual({ order: [SWORD_LONG, SWORD_SHORT], off: [SWORD_SHORT] });

    expect(seam.set('trainSword', { order: [SWORD_SHORT, SWORD_LONG], off: [SWORD_LONG] })).toBe(true);
    expect(sent).toEqual([
      {
        kind: 'setAssistantWeaponOrder',
        player: SEAT,
        intent: 'trainSword',
        order: [SWORD_SHORT, SWORD_LONG],
      },
      { kind: 'setAssistantWeaponVeto', player: SEAT, goodType: SWORD_SHORT, vetoed: false },
      { kind: 'setAssistantWeaponVeto', player: SEAT, goodType: SWORD_LONG, vetoed: true },
    ]);
  });
});

describe('assistantWeaponLineSeam', () => {
  it("reads and writes the line of the switch's good, and nothing for a switch without one", () => {
    const AGILITY = 171;
    const sent: Command[] = [];
    const seam = assistantWeaponLineSeam(
      { assistantWeaponLines: () => [{ goodType: AGILITY, order: [SWORD_LONG, SWORD_SHORT], off: [] }] },
      { goods: [{ typeId: AGILITY, id: 'potion_agility' }] },
      () => SEAT,
      (c) => sent.push(c),
    );
    expect(seam.read('giveAgility')).toMatchObject({ order: [SWORD_LONG, SWORD_SHORT], off: [] });
    expect(seam.read('giveMead')).toEqual({ order: [], off: [] });

    expect(seam.set('giveAgility', { order: [SWORD_SHORT, SWORD_LONG], off: [SWORD_LONG] })).toBe(true);
    expect(seam.set('giveBerserkerBrew', { order: [], off: [] })).toBe(false);
    expect(sent).toEqual([
      {
        kind: 'setAssistantWeaponLine',
        player: SEAT,
        goodType: AGILITY,
        order: [SWORD_SHORT, SWORD_LONG],
        off: [SWORD_LONG],
      },
    ]);
  });
});

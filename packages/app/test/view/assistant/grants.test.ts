import type { AssistantGrantGroup, Command } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { assistantGrantsSeam, giveSwitchMadeBy, goodsMadeBy } from '../../../src/view/assistant/grants.js';

/** The seam translating the assistant window switches to `setAssistantGrant` and
 *  `setAssistantGrantAudience` commands and back - good ids resolved from the live content by slug, so the
 *  fixture uses arbitrary ids. */

const NONE_WITHHELD = { civilians: [], workers: [], soldiers: [] };

const BEER = 67;
const FOOD = 68;
const CONTENT = {
  goods: [
    { typeId: 30, id: 'shoes' },
    { typeId: 31, id: 'tool_wooden' },
    { typeId: 32, id: 'tool_iron' },
    { typeId: 43, id: 'mead' },
    { typeId: 48, id: 'potion_heal_small' },
    { typeId: 49, id: 'potion_heal_big' },
    { typeId: 53, id: 'amulet_defense' },
    { typeId: FOOD, id: 'food_simple' },
    { typeId: BEER, id: 'beer', equip: { companyHoldSeconds: 900 } },
  ],
  tribes: [
    { typeId: 1, practiceHouses: [] },
    { typeId: 3, practiceHouses: [38] },
  ],
};

const VIKING = 1;
const BYZANTINE = 3;
/** Seat 3 plays the nation with a practice house, every other seat the one without. */
const PRACTISING_SEAT = 3;
const tribeOf = (player: number): number => (player === PRACTISING_SEAT ? BYZANTINE : VIKING);

/** A sim face granting `granted`, posting graduates when `posts`, moving flags when `movesFlags`,
 *  withholding `withheld` goods from each group. */
const simGranting = (
  granted: readonly number[],
  posts = false,
  movesFlags = false,
  withheld: Readonly<Record<AssistantGrantGroup, readonly number[]>> = NONE_WITHHELD,
  practises = false,
  pairs: readonly number[] = [],
): {
  assistantGrants: () => readonly number[];
  assistantPairGrants: () => readonly number[];
  assistantWithheldGrants: () => Readonly<Record<AssistantGrantGroup, readonly number[]>>;
  assistantPostsGraduates: () => boolean;
  assistantMovesFlags: () => boolean;
  assistantUpgradesTools: () => boolean;
  assistantFoundsFamilies: () => boolean;
  assistantPractisesTrades: () => boolean;
} => ({
  assistantGrants: () => granted,
  assistantPairGrants: () => pairs,
  assistantWithheldGrants: () => withheld,
  assistantPostsGraduates: () => posts,
  assistantMovesFlags: () => movesFlags,
  assistantUpgradesTools: () => false,
  assistantFoundsFamilies: () => false,
  assistantPractisesTrades: () => practises,
});

const SHOES = 30;
const MEAD = 43;
const HEAL_SMALL = 48;
const HEAL_BIG = 49;
const DEFENSE_AMULET = 53;

describe('giveSwitchMadeBy', () => {
  const VIKING = 11;
  const FRANK = 12;
  const BREW = 69;
  const brewedBy = { kind: 'good', targetId: BREW };
  const TRIBES = {
    goods: [...CONTENT.goods, { typeId: BREW, id: 'potion_berserker' }],
    tribes: [
      { typeId: VIKING, jobEnables: [brewedBy, { kind: 'house', targetId: MEAD }] },
      { typeId: FRANK, jobEnables: [] },
    ],
  };

  const madeByNations = (nations: () => readonly number[]) =>
    giveSwitchMadeBy(TRIBES, goodsMadeBy(TRIBES, nations));

  it('says only a seat building as a viking makes the brew', () => {
    expect(madeByNations(() => [VIKING])('giveBerserkerBrew')).toBe(true);
    expect(madeByNations(() => [FRANK, VIKING])('giveBerserkerBrew')).toBe(true);
    expect(madeByNations(() => [FRANK])('giveBerserkerBrew')).toBe(false);
  });

  it('follows the seat as its nations change and leaves a switch no nation crafts to all nations', () => {
    let tribes = [FRANK];
    const madeBy = madeByNations(() => tribes);
    expect(madeBy('giveMead')).toBe(true);
    expect(madeBy('giveBerserkerBrew')).toBe(false);
    tribes = [VIKING];
    expect(madeBy('giveBerserkerBrew')).toBe(true);
  });
});

describe('assistantGrantsSeam', () => {
  it('reads and sets whether a soldier is handed a second piece of food', () => {
    const sent: Command[] = [];
    const seamOf = (pairs: readonly number[]) =>
      assistantGrantsSeam(
        simGranting([FOOD], false, false, NONE_WITHHELD, false, pairs),
        CONTENT,
        () => 0,
        tribeOf,
        (command) => sent.push(command),
      );
    expect(seamOf([]).readPair('giveFood')).toBe(false);
    const seam = seamOf([FOOD]);
    expect(seam.readPair('giveFood')).toBe(true);
    expect(seam.readPair('giveMead')).toBe(false);

    for (const pair of [true, false]) expect(seam.setPair('giveFood', pair)).toBe(true);
    const grant = { kind: 'setAssistantGrant', player: 0, goodType: FOOD };
    expect(sent).toEqual([
      { ...grant, enabled: true, units: 2 },
      { ...grant, enabled: true, units: 1 },
    ]);
  });

  it('reads a switch as ON exactly when its content-resolved goods are all granted', () => {
    const seam = assistantGrantsSeam(
      simGranting([SHOES, MEAD, HEAL_BIG, DEFENSE_AMULET]),
      CONTENT,
      () => 0,
      tribeOf,
      () => {},
    );
    expect(seam.read()).toEqual({
      giveBoots: true,
      giveWoodenTools: false,
      giveIronTools: false,
      giveParchment: false,
      giveFood: false,
      giveMead: true,
      giveBeer: false,
      giveSpice: false,
      giveHealingPotions: false, // the big bottle alone: a half-granted potion reads OFF
      giveBerserkerBrew: false,
      giveAgility: false,
      giveGreekFire: false,
      giveStrengthAmulet: false,
      giveDefenseAmulet: true,
      giveCriticalHitAmulet: false,
      giveSpeedAmulet: false,
      giveWandererAmulet: false,
      giveDesertCloak: false,
      giveJavelins: false,
      giveThrowingAxes: false,
      givePoison: false,
      giveHealingBalm: false,
      upgradeTools: false,
      postGraduates: false,
      moveFlags: false,
      foundFamilies: false,
      practiseTrades: false,
    });
    expect(
      assistantGrantsSeam(
        simGranting([HEAL_SMALL, HEAL_BIG]),
        CONTENT,
        () => 0,
        tribeOf,
        () => {},
      ).read().giveHealingPotions,
    ).toBe(true);
  });

  it('writes a potion switch as one grant per bottle size, the big one first', () => {
    const sent: Command[] = [];
    const seam = assistantGrantsSeam(
      simGranting([]),
      CONTENT,
      () => 1,
      tribeOf,
      (c) => sent.push(c),
    );
    expect(seam.set('giveHealingPotions', true)).toBe(true);
    expect(sent).toEqual([
      { kind: 'setAssistantGrant', player: 1, goodType: HEAL_BIG, enabled: true },
      { kind: 'setAssistantGrant', player: 1, goodType: HEAL_SMALL, enabled: true },
    ]);
  });

  it('reads a group as receiving a switch while none of its goods is withheld from it, and writes the groups per good', () => {
    const sent: Command[] = [];
    const withheld = { civilians: [DEFENSE_AMULET, HEAL_SMALL], workers: [DEFENSE_AMULET], soldiers: [MEAD] };
    const seam = assistantGrantsSeam(
      simGranting([], false, false, withheld),
      CONTENT,
      () => 2,
      tribeOf,
      (c) => sent.push(c),
    );
    const audiences = seam.readAudiences();
    expect(audiences.giveDefenseAmulet).toEqual(['soldiers']);
    expect(audiences.giveHealingPotions).toEqual(['workers', 'soldiers']); // one bottle withheld is enough
    expect(audiences.giveMead).toEqual(['civilians', 'workers']);
    expect(seam.setAudience('giveHealingPotions', ['soldiers'])).toBe(true);
    expect(seam.setAudience('giveMead', ['civilians', 'workers', 'soldiers'])).toBe(true);
    expect(sent).toEqual([
      { kind: 'setAssistantGrantAudience', player: 2, goodType: HEAL_BIG, groups: ['soldiers'] },
      { kind: 'setAssistantGrantAudience', player: 2, goodType: HEAL_SMALL, groups: ['soldiers'] },
      {
        kind: 'setAssistantGrantAudience',
        player: 2,
        goodType: MEAD,
        groups: ['civilians', 'workers', 'soldiers'],
      },
    ]);
  });

  it('reads and writes the graduate switch through its own command', () => {
    const sent: Command[] = [];
    const seam = assistantGrantsSeam(
      simGranting([], true),
      CONTENT,
      () => 1,
      tribeOf,
      (c) => sent.push(c),
    );
    expect(seam.read().postGraduates).toBe(true);
    expect(seam.set('postGraduates', false)).toBe(true);
    expect(sent).toEqual([{ kind: 'setAssistantPostGraduates', player: 1, enabled: false }]);
  });

  it('a read-only session rejects every write', () => {
    const sent: Command[] = [];
    const seam = assistantGrantsSeam(
      simGranting([]),
      CONTENT,
      () => 0,
      tribeOf,
      (c) => sent.push(c),
      () => false,
    );
    expect(seam.set('giveBoots', true)).toBe(false);
    expect(seam.set('moveFlags', true)).toBe(false);
    expect(seam.setAudience('giveMead', ['soldiers'])).toBe(false);
    expect(sent).toEqual([]);
  });

  it('marks a switch no soldier takes', () => {
    const seam = assistantGrantsSeam(
      simGranting([]),
      CONTENT,
      () => 0,
      tribeOf,
      () => {},
    );
    expect(seam.servesSoldiers('giveBeer')).toBe(false);
    expect(seam.servesSoldiers('giveMead')).toBe(true);
  });

  it('offers the practice switch only to a seat whose nation has a practice house, and writes its command', () => {
    const sent: Command[] = [];
    const seam = (seat: number | null) =>
      assistantGrantsSeam(
        simGranting([], false, false, NONE_WITHHELD, true),
        CONTENT,
        () => seat,
        tribeOf,
        (c) => sent.push(c),
      );
    expect(seam(0).offered('practiseTrades')).toBe(false);
    expect(seam(null).offered('practiseTrades')).toBe(false);
    expect(seam(0).offered('moveFlags')).toBe(true);
    const byzantine = seam(PRACTISING_SEAT);
    expect(byzantine.offered('practiseTrades')).toBe(true);
    expect(byzantine.read().practiseTrades).toBe(true);
    expect(byzantine.set('practiseTrades', false)).toBe(true);
    expect(sent).toEqual([{ kind: 'setAssistantPractice', player: PRACTISING_SEAT, enabled: false }]);
  });
});

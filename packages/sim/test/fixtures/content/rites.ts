import { type ContentSet, parseContentSet } from '@open-northland/data';
import { testContent } from '../content.js';
import { withLooks } from './looks.js';

/** A nation whose temples hold rites, for the tests of the rites and of the computer that calls them. */

const VIKING = 1;
/** The porter of {@link testContent}. */
export const RITE_PORTER = 36;
export const RITE_TEMPLE = 3;
/** A workshop that turns out {@link RITE_COIN}. */
export const RITE_MINT = 90;
/** The goods that stand in for the holy oil and the coin. */
export const RITE_OIL = 2;
export const RITE_COIN = 1;
export const COIN_SHELF = 20;
export const PRIEST = 59;
export const RITES = {
  goodType: RITE_COIN,
  gracePerUnit: 50,
  graceMax: 200,
  divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
  goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 100 },
};

/** {@link testContent} with a temple whose priests hold rites; without `held` they only bless. */
export function riteContent(held = true): ContentSet {
  const base = testContent();
  return parseContentSet(
    withLooks({
      ...base,
      jobs: [...base.jobs, { typeId: PRIEST, id: 'priest', baseJob: 6, allowedAtomics: [19] }],
      buildings: base.buildings.flatMap((b) =>
        b.typeId === RITE_TEMPLE
          ? [
              {
                ...b,
                produces: [],
                recipes: [],
                workers: [
                  { jobType: PRIEST, count: 3 },
                  { jobType: RITE_PORTER, count: 1 },
                ],
                stock: [
                  { goodType: RITE_OIL, capacity: 5, input: true },
                  { goodType: RITE_COIN, capacity: COIN_SHELF, input: true },
                ],
              },
              {
                typeId: RITE_MINT,
                id: 'mint',
                kind: 'workplace',
                produces: [RITE_COIN],
                recipes: [
                  {
                    inputs: [{ goodType: RITE_OIL, amount: 1 }],
                    outputs: [{ goodType: RITE_COIN, amount: 1 }],
                    ticks: 20,
                  },
                ],
                stock: [{ goodType: RITE_COIN, capacity: COIN_SHELF, input: false }],
              },
            ]
          : [b],
      ),
      tribes: base.tribes.map((tribe) =>
        held && tribe.typeId === VIKING ? { ...tribe, templeRites: RITES } : tribe,
      ),
    }),
  );
}

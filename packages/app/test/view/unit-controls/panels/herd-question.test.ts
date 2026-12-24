import { GOOD_CATTLE, GOOD_SHEEP } from '@open-northland/content/catalog/ids/index';
import type { ContentSet } from '@open-northland/data';
import { PRODUCTION_UNLIMITED } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/content/index';
import { describe, expect, it } from 'vitest';
import {
  createHerdQuestion,
  type ProductionPress,
} from '../../../../src/view/unit-controls/panels/herd-question.js';
import { snapshotOf } from '../../../support/sandbox.js';

const BREEDER = 1;
const VIKING_BREEDER = 2;
const VIKING = 1;
const SARACEN = 4;
/** A third species, as the data pack adds one: a good and a catchable animal tribe under one slug. */
const GOATS = { good: 901, tribe: 902 } as const;
const SPECIES = [GOOD_SHEEP, GOOD_CATTLE, GOATS.good] as const;
/** Two goods no animal stands for, as a smith makes them. */
const WARES = [903, 904] as const;

const breeder = (id: number, tribe: number) => ({ id, components: { Settler: { tribe, jobType: 1 } } });
const SNAPSHOT = snapshotOf([breeder(BREEDER, SARACEN), breeder(VIKING_BREEDER, VIKING)]);

function herdContent(): ContentSet {
  const base = sandboxContent();
  const sheep = base.goods.find((good) => good.typeId === GOOD_SHEEP);
  const animal = base.animals.find((row) => row.catchable);
  const nation = base.tribes.find((row) => row.typeId === VIKING);
  if (sheep === undefined || animal === undefined || nation === undefined) throw new Error('no herd content');
  const saracens = { ...nation, typeId: SARACEN, id: 'saracen', mixedHerd: { alongPct: [100], limit: 20 } };
  return {
    ...base,
    goods: [...base.goods, { ...sheep, typeId: GOATS.good, id: 'goats' }],
    animals: [...base.animals, { ...animal, tribeType: GOATS.tribe }],
    tribes: [
      ...base.tribes.filter((row) => row.typeId !== SARACEN),
      saracens,
      { ...nation, typeId: GOATS.tribe, id: 'goats' },
    ],
  };
}

const only = (goodType: number): ProductionPress => ({ goodType, count: PRODUCTION_UNLIMITED, only: true });
const stop = (goodType: number): ProductionPress => ({ goodType, count: 0, only: false });

/** A worker making the `running` ones of `goods` in a paused game, so no press ever reaches the snapshot;
 *  every question takes the next of `answers`. */
function harness(
  running: readonly number[],
  answers: readonly boolean[] = [],
  { goods = SPECIES, readOnly = false }: { goods?: readonly number[]; readOnly?: boolean } = {},
) {
  const left = [...answers];
  const asked: string[] = [];
  const sent: ProductionPress[] = [];
  const ask = createHerdQuestion({
    content: herdContent(),
    snapshot: () => SNAPSHOT,
    productionOf: () => ({
      kind: 'craft',
      rows: goods.map((goodType) => ({
        goodType,
        label: `#${goodType}`,
        locked: null,
        count: running.includes(goodType) ? PRODUCTION_UNLIMITED : 0,
      })),
    }),
    confirm: async (copy) => {
      asked.push(copy.confirm);
      return left.shift() ?? false;
    },
    readOnly: () => readOnly,
  });
  const press = async (id: number, change: ProductionPress): Promise<void> => {
    ask(id, change, () => sent.push(change));
    await Promise.resolve();
    await Promise.resolve();
  };
  return { asked, sent, press };
}

describe('the question before a one-species herd', () => {
  it('holds the order until a yes, then never asks again', async () => {
    const { asked, sent, press } = harness(SPECIES, [false, true]);
    await press(BREEDER, only(GOOD_SHEEP));
    expect(sent).toEqual([]);
    await press(BREEDER, only(GOOD_SHEEP));
    await press(BREEDER, only(GOOD_CATTLE));
    expect(asked).toHaveLength(2);
    expect(sent).toEqual([only(GOOD_SHEEP), only(GOOD_CATTLE)]);
  });

  it('names the species a stopped counter leaves alone', async () => {
    const { asked, press } = harness([GOOD_SHEEP, GOOD_CATTLE]);
    await press(BREEDER, stop(GOOD_CATTLE));
    expect(asked).toEqual([expect.stringContaining(`#${GOOD_SHEEP}`)]);
  });

  it('counts the presses a paused game has not applied yet', async () => {
    const { asked, sent, press } = harness(SPECIES);
    await press(BREEDER, stop(GOATS.good));
    expect(asked).toEqual([]);
    await press(BREEDER, stop(GOOD_CATTLE));
    expect(asked).toEqual([expect.stringContaining(`#${GOOD_SHEEP}`)]);
    expect(sent).toEqual([stop(GOATS.good)]);
  });

  it.each([
    ['the last species stopped', BREEDER, [GOOD_SHEEP], stop(GOOD_SHEEP), {}],
    ['a nation without the bonus', VIKING_BREEDER, SPECIES, only(GOOD_SHEEP), {}],
    ['a craft that breeds nothing', BREEDER, WARES, only(WARES[0]), { goods: WARES }],
    ['a session whose orders go nowhere', BREEDER, SPECIES, only(GOOD_SHEEP), { readOnly: true }],
  ] as const)('lets through %s', async (_case, id, running, change, opts) => {
    const { asked, sent, press } = harness(running, [], opts);
    await press(id, change);
    expect(asked).toEqual([]);
    expect(sent).toEqual([change]);
  });
});

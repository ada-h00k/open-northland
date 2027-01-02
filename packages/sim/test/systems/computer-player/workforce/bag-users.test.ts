import { type ContentSet, DEFENCE_TRACK, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Equipment, ensureEquipment, Settler } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx } from '../../../../src/index.js';
import { bagUseOf } from '../../../../src/systems/computer-player/workforce/bag-users.js';
import { packBag } from '../../../../src/systems/equipment/index.js';
import { COLD_FIRE } from '../../../fixtures/fire.js';
import {
  aiSim,
  armedContent,
  BOWMAN,
  BUILDER,
  CIVILIST,
  ctxOf,
  placeHq,
  SEAT,
  SPEARMAN,
  spawnMen,
} from '../support.js';

const HEALING = 60;
const BURNING = 61;
const LESSON = 62;
const COMPANY = 63;
const OTHER = 64;
const BITE = 65;
const SIP = 66;
const RATION = 67;
const BUILDER_TRACK = DEFENCE_TRACK + 1;

/** {@link armedContent} with a good for every soldier, one for archers, one for the learning trades, one for
 *  the workers, and two that a third packs in the bag. */
function bagContent(): ContentSet {
  const base = armedContent();
  const bagged = (typeId: number, equip: object) => ({
    typeId,
    id: `bagged_${typeId}`,
    weight: 1,
    equip: { category: 'misc' as const, wears: true, uses: 2, ...equip },
  });
  return parseContentSet({
    ...base,
    goods: [
      ...base.goods,
      bagged(HEALING, { mend: { kind: 'potion', healthMaxPct: 50, seconds: 4, belowPct: 50 } }),
      bagged(BURNING, { burningShots: COLD_FIRE }),
      bagged(LESSON, { experienceGainPct: 150 }),
      bagged(COMPANY, { companyHoldSeconds: 600, stopsToDrink: true }),
      bagged(OTHER, { damageDealtPct: 10 }),
      bagged(BITE, { soldierOnly: true, restorePct: { hunger: 40 } }),
      bagged(SIP, { needDrainRelief: { pct: 50, ticks: 720 }, stopsToDrink: true }),
      bagged(RATION, {
        wears: true,
        uses: undefined,
        bundle: {
          base: `bagged_${BITE}`,
          holds: [
            { good: `bagged_${BITE}`, units: 1 },
            { good: `bagged_${SIP}`, units: 1 },
          ],
        },
      }),
    ],
    jobExperience: [
      ...base.jobExperience,
      { typeId: BUILDER_TRACK, id: 'builder_general', jobType: BUILDER, goodTypes: [] },
    ],
  });
}

describe("the seat's men a bag good serves", () => {
  it('counts the takers of each good with one or a free place, by who may use it', () => {
    const content = bagContent();
    const sim = aiSim(1, content);
    placeHq(sim);
    spawnMen(sim, 3, SPEARMAN);
    spawnMen(sim, 2, BOWMAN);
    spawnMen(sim, 4, BUILDER);
    spawnMen(sim, 1, CIVILIST);
    sim.step();
    const ctx = { ...ctxOf(sim), content };
    const use = (good: number) => bagUseOf(sim.world, ctx, SEAT, good);
    expect(use(HEALING)).toEqual({ users: 5, carrying: 0 });
    expect(use(BURNING)).toEqual({ users: 2, carrying: 0 });
    expect(use(LESSON)).toEqual({ users: 4, carrying: 0 });
    expect(use(COMPANY)).toEqual({ users: 4, carrying: 0 });

    const spearmen = [...sim.world.query(Settler)]
      .filter((e) => sim.world.get(e, Settler).jobType === SPEARMAN)
      .sort((a, b) => a - b);
    const fill = (e: Entity | undefined, goods: readonly (number | null)[]): void => {
      if (e === undefined) throw new Error('setup: three spearmen');
      ensureEquipment(sim.world, e);
      const bag = sim.world.mut(e, Equipment);
      bag.misc = bag.misc.map((_, i) => {
        const goodType = goods[i % goods.length] ?? null;
        return goodType === null ? null : { goodType, degreeOfUse: fx.fromInt(0) };
      });
      packBag(sim.world, ctx, e);
    };
    fill(spearmen[0], [HEALING, null]);
    // A full bag has no place for one, so its bearer waits for none.
    fill(spearmen[1], [OTHER]);
    expect(use(HEALING)).toEqual({ users: 4, carrying: 1 });
    // A full bag with a bundle that has room for the good takes it.
    const before = use(SIP).users;
    fill(spearmen[2], [OTHER]);
    expect(use(SIP).users).toBe(before - 1);
    fill(spearmen[2], [BITE, OTHER]);
    expect(use(SIP).users).toBe(before);
  });
});

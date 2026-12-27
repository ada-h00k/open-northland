import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Building, setCustomRules } from '../../../../../src/components/index.js';
import { contentIndex } from '../../../../../src/core/content-index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../src/index.js';
import { constructionBillOf, razeSalvageOf } from '../../../../../src/systems/index.js';
import { nationBillsOf } from '../../../../../src/systems/stores/index.js';
import { lookBuiltBy, namedHouse } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import {
  ctxOf,
  FRANK,
  HOME_L0,
  HOME_L1,
  HOME_L2,
  levelChainContent,
  placeBuiltHome,
  placeSite,
  STONE,
  VIKING,
  WOOD,
} from './support.js';

/**
 * A look may cost its own goods: here the chain (L0 = 1 stone, L1 = 2 stone, L2 = 1 wood) with a `dear`
 * variant of its two lower tiers at 4 stone and 5 wood, which the top tier lacks. Our own rule: the
 * original prices a house by its record, and each of its records draws one look.
 */
const DEAR = 'dear';
const DEAR_L0 = [{ goodType: STONE, amount: 4 }];
const DEAR_L1 = [{ goodType: WOOD, amount: 5 }];
const FRANK_L1 = [{ goodType: STONE, amount: 7 }];

function pricedContent() {
  const base = levelChainContent();
  const dear = (construction: typeof DEAR_L0) => ({ nation: VIKING, variant: DEAR, construction });
  return parseContentSet(
    withLooks({
      ...base,
      tribes: [...base.tribes, { typeId: FRANK, id: 'frank', kind: 'civilization' }],
      buildings: base.buildings.map((b) => {
        if (b.typeId === HOME_L0) return { ...b, looks: [dear(DEAR_L0)] };
        if (b.typeId === HOME_L1)
          return { ...b, looks: [dear(DEAR_L1), { nation: FRANK, construction: FRANK_L1 }] };
        return b;
      }),
    }),
  );
}

function standAsDear(sim: Simulation, house: Entity): Entity {
  const building = sim.world.mut(house, Building);
  building.look = namedHouse(sim.content, building.buildingType, VIKING, DEAR).look;
  return house;
}

describe('constructionSystem - a look with a cost of its own', () => {
  it('is charged from scratch over its own line, beside a house of the default look at the old price', () => {
    const sim = new Simulation({ seed: 1, content: pricedContent() });
    const ctx = ctxOf(sim);
    const site = placeSite(sim, HOME_L1);
    expect(constructionBillOf(sim.world, ctx, site)).toEqual([{ goodType: STONE, amount: 3 }]);
    expect(constructionBillOf(sim.world, ctx, standAsDear(sim, site))).toEqual([...DEAR_L0, ...DEAR_L1]);
  });

  it('is charged for an upgrade what its line raises it to, the default look where a tier lacks it', () => {
    const sim = new Simulation({ seed: 1, content: pricedContent() });
    const jump = standAsDear(sim, placeBuiltHome(sim, HOME_L0, 0));
    sim.enqueueSetup({ kind: 'upgradeBuilding', building: jump, target: HOME_L2 });
    sim.step();
    expect(constructionBillOf(sim.world, ctxOf(sim), jump)).toEqual([{ goodType: WOOD, amount: 6 }]);
  });

  it('rises through the houses its nation builds, and a house left to maps through the shared costs', () => {
    // The dear ground home is the one built now; the plain one stays for maps, as does a dear upper home.
    const base = pricedContent();
    const content = parseContentSet({
      ...base,
      buildingLooks: base.buildingLooks.map((look) => {
        const retired =
          look.set === 'viking' &&
          ((look.typeId === HOME_L0 && look.variant === undefined) ||
            (look.typeId === HOME_L1 && look.variant === DEAR));
        const variant = look.typeId === HOME_L1 && look.variant === DEAR ? 'old' : look.variant;
        return {
          ...look,
          ...(variant === undefined ? {} : { variant }),
          ...(retired ? { mapOnly: true } : {}),
        };
      }),
    });
    const { construction } = contentIndex(content).lookBills;
    expect(construction[lookBuiltBy(content, HOME_L1, VIKING).id]).toEqual([{ goodType: STONE, amount: 6 }]);
    expect(construction[namedHouse(content, HOME_L1, VIKING, 'old').look]).toEqual([
      { goodType: STONE, amount: 1 },
      ...DEAR_L1,
    ]);
  });

  it('leaves half of its own bill when it comes down', () => {
    const sim = new Simulation({ seed: 1, content: pricedContent() });
    const home = standAsDear(sim, placeBuiltHome(sim, HOME_L0, 0));
    expect(razeSalvageOf(sim.world, ctxOf(sim), home)).toEqual([{ goodType: STONE, amount: 2 }]);
  });

  it('prices a plan by the default look of the nation that builds it, at the match factor', () => {
    const sim = new Simulation({ seed: 1, content: pricedContent() });
    const planned = (nation: number | undefined) =>
      nationBillsOf(sim.world, sim.content, nation).get(HOME_L1);
    expect(planned(VIKING)).toEqual([{ goodType: STONE, amount: 3 }]);
    expect(planned(FRANK)).toEqual([{ goodType: STONE, amount: 8 }]);
    expect(planned(undefined)).toEqual(planned(VIKING));
    setCustomRules(sim.world, { buildingCostFactor: 3 });
    expect(planned(FRANK)).toEqual([{ goodType: STONE, amount: 24 }]);
    expect(lookBuiltBy(sim.content, HOME_L1, FRANK).construction).toEqual(FRANK_L1);
  });
});

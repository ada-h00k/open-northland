import { BUILDING_TEMPLE, GOOD_HOLY_OIL } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import type { SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import { describe, expect, it } from 'vitest';
import {
  blessesUnfed,
  templeBlessing,
  templeFireModel,
} from '../../../../src/hud/details-panel/model/temple-fire.js';
import { buildingEntity } from '../../../support/sandbox.js';

const TEMPLE = 100;
const worker = (jobType: number): SnapshotEntity => ({
  id: 1,
  components: { Settler: { tribe: 1, jobType } },
});
const CREW = [worker(JOB_CARRIER), worker(JOB_PRIEST)];

function temple(
  units: number,
  fire: { readonly burning: boolean; readonly doused?: boolean; readonly fuelGood?: number | null },
): SnapshotEntity {
  return buildingEntity(TEMPLE, BUILDING_TEMPLE, {
    components: {
      Stockpile: { amounts: [[GOOD_HOLY_OIL, units]] },
      TempleFire: { doused: false, fuelGood: GOOD_HOLY_OIL, ...fire },
    },
  });
}

describe('templeBlessing', () => {
  it('names what a priests’ temple lacks: a lit fire, a priest, then oil', () => {
    expect(templeBlessing(temple(3, { burning: true }), CREW)).toBe('on');
    expect(templeBlessing(temple(0, { burning: false }), CREW)).toBe('no-oil');
    expect(templeBlessing(temple(0, { burning: false }), [worker(JOB_CARRIER)])).toBe('no-priests');
    const oiled = {
      ...worker(JOB_PRIEST),
      components: { ...worker(JOB_PRIEST).components, BlessingOil: { hitpointsLeft: 1 } },
    };
    expect(templeBlessing(temple(0, { burning: false }), [oiled])).toBe('on');
    expect(templeBlessing(temple(3, { burning: false, doused: true }), [])).toBe('doused');
  });

  it('asks a map-scripted temple for no priest and no oil, and offers no fire to put out', () => {
    const scripted = temple(0, { burning: true, fuelGood: null });
    expect(templeBlessing(scripted, [])).toBe('on');
    expect(blessesUnfed(scripted)).toBe(true);
    expect(templeFireModel(scripted)).toBeNull();
    expect(templeBlessing(temple(0, { burning: false, fuelGood: null }), [])).toBe('damaged');
    expect(blessesUnfed(temple(3, { burning: true }))).toBe(false);
  });
});

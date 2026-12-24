import type { ContentIr } from '@open-northland/content/ir/rows';
import type { GrowingSpriteSheet } from '@open-northland/content/sprite-sheet/index';
import type { FogGhost, PlayedJobOf, RememberedMarkers, SpriteSheet } from '@open-northland/render';
import type { SimEvent } from '@open-northland/sim';
import { expect, it } from 'vitest';
import { type Ent, snapshotOf } from '../../../../world/test/support/snapshot.js';
import type { PresentationPack } from '../../../src/presentation-pack.js';
import {
  bindArtGrowth,
  growStanding,
  loadWorldSpriteSheet,
  showRemembered,
} from '../../../src/runtime/world/sheet.js';

const PLACED_LOOK = 7;
const UPGRADED_LOOK = 9;
const house = (id: number, look: number): Ent => ({
  id,
  components: { Building: { buildingType: 1, look } },
});
const FRANK = 2;
const SARACEN = 4;
const ship = (id: number, tribe: number): Ent => ({ id, components: { Vehicle: { vehicleType: 3, tribe } } });
const snapshot = snapshotOf([
  house(5, PLACED_LOOK),
  house(6, UPGRADED_LOOK),
  house(8, PLACED_LOOK),
  ship(9, FRANK),
  ship(10, SARACEN),
]);

/** A sheet that notes the looks and nations it is asked to draw. */
function askedSheet() {
  const looks: number[][] = [];
  const nations: number[][] = [];
  const sheet = {
    growLooks: async (wanted: Iterable<number>) => void looks.push([...wanted]),
    growVehicles: async (wanted: Iterable<number>) => void nations.push([...wanted]),
  } as unknown as GrowingSpriteSheet;
  return { sheet, looks, nations };
}

it('loads the look of each house placed or upgraded, and the nation of each vehicle created', () => {
  const { sheet, looks, nations } = askedSheet();
  const onEvents = bindArtGrowth(sheet, () => snapshot);
  const events = [
    { kind: 'buildingPlaced', entity: 5 },
    { kind: 'buildingUpgraded', entity: 6 },
    { kind: 'buildingDestroyed', entity: 8 },
    { kind: 'vehicleCreated', entity: 9 },
    { kind: 'vehicleDestroyed', entity: 10 },
  ] as unknown as SimEvent[];
  onEvents(events);
  onEvents([]);
  expect(looks).toEqual([[PLACED_LOOK, UPGRADED_LOOK]]);
  expect(nations).toEqual([[FRANK]]);
});

it('loads every look and nation that stands in a world as it opens', async () => {
  const { sheet, looks, nations } = askedSheet();
  await growStanding(sheet, snapshot);
  expect(looks).toEqual([[PLACED_LOOK, UPGRADED_LOOK]]);
  expect(nations).toEqual([[FRANK, SARACEN]]);
});

it("folds the people of a presentation pack's sheet through the content when the sheet folds none", async () => {
  const VIKING = 1;
  const CIVILIAN = 6;
  const WOMAN = 5;
  const ir = {
    jobs: [
      { typeId: WOMAN, plays: { profession: CIVILIAN, female: true } },
      { typeId: CIVILIAN, plays: { profession: CIVILIAN } },
    ],
  } as ContentIr;
  const art = {} as SpriteSheet;
  const packOf = (sheet: SpriteSheet) => ({ spriteSheet: async () => sheet }) as unknown as PresentationPack;
  const woman = { tribe: VIKING, jobType: CIVILIAN, female: true };
  const { sheet } = await loadWorldSpriteSheet(packOf(art), ir, [], new URLSearchParams());
  expect(sheet.playedJobOf(woman)).toBe(WOMAN);
  // A pack that folds them itself keeps its own fold.
  const own: PlayedJobOf = () => CIVILIAN;
  const kept = await loadWorldSpriteSheet(
    packOf({ ...art, playedJobOf: own }),
    ir,
    [],
    new URLSearchParams(),
  );
  expect(kept.sheet.playedJobOf).toBe(own);
});

it('loads what a remembered fog holds, a razed wonder of a look nothing stands as and a ship sailed off', () => {
  const WONDER_LOOK = 11;
  const ghosts = [
    { ref: 1, kind: 'building', tileX: 0, tileY: 0, look: WONDER_LOOK },
    { ref: 2, kind: 'building', tileX: 4, tileY: 0, look: PLACED_LOOK },
    { ref: 3, kind: 'vehicle', tileX: 8, tileY: 0, tribe: SARACEN },
  ] as unknown as FogGhost[];
  const memory: RememberedMarkers = { markers: (out) => [...out, ...ghosts] };
  const { sheet, looks, nations } = askedSheet();
  showRemembered(sheet, memory);
  expect(looks).toEqual([[WONDER_LOOK, PLACED_LOOK]]);
  expect(nations).toEqual([[SARACEN]]);
});

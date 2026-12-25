import type { ContentIr } from '@open-northland/content/ir/rows';
import type { GrowingSpriteSheet } from '@open-northland/content/sprite-sheet/index';
import type { VehicleArt } from '@open-northland/content/vehicle-gfx/index';
import type {
  FogGhost,
  PlayedJobOf,
  SeatFogMemory,
  SpriteSheet,
  ViewerFogMemory,
} from '@open-northland/render';
import type { SimEvent } from '@open-northland/sim';
import { expect, it } from 'vitest';
import { FogMemories } from '../../../../render/src/data/fog/memories.js';
import { type Ent, snapshotOf } from '../../../../world/test/support/snapshot.js';
import type { PresentationPack } from '../../../src/presentation-pack.js';
import {
  bindArtGrowth,
  growStanding,
  loadWorldSpriteSheet,
  restoreRemembered,
} from '../../../src/runtime/world/sheet.js';

const NODE_WIDTH = 64;
const PLACED_LOOK = 7;
const UPGRADED_LOOK = 9;
const house = (id: number, look: number): Ent => ({
  id,
  components: { Building: { buildingType: 1, look } },
});
const SHIP = 3;
const FRANK = 2;
const SARACEN = 4;
const ship = (id: number, tribe: number): Ent => ({
  id,
  components: { Vehicle: { vehicleType: SHIP, tribe } },
});
const snapshot = snapshotOf([
  house(5, PLACED_LOOK),
  house(6, UPGRADED_LOOK),
  house(8, PLACED_LOOK),
  ship(9, FRANK),
  ship(10, SARACEN),
]);

const shipOf = (tribe: number): VehicleArt => ({ tribe, vehicleType: SHIP });

/** A sheet that notes the looks and vehicles it is asked to draw. */
function askedSheet() {
  const looks: number[][] = [];
  const vehicles: VehicleArt[][] = [];
  const sheet = {
    growLooks: async (wanted: Iterable<number>) => void looks.push([...wanted]),
    growVehicles: async (wanted: Iterable<VehicleArt>) => void vehicles.push([...wanted]),
  } as unknown as GrowingSpriteSheet;
  return { sheet, looks, vehicles };
}

it('loads the look of each house placed or upgraded, and the nation of each vehicle created', () => {
  const { sheet, looks, vehicles } = askedSheet();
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
  expect(vehicles).toEqual([[shipOf(FRANK)]]);
});

it('loads every look and nation that stands in a world as it opens', async () => {
  const { sheet, looks, vehicles } = askedSheet();
  await growStanding(sheet, snapshot);
  expect(looks).toEqual([[PLACED_LOOK, UPGRADED_LOOK]]);
  expect(vehicles).toEqual([[shipOf(FRANK), shipOf(SARACEN)]]);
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

it('loads what every seat of a save remembers, though the renderer holds each until its first view', () => {
  const WONDER_LOOK = 11;
  const seat = (player: number, ghosts: readonly FogGhost[]): SeatFogMemory => ({
    statics: { player, ghosts, reconSeeded: true },
    roads: [],
  });
  const saved: ViewerFogMemory = {
    memories: [
      seat(0, [
        { ref: 1, kind: 'building', tileX: 0, tileY: 0, look: WONDER_LOOK },
        { ref: 2, kind: 'vehicle', tileX: 4, tileY: 0, typeId: 3, tribe: SARACEN },
      ]),
      seat(1, [{ ref: 3, kind: 'vehicle', tileX: 8, tileY: 0, typeId: 3, tribe: FRANK }]),
    ],
  };
  const fog = new FogMemories(NODE_WIDTH);
  const renderer = { restoreFogMemory: (memory: ViewerFogMemory) => fog.restore(memory) };
  const { sheet, looks, vehicles } = askedSheet();
  restoreRemembered(renderer, sheet, saved);
  expect(looks).toEqual([[WONDER_LOOK]]);
  expect(vehicles).toEqual([[shipOf(SARACEN), shipOf(FRANK)]]);
  expect(fog.saved()).toEqual(saved);
});

import { z } from 'zod';
import { TypeId } from '../record.js';
import { BuildingFootprint } from './building-footprint.js';
import { WorkerSlot } from './buildings.js';
import { GoodQuantity } from './goods.js';

/** A set or variant id the pack's `rules/buildings/building-sets.json` assigns; public map API, never renamed. */
export const BuildingLookId = z.string().regex(/^[a-z][a-z0-9_]*$/);

/** A family of looks a map picks a building from (`docs/DATA-PACK.md`, "Building sets"). */
export const BuildingSet = z.strictObject({
  id: BuildingLookId,
  /** The tribe whose buildings the set holds; absent for a set every nation shares (walls, wonders). */
  nation: TypeId.optional(),
});
export type BuildingSet = z.infer<typeof BuildingSet>;

/**
 * One `(set, typeId, variant)` look: the house record that draws the type, the record levels it draws
 * the type at, and the ground, life, cost and posts the type has as this look. A pair holds at most one look
 * without a `variant`.
 */
export const BuildingLook = z.strictObject({
  set: BuildingLookId,
  typeId: TypeId,
  variant: BuildingLookId.optional(),
  record: z.strictObject({ tribeId: TypeId, editName: z.string() }),
  /** Ascending record levels drawing `typeId`; a stage is an index into it. */
  stageLevels: z.array(z.number().int().nonnegative()).min(1),
  /** Placed by maps and scripts only, never offered in a build menu. */
  mapOnly: z.literal(true).optional(),
  /** The record's ground at the first stage, its family body and reserved zone widened over a look of
   *  every other type of the type's upgrade chain in the set (the pipeline's `withLookValues`); absent
   *  for a type no record gives a footprint. */
  footprint: BuildingFootprint.optional(),
  /** The record's max hitpoints at the first stage. */
  hitpoints: z.number().int().positive().optional(),
  /** What raising this tier costs as this look, on top of the tiers below it, where that differs from
   *  the type's `construction`; absent for a look that costs what its type does. */
  construction: z.array(GoodQuantity).optional(),
  /** The type's `workers` with the head counts this look has, where they differ; absent for a look that
   *  employs as many as its type does. */
  workers: z.array(WorkerSlot).optional(),
});
export type BuildingLook = z.infer<typeof BuildingLook>;

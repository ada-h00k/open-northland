import type { VehicleGraphics } from '@open-northland/data';
import {
  GFX_DIR_TO_FACING,
  type SpriteLayer,
  type VehicleBinding,
  type VehicleColourLut,
  type VehicleTribeLooks,
  type VehicleYardSites,
} from '@open-northland/render';
import { components } from '@open-northland/sim';
import type { WorldTribes } from '../catalog/civilizations.js';
import { loadLayer, MissingAtlasError } from '../ir/load.js';
import type { ContentIr } from '../ir/rows.js';
import { loadTextureIfPresent } from '../net.js';
import { oncePerPage } from '../sprite-sheet/page-loads.js';
import { contentUrl } from '../url.js';
import {
  shipSailRanges,
  type VehicleLookOptions,
  vehicleAtlasStems,
  vehicleAttackClipTicks,
  vehicleGraphicsRows,
  vehicleOwnerFamily,
  vehicleTribeLooks,
} from './bindings.js';

/** The ship types of the IR, by the sim's rule (`isShipVehicle`: a type with passenger slots). */
function shipTypes(ir: ContentIr | null): ReadonlySet<number> {
  const ships = new Set<number>();
  for (const row of ir?.vehicles ?? []) {
    if (row.typeId !== undefined && (row.passengerSlots ?? 0) > 0) ships.add(row.typeId);
  }
  return ships;
}

/** The yard houses, each to the vehicle type it launches, with the facing a launched vehicle takes. */
function vehicleYards(ir: ContentIr | null): VehicleYardSites | undefined {
  const vehicleByHouse: Record<number, number> = {};
  let any = false;
  for (const house of ir?.buildings ?? []) {
    if (house.typeId === undefined || house.vehicleType === undefined) continue;
    vehicleByHouse[house.typeId] = house.vehicleType;
    any = true;
  }
  const facing = GFX_DIR_TO_FACING[components.VEHICLE_SPAWN_FACING];
  return any ? { vehicleByHouse, facing } : undefined;
}

/** A vehicle to draw: its people, and its type where that is known. */
export interface VehicleArt {
  readonly tribe: number;
  readonly vehicleType?: number;
}

/** The vehicle half of the sheet: the binding, exactly the family atlases it draws from, and the owner
 *  colour LUT when the pipeline emitted one. */
export interface VehicleSheet {
  readonly binding: VehicleBinding;
  readonly families: Record<string, SpriteLayer>;
  readonly palette: VehicleColourLut | undefined;
  /** Load the bodies of the `wanted` tribes not drawn yet into {@link families} and bind each tribe's looks
   *  in {@link binding} once its own are in, calling `bound` then. A type neither its tribe nor the base
   *  tribe binds brings the first tribe that does. Rejects after the last of them when a body failed to
   *  load, which leaves its tribe alone unbound. */
  grow(wanted: Iterable<VehicleArt>, bound: () => void): Promise<void>;
}

/** The owner-colour LUT of a palette family (`/bobs/<family>.lut.png`, one row per member), its row
 *  count read off the texture; `undefined` when the pipeline hasn't produced it. */
async function loadOwnerLut(
  family: string | undefined,
): Promise<Pick<VehicleColourLut, 'source' | 'colours'> | undefined> {
  if (family === undefined) return undefined;
  const source = await loadTextureIfPresent(contentUrl(`/bobs/${family}.lut.png`));
  if (source === undefined) return undefined;
  return { source, colours: source.pixelHeight };
}

/**
 * Load the vehicle bodies of `tribes`, the first being the world's base tribe, whose looks every other
 * falls back on. A nation's ship libraries run to tens of megabytes decoded, so a nation the world does
 * not field loads only once {@link VehicleSheet.grow} names it. With the ships' owner LUT served, their
 * libraries load as the indexed body instead of the baked first palette.
 */
export async function loadVehicleSheet(ir: ContentIr | null, tribes: WorldTribes): Promise<VehicleSheet> {
  const [baseTribe] = tribes;
  const rows = vehicleGraphicsRows(ir);
  const family = vehicleOwnerFamily(rows);
  const ownerLut = await loadOwnerLut(family);
  const ownerFamily = ownerLut === undefined ? undefined : family;
  const { stems, shadowByStem } = vehicleAtlasStems(rows, ownerFamily);
  const palette = ownerLut === undefined ? undefined : { ...ownerLut, sailRanges: shipSailRanges(stems) };
  const options: VehicleLookOptions = {
    ships: shipTypes(ir),
    attackTicks: vehicleAttackClipTicks(ir),
    ...(ownerFamily !== undefined ? { ownerFamily } : {}),
  };
  const families: Record<string, SpriteLayer> = {};
  const frames = new Map<string, ReadonlySet<number>>();
  const loadBody = oncePerPage(async (stem) => {
    try {
      const layer = await loadLayer(stem, shadowByStem.get(stem));
      const drawable = new Set<number>();
      for (const [id, frame] of layer.atlas.frames) if (frame.width > 0 && frame.height > 0) drawable.add(id);
      frames.set(stem, drawable);
      families[stem] = layer;
    } catch (err) {
      if (!(err instanceof MissingAtlasError)) throw err; // a real decode bug still surfaces
    }
  });
  const byTribe: Record<number, VehicleTribeLooks> = {};
  const rowsOf = (tribe: number): readonly VehicleGraphics[] => rows.filter((row) => row.tribe === tribe);
  const loadBodies = async (tribe: number): Promise<void> => {
    await Promise.all([...vehicleAtlasStems(rowsOf(tribe), ownerFamily).stems].map(loadBody));
  };
  /** Bind `tribe` over its loaded bodies; whether it has vehicles of its own and was not bound yet. */
  const bind = (tribe: number): boolean => {
    const own = rowsOf(tribe);
    if (own.length === 0 || byTribe[tribe] !== undefined) return false;
    byTribe[tribe] = vehicleTribeLooks(own, frames, options, byTribe[baseTribe]);
    return true;
  };
  await Promise.all(tribes.map(loadBodies));
  // In order, the base tribe first, whose drives the others borrow.
  for (const tribe of tribes) bind(tribe);
  const binds = (tribe: number, type: number): boolean =>
    rows.some((row) => row.tribe === tribe && row.vehicleType === type);
  /** The tribes whose looks `art` draws with. */
  const drawnBy = ({ tribe, vehicleType: type }: VehicleArt): number[] => {
    if (type === undefined || binds(tribe, type) || binds(baseTribe, type)) return [tribe];
    const lender = rows.find((row) => row.vehicleType === type)?.tribe;
    return lender === undefined ? [tribe] : [tribe, lender];
  };
  const grow: VehicleSheet['grow'] = async (wanted, bound) => {
    const growing = [...new Set([...wanted].flatMap(drawnBy))].map(async (tribe) => {
      await loadBodies(tribe);
      if (bind(tribe)) bound();
    });
    await Promise.allSettled(growing);
    // Every nation whose bodies came in is bound by now; the first that failed rejects.
    await Promise.all(growing);
  };
  const yards = vehicleYards(ir);
  const binding: VehicleBinding = {
    byTribe,
    fallbackTribe: baseTribe,
    ...(yards !== undefined ? { vehicleYards: yards } : {}),
  };
  return { binding, families, palette, grow };
}

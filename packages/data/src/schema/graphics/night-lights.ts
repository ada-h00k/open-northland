import { z } from 'zod';

/** What shines on a drawn body: a lit window, an open doorway on the ground, a fire of its own, a hung lamp,
 *  or something that glows in a colour of its own, as a spell does. */
export const NightLightKind = z.enum(['window', 'door', 'fire', 'lantern', 'glow']);
export type NightLightKind = z.infer<typeof NightLightKind>;

/** Whether a window's glass is the darker or the lighter part of the pixels inside its outline. */
export const WindowPanes = z.enum(['dark', 'light']);
export type WindowPanes = z.infer<typeof WindowPanes>;

/** `#rrggbb`, lower case. */
const LightColour = z.string().regex(/^#[0-9a-f]{6}$/);

const COORDINATES_PER_CORNER = 2;
const MIN_CORNERS = 3;

/** One opening on a body, traced by hand on the drawn sprite. */
export const NightOpening = z
  .strictObject({
    kind: NightLightKind,
    panes: WindowPanes.optional(),
    /** Its share of a full light, for a gap or a loft dimmer than the rooms; full when absent. */
    strength: z.number().positive().lt(1).optional(),
    /** What a glow shines in. */
    colour: LightColour.optional(),
    /** What it flashes in while someone crafts in the building, by day too: once through them, in order, a
     *  batch. All of a body's openings flash together. */
    workColours: z.array(LightColour).min(1).optional(),
    /** Its corners in order, `x, y` after `x, y`: whole px from the body bob's draw anchor, +y down. */
    outline: z
      .array(z.number().int())
      .min(MIN_CORNERS * COORDINATES_PER_CORNER)
      .refine((outline) => outline.length % COORDINATES_PER_CORNER === 0, 'an outline is x, y pairs'),
  })
  .refine((opening) => (opening.kind === 'window') === (opening.panes !== undefined), {
    message: 'a window names its panes, and nothing else does',
  })
  .refine((opening) => (opening.kind === 'glow') === (opening.colour !== undefined), {
    message: 'a glow names its colour, and nothing else does',
  })
  .refine((opening) => opening.kind !== 'glow' || opening.workColours === undefined, {
    message: 'a glow has no lamplight for work colours to replace',
  });
export type NightOpening = z.infer<typeof NightOpening>;

/** Where one drawn body shines at night, whatever draws it: a building or a map object. A body
 *  with no row, or with no opening, stays dark. Only a building works, so a map object keeps to its lamplight. */
export const NightLights = z.strictObject({
  /** The body bob set, in the form the graphics records' `bmd` takes. */
  bmd: z.string(),
  bobId: z.number().int().nonnegative(),
  openings: z.array(NightOpening),
});
export type NightLights = z.infer<typeof NightLights>;

/** The compass points a ship's hull is drawn at. */
const HULL_HEADINGS = 32;

/** The lantern hung on a vehicle, which no sprite draws: its place at each compass point the hull turns
 *  to, clockwise from the top of the screen, `[x, y]` whole px from the bob's draw anchor, +y down. */
export const VehicleLantern = z.strictObject({
  vehicleType: z.number().int().positive(),
  /** The tribes that draw this type by a body of their own; absent for the one every other tribe draws. */
  tribes: z.array(z.number().int().positive()).min(1).optional(),
  places: z.array(z.tuple([z.number().int(), z.number().int()])).length(HULL_HEADINGS),
});
export type VehicleLantern = z.infer<typeof VehicleLantern>;

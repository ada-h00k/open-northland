import type { Container } from 'pixi.js';

export interface WorldSceneLayers {
  readonly terrain: Container;
  readonly decorShadows: Container;
  readonly decor: Container;
  readonly groundResources: Container;
  readonly roads: Container;
  readonly wakes: Container;
  /** Rain splashes, water rings and ground wisps: over the ground, under the fog and every sprite. */
  readonly weatherGround: Container;
  /** Remembered construction foundations: under the fog, which greys them like the ground. */
  readonly rememberedPlots: Container;
  readonly fog: Container;
  readonly constructionPlots: Container;
  readonly placementWash: Container;
  /** The held building's plot and defence range: on the ground, under the ghost they belong to. */
  readonly placementGround: Container;
  /** A view's own drawing on the map, such as an editor's grid: over the ground and its washes, under
   *  the selection and every sprite. */
  readonly viewOverlay: Container;
  /** The rings running out from blessing priests: on the ground, under the selection drawn over it. */
  readonly blessings: Container;
  /** A sandstorm's sand on the ground: under the fog, like the ground it covers. */
  readonly sandstormGround: Container;
  readonly selection: Container;
  readonly bones: Container;
  readonly sprites: Container;
  /** Sparks and embers of burning shots, over the sprites. */
  readonly embers: Container;
  /** A sandstorm's dust in the air: over everyone in it, under the marks that name them. */
  readonly sandstormAir: Container;
  /** The marks of units a standing sprite hides, over the sprites and under every marker layer. */
  readonly occlusionGhosts: Container;
  /** In the see-through view, the outlines of every vehicle and of the houses that are picked, hovered or
   *  selected: over the faded sprites that would cover them. */
  readonly raisedOutlines: Container;
  /** The lines between queued orders: over the sprites, so a wood does not swallow them. */
  readonly orderPaths: Container;
  /** Over the sprites: an order's acknowledgement or a refused goal must not hide behind the rock or tree
   *  it marks. */
  readonly orderMarkers: Container;
  /** Flat stains beneath fog, selection and every actor. */
  readonly bloodGround: Container;
  /** Prints in snow and sand, over the stains and under the fog and every actor. */
  readonly footprints: Container;
  readonly constructionSigns: Container;
  readonly bubbles: Container;
  readonly experienceStars: Container;
  readonly hearts: Container;
  readonly importMarkers: Container;
  readonly groupNumbers: Container;
  /** A barracks' rally banner: over every sprite, so the soldiers gathered on it never hide it. */
  readonly rallyBanners: Container;
  /** A view's own marks over the things they name, such as an editor's owner pennants: over every
   *  sprite and under the pings. */
  readonly viewMarks: Container;
  /** A player's map pings: over every sprite and mark, so a ping behind a building still shows. */
  readonly mapPings: Container;
  readonly geometryDebug: Container;
}

/** Mount back to front. This order is the z-order: the world layer does not sort. */
export function mountPainterOrder(world: Container, layers: WorldSceneLayers): void {
  world.addChild(
    layers.terrain,
    layers.decorShadows,
    layers.decor,
    layers.roads,
    layers.groundResources,
    layers.bloodGround,
    layers.footprints,
    layers.wakes,
    layers.weatherGround,
    layers.blessings,
    layers.sandstormGround,
    layers.rememberedPlots,
    layers.fog,
    layers.constructionPlots,
    layers.placementWash,
    layers.placementGround,
    layers.viewOverlay,
    layers.selection,
    layers.bones,
    layers.sprites,
    layers.embers,
    layers.sandstormAir,
    layers.occlusionGhosts,
    layers.raisedOutlines,
    layers.orderPaths,
    layers.orderMarkers,
    layers.constructionSigns,
    layers.bubbles,
    layers.experienceStars,
    layers.hearts,
    layers.importMarkers,
    layers.groupNumbers,
    layers.rallyBanners,
    layers.viewMarks,
    layers.mapPings,
    layers.geometryDebug,
  );
}

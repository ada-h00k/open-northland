import type { SimEvent, WorldSnapshot } from '@open-northland/sim';
import type { Container, Texture } from 'pixi.js';
import type { FootfallGround } from '../../data/effects/index.js';
import type { LightSiteList } from '../../data/lighting/light-sites.js';
import type { Viewport } from '../../data/projection/index.js';
import { type ImportMarker, importMarkersOf } from '../../data/scene/import-markers.js';
import { OverheadColumn } from '../../data/scene/overhead-column.js';
import type { ElevationField, WaterField } from '../../data/terrain/index.js';
import type { ViewDetail } from '../../data/view-detail.js';
import type { WindSway } from '../../data/weather/climate.js';
import { BloodLayer } from '../blood/layer.js';
import type { FallenBody } from '../building-damage/building-damage.js';
import type { DamageEffectTextures } from '../building-damage/effect-textures.js';
import { CollapseLayer, type WreckAnchor } from '../demolition/collapse-layer.js';
import { IceLayer } from '../overlays/body-effects/ice-layer.js';
import { LightningLayer } from '../overlays/body-effects/lightning-layer.js';
import { FallingSkeletons } from '../overlays/falling-skeletons.js';
import { FamilyEffectsLayer } from '../overlays/family-effects-layer.js';
import { FootfallLayer } from '../overlays/footfall-layer.js';
import {
  AmuletArcLayer,
  BadgeLayer,
  BlessingGlowLayer,
  type BuildingSignGfx,
  BurningShotLayer,
  CombatEffectsLayer,
  type ConstructionSign,
  ConstructionSignLayer,
  DeflectionLayer,
  DodgeBlurLayer,
  type DoorBadge,
  DraughtGlowLayer,
  type ExperienceStar,
  type ExperienceStarGfx,
  ExperienceStarLayer,
  type GeometryDebugItem,
  GeometryDebugLayer,
  GlimpseLayer,
  GroupNumberLayer,
  type ImportMarkerGfx,
  ImportMarkerLayer,
  type LifeHeart,
  LifeHeartLayer,
  type LostGoalMarker,
  type MapPing,
  MapPingLayer,
  MendingGlowLayer,
  type OrderMarker,
  OrderMarkerLayer,
  type OrderPath,
  OrderPathLayer,
  type RallyBanner,
  RallyBannerLayer,
  type RiteCrafts,
  RiteLightLayer,
  type SettlerBubble,
  type SettlerBubbleGfx,
  SettlerBubbleLayer,
  ShipWakeLayer,
  ShotLayer,
  StunStarLayer,
  TaxGlintLayer,
  WindTrailLayer,
} from '../overlays/index.js';
import { SelectionLayer } from '../selection/layer.js';
import type { RangeRing } from '../selection/range-ring.js';
import type { SelectionStyle } from '../selection/style.js';
import type { DrawnGeometry, DrawnWalker, ShipAfloat } from '../sprite-pool/index.js';
import type { SpriteSheet } from '../textures/sprite-sheet.js';
import type { TextureCache } from '../textures/texture-cache.js';
import { type CombatBonesGfx, NO_BADGES, NO_BUBBLES, NO_HEARTS, NO_SIGNS, NO_STARS } from './frame.js';
import type { WorldSceneLayers } from './painter-order.js';

/** The marks the world draws on its entities rather than as entities. */

const NO_MARKERS: readonly ImportMarker[] = [];
const NO_WALKERS: readonly DrawnWalker[] = [];

export type MarkSlots = Pick<
  WorldSceneLayers,
  | 'wakes'
  | 'blessings'
  | 'selection'
  | 'orderPaths'
  | 'orderMarkers'
  | 'embers'
  | 'bones'
  | 'bloodGround'
  | 'footprints'
  | 'constructionSigns'
  | 'bubbles'
  | 'experienceStars'
  | 'hearts'
  | 'importMarkers'
  | 'groupNumbers'
  | 'rallyBanners'
  | 'mapPings'
  | 'geometryDebug'
>;

/** One frame's inputs for the marks. Every list is required: an empty one retires that mark's nodes. */
export interface WorldMarksFrame {
  readonly snapshot: WorldSnapshot;
  readonly zoom: number;
  /** What the view's scale leaves to draw; a dropped mark's list is read as empty. */
  readonly detail: ViewDetail;
  readonly selectionStyle?: SelectionStyle;
  readonly drawn: DrawnGeometry;
  readonly elevation: ElevationField;
  /** The sprite cull box the screen-bounded marks cull against. */
  readonly viewport: Viewport;
  readonly screenViewport?: Viewport;
  readonly fogVisible?: ((x: number, y: number) => boolean) | undefined;
  readonly fogExplored?: ((x: number, y: number) => boolean) | undefined;
  /** The weather's wind this frame. */
  readonly wind: WindSway;
  /** Interpolated render clock (`tick + alpha`) so fades, demolition and plumes glide at any frame rate. */
  readonly renderTime: number;
  /** The drawn ships, off the pool's culled draw list. */
  readonly ships: readonly ShipAfloat[];
  /** The drawn humans on the map ground, off the pool's culled draw list. */
  readonly walkers: readonly DrawnWalker[];
  /** The people hidden from the viewer, whom the pool withholds. */
  readonly hidden: ReadonlySet<number>;
  /** Whether a road runs over a node. */
  readonly roadAt: (hx: number, hy: number) => boolean;
  /** The rain wetness 0..1 the ground shows at a node. */
  readonly wetAt: (hx: number, hy: number) => number;
  /** The map's water mask the wakes fade off. */
  readonly water: WaterField;
  readonly selection: ReadonlySet<number>;
  readonly flagged: ReadonlySet<number>;
  readonly focused: ReadonlySet<number>;
  readonly rangeRings: readonly RangeRing[];
  readonly orderPaths: readonly OrderPath[];
  readonly orderMarkers: readonly OrderMarker[];
  readonly mapPings: readonly MapPing[];
  readonly rallyBanners: readonly RallyBanner[];
  /** Wall-clock seconds, the banner cloth's clock. */
  readonly clothSeconds: number;
  readonly lostGoals: readonly LostGoalMarker[];
  readonly lostGoalPulse: number;
  readonly doorBadges: readonly DoorBadge[];
  readonly constructionSigns: readonly ConstructionSign[];
  readonly settlerBubbles: readonly SettlerBubble[];
  readonly lifeHearts: readonly LifeHeart[];
  readonly experienceStars: readonly ExperienceStar[];
  /** Entity id → the numbers of its control groups; empty when the player turned the numbers off. */
  readonly groupNumbers: ReadonlyMap<number, readonly string[]>;
}

interface EventLayer {
  ingest(events: readonly SimEvent[], tick: number, snapshot?: WorldSnapshot): void;
}

export class WorldMarks {
  private readonly wakes = new ShipWakeLayer();
  private readonly selection = new SelectionLayer();
  private readonly orderPaths = new OrderPathLayer();
  private readonly orderMarkers = new OrderMarkerLayer();
  private readonly mapPings: MapPingLayer;
  private readonly rallyBanners: RallyBannerLayer;
  private readonly effects: CombatEffectsLayer;
  private readonly blood: BloodLayer;
  /** A razed building's reverse-construction transient. Its nodes live inside the depth-sorted sprite
   *  layer rather than a slot of their own, so fighters still occlude around the falling body. */
  private readonly collapses: CollapseLayer;
  /** A siege shot's stone, shadow, trail and landing smoke; in the depth-sorted sprite layer like the
   *  collapses. */
  private readonly shots: ShotLayer;
  private readonly burningShots: BurningShotLayer;
  /** The arrows a shield blocked, glancing off to the ground; in the depth-sorted sprite layer. */
  private readonly deflections: DeflectionLayer;
  private readonly dodgeBlurs: DodgeBlurLayer;
  /** Sign chains and garrison flags. Also inside the depth-sorted sprite layer, so a settler walking in
   *  front of a chain occludes it. */
  private readonly badges: BadgeLayer;
  private readonly familyEffects: FamilyEffectsLayer;
  private readonly draughtGlows: DraughtGlowLayer;
  private readonly blessings: BlessingGlowLayer;
  private readonly riteLights: RiteLightLayer;
  private readonly taxGlints: TaxGlintLayer;
  private readonly amuletArcs: AmuletArcLayer;
  private readonly stunStars: StunStarLayer;
  private readonly mendingGlows: MendingGlowLayer;
  private readonly ice: IceLayer;
  private readonly lightning: LightningLayer;
  private equipmentEffects = true;
  private readonly windTrails: WindTrailLayer;
  private readonly glimpses: GlimpseLayer;
  /** Prints in their own ground slot, dust in the depth-sorted sprite layer. */
  private readonly footfall: FootfallLayer;
  private readonly constructionSigns: ConstructionSignLayer;
  private readonly bubbles = new SettlerBubbleLayer();
  private readonly hearts = new LifeHeartLayer();
  private readonly experienceStars = new ExperienceStarLayer();
  private readonly importMarkers = new ImportMarkerLayer();
  /** The icons each person wears over his head this frame, which stack them in one column. */
  private readonly column = new OverheadColumn();
  private readonly groupNumbers = new GroupNumberLayer();
  private readonly geometryDebug = new GeometryDebugLayer();
  readonly slots: MarkSlots;
  /** The layers that read sim events, in the order they take them. */
  private readonly eventLayers: readonly EventLayer[];
  /** Every layer, in the order {@link destroy} frees them. One left out leaks its GPU objects. */
  private readonly layers: readonly { destroy(): void }[];

  constructor(
    spriteLayer: Container,
    private readonly textures: TextureCache,
    sheet: SpriteSheet | undefined,
    playerColourOf?: (player: number) => number,
    captureDamage?: (ref: number) => readonly FallenBody[] | undefined,
    wreckAnchor?: (ref: number) => WreckAnchor | undefined,
    mapPingPin?: Texture,
    rallyBanner?: Texture,
    fireArt?: () => DamageEffectTextures,
  ) {
    this.mapPings = new MapPingLayer(mapPingPin);
    this.rallyBanners = new RallyBannerLayer(rallyBanner);
    this.blood = new BloodLayer(spriteLayer, sheet?.tribeMarks);
    this.effects = new CombatEffectsLayer(
      new FallingSkeletons(spriteLayer, textures),
      (sprite, id, groundY, lift) => this.blood.surfaces.restore(sprite, id, groundY, lift),
    );
    this.blood.groundSurfaces = this.effects.groundContainer;
    this.collapses = new CollapseLayer(
      spriteLayer,
      textures,
      sheet,
      captureDamage,
      wreckAnchor,
      playerColourOf,
    );
    this.shots = new ShotLayer(spriteLayer, textures, sheet);
    this.burningShots = new BurningShotLayer(spriteLayer, fireArt);
    this.deflections = new DeflectionLayer(spriteLayer, textures, sheet);
    this.dodgeBlurs = new DodgeBlurLayer(spriteLayer);
    this.familyEffects = new FamilyEffectsLayer(spriteLayer, textures, sheet);
    this.draughtGlows = new DraughtGlowLayer(spriteLayer);
    this.blessings = new BlessingGlowLayer(spriteLayer);
    this.riteLights = new RiteLightLayer(spriteLayer);
    this.taxGlints = new TaxGlintLayer(spriteLayer);
    this.amuletArcs = new AmuletArcLayer(spriteLayer);
    this.stunStars = new StunStarLayer(spriteLayer);
    this.mendingGlows = new MendingGlowLayer(spriteLayer);
    this.ice = new IceLayer(spriteLayer);
    this.lightning = new LightningLayer(spriteLayer, textures);
    this.windTrails = new WindTrailLayer(spriteLayer);
    this.glimpses = new GlimpseLayer(spriteLayer, sheet);
    this.footfall = new FootfallLayer(spriteLayer, textures, sheet);
    this.badges = new BadgeLayer(spriteLayer, playerColourOf);
    this.constructionSigns = new ConstructionSignLayer(playerColourOf);
    this.slots = {
      wakes: this.wakes.container,
      blessings: this.blessings.container,
      selection: this.selection.container,
      orderPaths: this.orderPaths.container,
      orderMarkers: this.orderMarkers.container,
      embers: this.burningShots.embers,
      bones: this.effects.groundContainer,
      bloodGround: this.blood.groundContainer,
      footprints: this.footfall.container,
      constructionSigns: this.constructionSigns.container,
      bubbles: this.bubbles.container,
      experienceStars: this.experienceStars.container,
      hearts: this.hearts.container,
      importMarkers: this.importMarkers.container,
      groupNumbers: this.groupNumbers.container,
      rallyBanners: this.rallyBanners.container,
      mapPings: this.mapPings.container,
      geometryDebug: this.geometryDebug.container,
    };
    this.eventLayers = [
      this.blood,
      this.effects,
      this.collapses,
      this.shots,
      this.burningShots,
      this.deflections,
      this.dodgeBlurs,
      this.familyEffects,
      this.draughtGlows,
      this.blessings,
      this.riteLights,
      this.taxGlints,
      this.ice,
      this.lightning,
    ];
    this.layers = [
      this.wakes,
      this.selection,
      this.orderPaths,
      this.orderMarkers,
      this.mapPings,
      this.rallyBanners,
      this.effects,
      this.blood,
      this.collapses,
      this.shots,
      this.burningShots,
      this.deflections,
      this.dodgeBlurs,
      this.badges,
      this.familyEffects,
      this.draughtGlows,
      this.blessings,
      this.riteLights,
      this.taxGlints,
      this.amuletArcs,
      this.stunStars,
      this.mendingGlows,
      this.ice,
      this.lightning,
      this.windTrails,
      this.glimpses,
      this.footfall,
      this.constructionSigns,
      this.bubbles,
      this.hearts,
      this.experienceStars,
      this.importMarkers,
      this.groupNumbers,
      this.geometryDebug,
    ];
  }

  /** Fold this frame's sim events into the event-driven layers; `tick` is the integer sim tick they
   *  decay against. */
  ingest(events: readonly SimEvent[], tick: number, snapshot?: WorldSnapshot): void {
    for (const layer of this.eventLayers) layer.ingest(events, tick, snapshot);
  }

  /** Call once per map; `null` leaves every step without a mark. */
  setFootfallGround(ground: FootfallGround | null): void {
    this.footfall.setGround(ground);
  }

  setBloodEnabled(enabled: boolean): void {
    this.blood.setEnabled(enabled);
  }

  /** Good type → the colour a sip of it glows in; `null` shows no sip. */
  setDraughtGlowColours(colourOfGood: ReadonlyMap<number, number> | null): void {
    this.draughtGlows.setColours(colourOfGood);
  }

  setEquipmentEffects(shown: boolean): void {
    this.equipmentEffects = shown;
  }

  /** Good type → the colour of the arc round a carrier of that amulet; `null` draws none. */
  setAmuletArcColours(colourOfGood: ReadonlyMap<number, number> | null): void {
    this.amuletArcs.setColours(colourOfGood);
  }

  /** The goods whose live carrier trails wind as it walks; `null` trails none. */
  setWindTrailGoods(goods: ReadonlySet<number> | null): void {
    this.windTrails.setGoods(goods);
  }

  /** Each building type that crafts with its craftsmen's jobs, whom a golden age lights. */
  setRiteCrafts(crafts: RiteCrafts): void {
    this.riteLights.setCrafts(crafts);
  }

  setBonesFade(fades: boolean): void {
    this.effects.setBonesFade(fades);
  }

  setBonesGfx(gfx: CombatBonesGfx | null): void {
    this.lightning.setSkeleton(gfx?.falling, gfx?.scale);
    this.effects.setBonesGfx(
      gfx === null ? undefined : { ...gfx, scale: gfx.scale ?? 1, textures: this.textures },
    );
  }

  /** The debris a wrecked cart or catapult scatters over its ruin nodes; `null` draws the procedural planks. */
  setWreckGfx(gfx: CombatBonesGfx | null): void {
    this.effects.setWreckGfx(
      gfx === null ? undefined : { ...gfx, scale: gfx.scale ?? 1, textures: this.textures },
    );
  }

  /** `null` leaves the bubble layer drawing nothing. */
  setBubbleGfx(gfx: SettlerBubbleGfx | null): void {
    this.bubbles.setGfx(gfx === null ? undefined : { ...gfx, textures: this.textures });
  }

  /** The one star art draws experience and stuns; `null` leaves both layers drawing nothing. */
  setExperienceStarGfx(gfx: ExperienceStarGfx | null): void {
    this.experienceStars.setGfx(gfx === null ? undefined : { ...gfx, textures: this.textures });
    this.stunStars.setGfx(gfx);
  }

  /** `null` leaves the import-marker layer drawing nothing. */
  setImportMarkerGfx(gfx: ImportMarkerGfx | null): void {
    this.importMarkers.setGfx(gfx === null ? undefined : { ...gfx, textures: this.textures });
  }

  /** Both sign layers read the one art set, so a door badge and a site stand cannot disagree. */
  setSignGfx(gfx: BuildingSignGfx | null): void {
    const signGfx = gfx === null ? undefined : { ...gfx, textures: this.textures };
    this.badges.setGfx(signGfx);
    this.constructionSigns.setGfx(signGfx);
  }

  setGeometryDebug(items: readonly GeometryDebugItem[] | null, elevation: ElevationField): void {
    this.geometryDebug.set(items, elevation);
  }

  draw(frame: WorldMarksFrame): void {
    const { drawn, elevation, viewport, renderTime } = frame;
    this.wakes.draw(frame.ships, drawn, frame.water, renderTime);
    this.selection.draw(
      {
        snapshot: frame.snapshot,
        drawn,
        elevation,
        zoom: frame.zoom,
        selectionStyle: frame.selectionStyle,
      },
      frame.selection,
      frame.flagged,
      frame.rangeRings,
      frame.focused,
    );
    this.orderPaths.draw(frame.orderPaths, drawn, elevation, frame.zoom, frame.screenViewport ?? viewport);
    this.orderMarkers.draw(frame.orderMarkers, frame.lostGoals, frame.lostGoalPulse, elevation, viewport);
    this.mapPings.draw(frame.mapPings, elevation, viewport);
    this.rallyBanners.draw(frame.rallyBanners, elevation, viewport, frame.clothSeconds);
    this.effects.draw(frame);
    this.blood.draw(frame);
    this.collapses.draw(elevation, viewport, renderTime);
    this.shots.draw({ snapshot: frame.snapshot, drawn, elevation, viewport, renderTime });
    this.burningShots.draw({
      snapshot: frame.snapshot,
      drawn,
      elevation,
      viewport,
      screenViewport: frame.screenViewport,
      detail: frame.detail,
      fogVisible: frame.fogVisible,
      wind: frame.wind,
      renderTime,
    });
    this.deflections.draw(frame);
    const detail = frame.detail;
    this.dodgeBlurs.draw({ drawn, viewport, renderTime, shown: detail.personMarks });
    this.badges.draw(frame.doorBadges, elevation, viewport, renderTime, detail.buildingSigns);
    this.familyEffects.draw(frame);
    this.draughtGlows.draw({ drawn, viewport, renderTime });
    this.blessings.draw({ drawn, viewport, renderTime, lights: detail.personMarks });
    // The shafts of light fall in every detail tier: they are brief, and show a rite called and a death turned away.
    this.riteLights.draw({
      snapshot: frame.snapshot,
      walkers: detail.personMarks ? frame.walkers : NO_WALKERS,
      badges: detail.personMarks && detail.buildingSigns ? frame.doorBadges : NO_BADGES,
      elevation,
      drawn,
      viewport,
      renderTime,
    });
    this.taxGlints.draw({ drawn, viewport, renderTime, shown: detail.personMarks });
    this.amuletArcs.draw({
      snapshot: frame.snapshot,
      walkers: this.equipmentEffects && detail.amuletArcs ? frame.walkers : NO_WALKERS,
      drawn,
      viewport,
      renderTime,
    });
    // Drawn in every detail tier: the ice is what shows a frozen body cannot act, however far out.
    this.ice.draw({ snapshot: frame.snapshot, walkers: frame.walkers, drawn, viewport, renderTime });
    this.lightning.draw({
      snapshot: frame.snapshot,
      walkers: frame.walkers,
      drawn,
      elevation,
      viewport,
      fogVisible: frame.fogVisible,
      arcs: detail.personMarks,
      renderTime,
    });
    this.stunStars.draw({
      snapshot: frame.snapshot,
      walkers: detail.personMarks ? frame.walkers : NO_WALKERS,
      drawn,
      viewport,
      renderTime,
    });
    this.mendingGlows.draw({
      snapshot: frame.snapshot,
      walkers: detail.personMarks ? frame.walkers : NO_WALKERS,
      drawn,
      viewport,
      renderTime,
    });
    if (this.equipmentEffects && detail.windTrails)
      this.windTrails.draw({ snapshot: frame.snapshot, walkers: frame.walkers, drawn, viewport, renderTime });
    else this.windTrails.clear();
    this.glimpses.draw(frame);
    this.footfall.draw({
      snapshot: frame.snapshot,
      walkers: detail.footfalls ? frame.walkers : NO_WALKERS,
      roadAt: frame.roadAt,
      wetAt: frame.wetAt,
      elevation,
      viewport,
      renderTime,
    });
    this.constructionSigns.draw(
      detail.buildingSigns ? frame.constructionSigns : NO_SIGNS,
      elevation,
      viewport,
    );
    const settlerBubbles = detail.personMarks ? frame.settlerBubbles : NO_BUBBLES;
    const lifeHearts = detail.personMarks ? frame.lifeHearts : NO_HEARTS;
    const experienceStars = detail.personMarks ? frame.experienceStars : NO_STARS;
    const column = this.column;
    column.clear();
    if (this.experienceStars.drawsStars) {
      for (const star of experienceStars) {
        if (star.weaponTier > 0) column.wear(star.id, 'weaponStar');
        if (star.jobTier > 0) column.wear(star.id, 'jobStar');
      }
    }
    for (const heart of lifeHearts) column.wear(heart.id, 'heart');
    if (this.bubbles.drawsBubbles) for (const bubble of settlerBubbles) column.wear(bubble.id, 'bubble');
    const exempt = this.importMarkers.exempt;
    const markers = exempt === undefined ? NO_MARKERS : importMarkersOf(frame.snapshot, exempt);
    this.bubbles.draw({ bubbles: settlerBubbles, drawn, elevation, column }, viewport);
    this.experienceStars.draw({ stars: experienceStars, drawn, elevation, column }, viewport);
    this.hearts.draw({ hearts: lifeHearts, drawn, elevation, column }, viewport);
    this.importMarkers.draw({ markers, drawn, elevation, column }, viewport);
    this.groupNumbers.draw(
      { snapshot: frame.snapshot, drawn, zoom: frame.zoom },
      frame.groupNumbers,
      viewport,
    );
  }

  /** Append what the burning shots lit in the last drawn frame. */
  collectLights(out: LightSiteList): void {
    this.burningShots.collectLights(out);
  }

  destroy(): void {
    for (const layer of this.layers) layer.destroy();
  }
}

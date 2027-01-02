import {
  type AtlasFrame,
  createHumanPaletteColours,
  createHumanPaletteIdentity,
  type DrawableFrame,
  type DrawableResource,
  type DrawItem,
  drawableFrame,
  GLOW_PALETTE_INDEX,
  HUMAN_PALETTE_BYTES,
  HumanPaletteCache,
  type HumanPaletteColours,
  humanPaletteIdentity,
  isDrawableResource,
  liftDarkGlowColour,
  type PaletteLut,
  type ResolvedLayer,
  readable2dContext,
  type SpriteSheet,
  vehicleLutRow,
  vehiclePalette,
} from '@open-northland/render';

/** One atlas frame as a 2d canvas can draw it: the image and the rect to take from it. */
export interface FigureFrameImage {
  readonly image: DrawableResource;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Pixels of recoloured frames kept, 16 MB of them; past it the next figure empties the store. */
const RECOLOURED_STORE_PX = 4 * 1024 * 1024;
/** A LUT's column count: one per palette index. */
const LUT_WIDTH = 256;
const CHANNELS = 4;
const RGB = 3;
/** Bytes an indexed pixel keeps: its palette index and its coverage. */
const INDEXED_BYTES = 2;
/** Indexed frames kept for recolouring, in bytes; past it the store empties and refills. Reading a frame
 *  back from its atlas costs several times the recolour itself, and a figure's clip comes round again. */
const INDEXED_STORE_BYTES = 16 * 1024 * 1024;

/** The indexed layout's coverage channel: red carries the palette index, and the sheet is opaque. */
const COVERAGE_CHANNEL = 1;

/** The frame's palette index and coverage per pixel, read exactly from its opaque atlas RGBA. */
function indexedPixels(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array((rgba.length / CHANNELS) * INDEXED_BYTES);
  for (let px = 0, i = 0; i < rgba.length; px += INDEXED_BYTES, i += CHANNELS) {
    out[px] = rgba[i] ?? 0;
    out[px + 1] = rgba[i + COVERAGE_CHANNEL] ?? 0;
  }
  return out;
}

/** Recolour indexed pixels through an RGB palette into `out` (RGBA, zeroed); an uncovered pixel stays clear. */
function recolourPixels(indexed: Uint8Array, colours: Uint8Array, out: Uint8ClampedArray): void {
  for (let px = 0, i = 0; px < indexed.length; px += INDEXED_BYTES, i += CHANNELS) {
    const coverage = indexed[px + 1] ?? 0;
    if (coverage === 0) continue;
    const at = (indexed[px] ?? 0) * RGB;
    out[i] = colours[at] ?? 0;
    out[i + 1] = colours[at + 1] ?? 0;
    out[i + 2] = colours[at + 2] ?? 0;
    out[i + 3] = coverage;
  }
}

/** A palette whose every index takes `source`'s glow colour ({@link GLOW_PALETTE_INDEX}), so a recolour
 *  through it keeps only the frame's coverage. */
function flatGlowPalette(source: Uint8Array): Uint8Array {
  const colour = source.subarray(GLOW_PALETTE_INDEX * RGB, (GLOW_PALETTE_INDEX + 1) * RGB);
  const flat = new Uint8Array(HUMAN_PALETTE_BYTES);
  for (let at = 0; at < flat.length; at += RGB) flat.set(colour, at);
  return flat;
}

/**
 * The palette `layer` is recoloured through: `glow` for a hero glow copy, else the head or body palette,
 * or none for a baked look. Null leaves the layer out: a shadow, whose page holds a mask for the map's
 * shadow pass, and a glow copy of a look without palettes, which the map leaves out too.
 */
function layerColours(
  layer: ResolvedLayer,
  palettes: HumanPaletteColours | undefined,
  glow: Uint8Array | undefined,
): Uint8Array | undefined | null {
  if (layer.shadow === true) return null;
  if (layer.glow !== undefined) return glow ?? null;
  if (palettes === undefined) return undefined;
  return layer.head === true ? palettes.head : palettes.body;
}

/**
 * The palettes a figure's layers are recoloured through: an indexed human's own composed palettes, the
 * ship LUT row of an indexed vehicle, or none for a baked look.
 */
class FigurePalettes {
  private readonly humans: HumanPaletteCache | undefined;
  private readonly identity = createHumanPaletteIdentity({ body: '', head: '', random: [] });
  private readonly lutRows = new Map<PaletteLut, LutRowColours>();
  private readonly teamGlows = new Map<number, Uint8Array>();
  private readonly ownGlows = new WeakMap<Uint8Array, Uint8Array>();

  constructor(private readonly sheet: SpriteSheet | undefined) {
    const book = sheet?.palette?.book;
    this.humans = book === undefined ? undefined : new HumanPaletteCache(book);
  }

  /** A hero glow's flat palette for `item`, whose own palettes are `colours`: a human reads its owner's
   *  team ramp, which its own rolled palettes may have recoloured, and any other look its own body
   *  palette, as the map's glow does. */
  glow(item: DrawItem, colours: HumanPaletteColours): Uint8Array {
    const book = this.sheet?.palette?.book;
    if (item.kind !== 'settler' || book === undefined) {
      let flat = this.ownGlows.get(colours.body);
      if (flat === undefined) {
        flat = flatGlowPalette(colours.body);
        this.ownGlows.set(colours.body, flat);
      }
      return flat;
    }
    const player = item.player ?? 0;
    let flat = this.teamGlows.get(player);
    if (flat === undefined) {
      const team = createHumanPaletteColours();
      book.composeTeam(player, team);
      liftDarkGlowColour(team.body);
      flat = flatGlowPalette(team.body);
      this.teamGlows.set(player, flat);
    }
    return flat;
  }

  of(item: DrawItem): HumanPaletteColours | undefined {
    if (this.humans !== undefined && humanPaletteIdentity(this.sheet, item, this.identity)) {
      return this.humans.colours(item.ref, this.identity);
    }
    if (item.kind !== 'vehicle') return undefined;
    const palette = vehiclePalette(this.sheet, item);
    if (palette === undefined) return undefined;
    let rows = this.lutRows.get(palette);
    if (rows === undefined) {
      rows = new LutRowColours(palette);
      this.lutRows.set(palette, rows);
    }
    return rows.row(vehicleLutRow(palette, item.player)) ?? undefined;
  }
}

/** A served LUT texture's rows as palettes, read back once and kept per row. */
class LutRowColours {
  private pixels: ImageData | null | undefined;
  private readonly rows = new Map<number, HumanPaletteColours | null>();

  constructor(private readonly palette: PaletteLut) {}

  row(row: number): HumanPaletteColours | null {
    const held = this.rows.get(row);
    if (held !== undefined) return held;
    const pixels = this.read();
    let colours: HumanPaletteColours | null = null;
    if (pixels !== null) {
      const rgb = new Uint8Array(HUMAN_PALETTE_BYTES);
      const start = Math.min(Math.max(row, 0), pixels.height - 1) * LUT_WIDTH * CHANNELS;
      for (let i = 0; i < LUT_WIDTH; i++) {
        rgb[i * RGB] = pixels.data[start + i * CHANNELS] ?? 0;
        rgb[i * RGB + 1] = pixels.data[start + i * CHANNELS + 1] ?? 0;
        rgb[i * RGB + 2] = pixels.data[start + i * CHANNELS + 2] ?? 0;
      }
      colours = { body: rgb, head: rgb };
    }
    this.rows.set(row, colours);
    return colours;
  }

  private read(): ImageData | null {
    if (this.pixels !== undefined) return this.pixels;
    this.pixels = null;
    const resource: unknown = this.palette.source.resource;
    if (!isDrawableResource(resource)) return null;
    const ctx = readable2dContext(LUT_WIDTH, this.palette.colours);
    if (ctx === null) return null;
    ctx.drawImage(resource, 0, 0);
    this.pixels = ctx.getImageData(0, 0, LUT_WIDTH, this.palette.colours);
    return this.pixels;
  }
}

/**
 * Settler or vehicle frames for 2d canvases. A baked look's frame is its atlas image; an indexed look's
 * frame is recoloured on the CPU through its palette, as the paletted shader does on the GPU, and cached
 * per (frame, palette). Every settler rolls its own palette, so each animation step of each figure is a
 * recolour of its own. Nothing here needs the GPU, so a DOM element can draw the figure the map draws.
 */
export class FigureFrames {
  private readonly recoloured = new Map<AtlasFrame, Map<Uint8Array, FigureFrameImage | null>>();
  private recolouredPx = 0;
  private board: ReturnType<typeof readable2dContext> = null;
  /** A baked look's frame as one stable image, so a painter can tell an unchanged picture by identity. */
  private readonly baked = new WeakMap<AtlasFrame, FigureFrameImage>();
  private readonly indexed = new Map<AtlasFrame, Uint8Array | null>();
  private indexedBytes = 0;
  private readonly palettes: FigurePalettes;
  private readonly drawImages: (FigureFrameImage | null)[] = [];

  constructor(sheet: SpriteSheet | undefined) {
    this.palettes = new FigurePalettes(sheet);
  }

  /**
   * `item`'s images for `layers` into `out`, one per layer, null for a layer drawn without an image (a
   * shadow, an undrawable source). A recolour due once `performance.now()` has passed `deadline` stops it:
   * the answer is false and `out` is incomplete. The same frame and palette answer the same image object
   * while the store keeps it; `out` is good to draw from until the next resolve.
   */
  resolve(
    layers: readonly ResolvedLayer[],
    item: DrawItem,
    out: (FigureFrameImage | null)[],
    deadline = Number.POSITIVE_INFINITY,
  ): boolean {
    out.length = 0;
    // Between figures, so that none loses a picture it has yet to draw.
    if (this.recolouredPx > RECOLOURED_STORE_PX) this.emptyStore();
    const palettes = this.palettes.of(item);
    for (const layer of layers) {
      const glow =
        layer.glow === undefined || palettes === undefined ? undefined : this.palettes.glow(item, palettes);
      const colours = layerColours(layer, palettes, glow);
      const drawable = drawableFrame(layer.source, layer.frame);
      if (colours === null || drawable === null) {
        out.push(null);
        continue;
      }
      if (colours === undefined) {
        out.push(this.bakedImage(drawable, layer.frame));
        continue;
      }
      const resource = drawable.image;
      const cached = this.recoloured.get(layer.frame)?.get(colours);
      if (cached !== undefined) {
        out.push(cached);
        continue;
      }
      if (deadline !== Number.POSITIVE_INFINITY && performance.now() > deadline) return false;
      out.push(this.recolourCached(resource, layer.frame, colours));
    }
    return true;
  }

  /** Draw `images`, resolved for `layers`, with the feet at (`feetX`, `feetY`), `zoom` canvas px per map
   *  px, a hero glow copy at its own opacity. */
  paint(
    ctx: CanvasRenderingContext2D,
    layers: readonly ResolvedLayer[],
    images: readonly (FigureFrameImage | null)[],
    zoom: number,
    feetX: number,
    feetY: number,
  ): void {
    for (let index = 0; index < layers.length; index++) {
      const layer = layers[index];
      const image = images[index];
      if (layer === undefined || image === null || image === undefined) continue;
      const s = zoom * layer.scale;
      ctx.imageSmoothingEnabled = layer.source.scaleMode !== 'nearest';
      ctx.globalAlpha = layer.glow ?? 1;
      ctx.drawImage(
        image.image,
        image.x,
        image.y,
        image.width,
        image.height,
        feetX + (layer.dx ?? 0) * zoom + layer.frame.offsetX * s,
        feetY + (layer.dy ?? 0) * zoom + layer.frame.offsetY * s,
        image.width * s,
        image.height * s,
      );
    }
    ctx.globalAlpha = 1;
  }

  /** {@link resolve} and {@link paint} at once, without a deadline. */
  draw(
    ctx: CanvasRenderingContext2D,
    layers: readonly ResolvedLayer[],
    item: DrawItem,
    zoom: number,
    feetX: number,
    feetY: number,
  ): void {
    this.resolve(layers, item, this.drawImages);
    this.paint(ctx, layers, this.drawImages, zoom, feetX, feetY);
  }

  /** Release the recoloured bitmaps, which hold their pixels outside the garbage collector's reach. */
  dispose(): void {
    this.emptyStore();
  }

  private bakedImage(drawable: DrawableFrame, frame: AtlasFrame): FigureFrameImage {
    let image = this.baked.get(frame);
    if (image === undefined || image.image !== drawable.image) {
      const { width, height } = frame;
      image = { image: drawable.image, x: drawable.x, y: drawable.y, width, height };
      this.baked.set(frame, image);
    }
    return image;
  }

  private recolourCached(
    resource: DrawableResource,
    frame: AtlasFrame,
    colours: Uint8Array,
  ): FigureFrameImage | null {
    const image = this.recolour(resource, frame, colours);
    let perFrame = this.recoloured.get(frame);
    if (perFrame === undefined) {
      perFrame = new Map();
      this.recoloured.set(frame, perFrame);
    }
    perFrame.set(colours, image);
    this.recolouredPx += frame.width * frame.height;
    return image;
  }

  private emptyStore(): void {
    for (const perFrame of this.recoloured.values())
      for (const held of perFrame.values()) if (held !== null && 'close' in held.image) held.image.close();
    this.recoloured.clear();
    this.recolouredPx = 0;
  }

  /** The one canvas frames are read and recoloured on, resized for each. */
  private boardOf(width: number, height: number): ReturnType<typeof readable2dContext> {
    this.board ??= readable2dContext(width, height);
    if (this.board !== null) {
      this.board.canvas.width = width;
      this.board.canvas.height = height;
    }
    return this.board;
  }

  /** The frame in `colours` as a bitmap. With a canvas for each frame every garbage collection walks
   *  thousands of them, and Chrome may hold a GPU surface for each. */
  private recolour(
    source: DrawableResource,
    frame: AtlasFrame,
    colours: Uint8Array,
  ): FigureFrameImage | null {
    const { width, height } = frame;
    if (width === 0 || height === 0) return null;
    const indexed = this.indexedOf(source, frame);
    const board = this.boardOf(width, height);
    if (indexed === null || board === null) return null;
    const out = new ImageData(width, height);
    recolourPixels(indexed, colours, out.data);
    board.putImageData(out, 0, 0);
    const { canvas } = board;
    if ('transferToImageBitmap' in canvas) {
      return { image: canvas.transferToImageBitmap(), x: 0, y: 0, width, height };
    }
    // A page canvas has no bitmap to hand over: it is the picture, and the next frame takes another.
    this.board = null;
    return { image: canvas, x: 0, y: 0, width, height };
  }

  /** The frame's indexed pixels, read back from its atlas once and kept while the store has room. */
  private indexedOf(source: DrawableResource, frame: AtlasFrame): Uint8Array | null {
    const held = this.indexed.get(frame);
    if (held !== undefined) return held;
    const board = this.boardOf(frame.width, frame.height);
    let pixels: Uint8Array | null = null;
    if (board !== null) {
      board.drawImage(source, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
      pixels = indexedPixels(board.getImageData(0, 0, frame.width, frame.height).data);
    }
    const bytes = pixels?.length ?? 0;
    if (this.indexedBytes + bytes > INDEXED_STORE_BYTES) {
      this.indexed.clear();
      this.indexedBytes = 0;
    }
    this.indexed.set(frame, pixels);
    this.indexedBytes += bytes;
    return pixels;
  }
}

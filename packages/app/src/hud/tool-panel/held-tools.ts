import type { Entity, PlayerCommand } from '@open-northland/sim';
import { bindingLabel, type KeyBindings } from '@open-northland/ui/keybindings';
import type { TipChip } from '@open-northland/ui/parts/tip-layer';
import type { KitPiece } from '@open-northland/world-view/placement/wall-pieces';
import { createPlacementStrip } from '../dom/placement-strip.js';
import { createUpgradeGroundSwitch } from '../dom/upgrade-ground-switch.js';
import { createWallPiecePalette } from '../dom/wall-piece-palette.js';
import { createZoneBrushBar } from '../dom/zone-brush-bar.js';
import type { PanelContext } from './context.js';
import { createForbiddenZoneBrush, type ForbiddenZoneBrush } from './forbidden-zone-brush.js';
import { createHeldPaperController, type HeldPaperController } from './held-paper.js';
import type { HeldMode } from './input.js';
import {
  createPlacementController,
  type PlacementClickAsks,
  type PlacementController,
  type PlacementSeams,
} from './placement.js';
import { type ClientPoint, createWallDemolishBrush, type WallDemolishBrush } from './wall-demolish.js';

/** Graphics rows for the quick row's palisade tools; null when the map catalog has no such row. */
export interface PalisadeTools {
  readonly wall: number | null;
  readonly gate: number | null;
  /** The stone wall kit in the tool's order; empty when the map catalog has none. */
  readonly kit: readonly KitPiece[];
}

/** What the held tools take from the session and the map. */
export interface HeldToolSeams extends PlacementSeams {
  /** Submit a seat command; false when it was refused, which the player has heard. */
  readonly enqueue: (command: PlayerCommand) => boolean;
  /** Every building type's localized name, for the notes, the papers and the placement strip. */
  readonly buildingLabels: ReadonlyMap<number, string>;
  /** Resolved player key bindings; the input layer reads the pause key from it. */
  readonly bindings: KeyBindings;
  /** The seat's own wall or gate drawn on top under each client point, which the wall brush tears down. */
  readonly ownWallsAt: (points: readonly ClientPoint[]) => readonly (number | null)[];
  /** The map in cells. */
  readonly mapSize: { readonly width: number; readonly height: number };
  /** The node the forbidden zone brush aims at under a client point; null off the map. */
  readonly brushTileAt: PlacementSeams['screenToTile'];
  /** The seat the player gives orders for, null while his orders go nowhere. */
  readonly commandSeat: () => number | null;
  /** The placement rules a click asks the sim as it lands. */
  readonly placementClickAsks: PlacementClickAsks;
  /** The wall and closed-gate graphics rows the quick row's palisade and gate tools place; a missing
   *  row leaves its button disabled. */
  readonly palisadeTools: PalisadeTools;
  /** Whether the session takes no orders for now (`ToolPanelInputDeps.refusesOrder`). */
  readonly refusesOrder?: (() => boolean) | undefined;
}

export interface HeldToolsDeps {
  readonly seams: HeldToolSeams;
  readonly plane: HTMLElement;
  readonly ctx: PanelContext;
  readonly tooltip: TipChip;
  /** True while the sim refuses the seat's orders. */
  readonly refused: () => boolean;
  /** The forbidden zone brush was taken up; runs before the other tools are dropped. */
  readonly onZoneBrushHold: () => void;
  /** A building placement was called off; runs before its plan goes back into hand. */
  readonly onPlacementCancel: () => void;
}

/** The modes that take the map's presses while held, and the strip they share: a placement, a place-any
 *  paper, the wall brush and the forbidden zone brush. Taking one up drops those it cannot stand beside. */
export interface HeldTools {
  readonly placement: PlacementController;
  readonly heldPaper: HeldPaperController;
  readonly wallBrush: WallDemolishBrush;
  readonly zoneBrush: ForbiddenZoneBrush;
  /** Every mode, in the order a cancel runs them. */
  readonly held: readonly HeldMode[];
  holdWallBrush(): void;
  /** Cancel each mode once; a cancelled placement may hand its plan back into hand. */
  cancelHeld(): void;
  /** Cancel until nothing is held, the plan handed back included. */
  cancelAllHeld(): void;
  /** Take the strip and its controls off the plane. */
  dispose(): void;
}

export function createHeldTools(deps: HeldToolsDeps): HeldTools {
  const { seams, ctx, tooltip } = deps;
  const { enqueue, palisadeTools } = seams;
  const strip = createPlacementStrip(deps.plane);
  const wallBrush = createWallDemolishBrush({
    strip,
    wallsAt: seams.ownWallsAt,
    demolish: (wall) => enqueue({ kind: 'demolishPalisade', palisade: wall as Entity }),
    cue: ctx.cue,
  });
  const brushBar = createZoneBrushBar(
    strip.attach,
    tooltip,
    (by) => {
      ctx.cue('confirm');
      zoneBrush.resize(by);
    },
    (shape) => {
      ctx.cue('confirm');
      zoneBrush.setShape(shape);
    },
  );
  const zoneBrush = createForbiddenZoneBrush({
    strip,
    mapSize: seams.mapSize,
    tileAt: seams.brushTileAt,
    seat: seams.commandSeat,
    refusesOrder: seams.refusesOrder,
    paint: (stroke) => {
      const player = seams.commandSeat();
      return player !== null && enqueue({ kind: 'paintForbiddenZone', player, ...stroke });
    },
    cue: ctx.cue,
    onHold: () => {
      deps.onZoneBrushHold();
      wallBrush.cancel();
      placement.cancel();
      heldPaper.cancel();
    },
    onBrush: (brush) => brushBar.show(brush),
  });
  const piecePalette = createWallPiecePalette(strip.attach, palisadeTools.kit, tooltip, (index) => {
    ctx.cue('confirm');
    placement.holdPiece(index);
  });
  const upgradeGroundKey = (): string | null => bindingLabel(seams.bindings, 'upgradeGround');
  const upgradeGroundSwitch = createUpgradeGroundSwitch(strip.attach, upgradeGroundKey, tooltip, () => {
    ctx.cue('confirm');
    placement.toggleUpgradeGround();
  });
  const placement = createPlacementController({
    ...seams,
    ctx,
    strip,
    // The brush and a placement share the strip and the canvas: holding one drops the other.
    onHold: () => {
      wallBrush.cancel();
      zoneBrush.cancel();
    },
    refused: deps.refused,
    labelByType: seams.buildingLabels,
    clickAsks: seams.placementClickAsks,
    upgradeGroundKey,
    onUpgradeGround: (on) => upgradeGroundSwitch.show(on),
    wallKit: palisadeTools.kit,
    onPieceHeld: (index) => piecePalette.show(index),
    rotateKey: () => bindingLabel(seams.bindings, 'turnWallPiece'),
    // A place-any plan goes back into the hand it was picked with, so the next pick still spends it.
    onCancel: (paper) => {
      deps.onPlacementCancel();
      if (paper?.kind === 'placeAny') heldPaper.hold(paper);
    },
  });
  const heldPaper = createHeldPaperController(ctx, strip);
  // A cancel runs the modes in this order, so the plan a cancelled placement hands back stays held
  // until the next cancel drops it: one rung per press.
  const held: readonly HeldMode[] = [heldPaper, placement, wallBrush, zoneBrush];
  const cancelHeld = (): void => {
    for (const mode of held) mode.cancel();
  };
  return {
    placement,
    heldPaper,
    wallBrush,
    zoneBrush,
    held,
    holdWallBrush: () => {
      placement.cancel();
      zoneBrush.cancel();
      wallBrush.enter();
    },
    cancelHeld,
    cancelAllHeld: () => {
      // Each rung can hand at most one mode back to the one before it.
      for (let rung = 0; rung < held.length && held.some((mode) => mode.isActive()); rung++) cancelHeld();
    },
    dispose: () => {
      for (const part of [upgradeGroundSwitch, piecePalette, brushBar, strip]) part.dispose();
    },
  };
}

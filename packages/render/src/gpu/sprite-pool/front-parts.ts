import { Container, type Sprite } from 'pixi.js';
import { drawLayerOf } from '../world-renderer/depth-sorted-layer.js';
import type { FrontPlace } from './layers/resolved-layer.js';
import type { PooledEntity } from './pooled-entity.js';

/**
 * The parts of a building that stand apart in front of it, a market's stalls. Each draws a second time over
 * the body, at the depth of its own foot, so whoever stands between it and the house is hidden by it. The
 * sprites stay in the entity's own slots, so its light, stains and damage reach them like any body layer;
 * only their containers hang in the sprite layer on their own.
 */
export interface FrontPart {
  readonly container: Container;
  /** World px its foot lies below the entity's anchor. */
  row: number;
}

/** The container a layer's sprite belongs in: the entity's own, or that of the front part it draws. */
export function homeOf(pe: PooledEntity, front: FrontPlace | undefined): Container {
  if (front === undefined) return pe.container;
  pe.fronts ??= new Map();
  let part = pe.fronts.get(front.part);
  if (part === undefined) {
    part = { container: new Container(), row: front.row };
    pe.fronts.set(front.part, part);
  }
  part.row = front.row;
  return part.container;
}

/** Move `sprite`, the one of `slot`, into `home` where another layer had it elsewhere. A container's sprites
 *  stand in slot order: right over the slot before it, or at the bottom of a front part that slot is no part of. */
export function rehome(pe: PooledEntity, sprite: Sprite, slot: number, home: Container): void {
  if (sprite.parent === home) return;
  const under = pe.sprites[slot - 1];
  if (under?.parent === home) home.addChildAt(sprite, home.getChildIndex(under) + 1);
  else if (home === pe.container) home.addChild(sprite);
  else home.addChildAt(sprite, 0);
}

/** Stand the front parts where their bound entity stands, each at the depth of its own foot. */
export function placeFronts(pe: PooledEntity): void {
  if (pe.fronts === undefined) return;
  for (const { container, row } of pe.fronts.values()) {
    container.position.copyFrom(pe.container.position);
    container.zIndex = pe.container.zIndex + row;
  }
}

export function attachFronts(pe: PooledEntity, layer: Container): void {
  if (pe.fronts === undefined) return;
  for (const { container } of pe.fronts.values())
    if (drawLayerOf(container) !== layer) layer.addChild(container);
}

/** Take `pe` off the layer it draws in. */
export function detachPooled(pe: PooledEntity): void {
  pe.container.removeFromParent();
  if (pe.fronts !== undefined) for (const { container } of pe.fronts.values()) container.removeFromParent();
}

export function destroyPooled(pe: PooledEntity): void {
  pe.container.destroy({ children: true });
  if (pe.fronts !== undefined)
    for (const { container } of pe.fronts.values()) container.destroy({ children: true });
}

/** Show or hide everything `pe` draws. */
export function showPooled(pe: PooledEntity, shown: boolean): void {
  pe.container.visible = shown;
  if (pe.fronts !== undefined) for (const { container } of pe.fronts.values()) container.visible = shown;
}

/** Draw `pe` at `alpha`. A translucent building draws whole from its body: a front part over it would show
 *  twice as dense. */
export function fadePooled(pe: PooledEntity, alpha: number): void {
  pe.container.alpha = alpha;
  if (pe.fronts !== undefined)
    for (const { container } of pe.fronts.values()) container.alpha = alpha < 1 ? 0 : 1;
}

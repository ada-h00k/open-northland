import { type Camera, cameraViewport, type ElevationField, halfCellToScreen } from '@open-northland/render';
import {
  linkedPosts,
  type OverlayPost,
  overlayPostsWithin,
  signpostOverlayIndex,
} from '@open-northland/render/data';
import {
  cellOfNode,
  FOG_STATE,
  type FogView,
  reachContains,
  type SignpostReachView,
  type WorldSnapshot,
} from '@open-northland/sim';
import { Container, Graphics } from 'pixi.js';
import { drawPatches, paddedNodeBox, patchLift, patchStep } from './patches.js';
import type { MapOverlayControls } from './toolbar.js';

const NETWORK_COLOURS = [0x72c7ec, 0xe9b967, 0xb5a0ed, 0x9dc97a, 0xe898a8, 0x72d7c1];
const ISOLATED = 0xffc56b;

/** The colour of a seat's network by its rank among the seat's networks, so neighbouring networks part. */
function rankedNetworkColour(rank: number): number {
  return NETWORK_COLOURS[rank % NETWORK_COLOURS.length] ?? ISOLATED;
}

export function exploredOverlayNode(fog: FogView | null, hx: number, hy: number): boolean {
  if (fog === null) return true;
  const { cx, cy } = cellOfNode(hx, hy);
  return (
    cx >= 0 &&
    cy >= 0 &&
    cx < fog.cellsWide &&
    cy < fog.cellsHigh &&
    fog.stateAt(cx, cy) !== FOG_STATE.UNEXPLORED
  );
}

/** Connections are schematic straight lines between lifted endpoints; only fog splits a line. */
function signpostLinkSegments(
  from: OverlayPost,
  to: OverlayPost,
  project: (hx: number, hy: number) => { x: number; y: number },
  fog: FogView | null,
): readonly (readonly [number, number, number, number])[] {
  const start = project(from.hx, from.hy);
  const end = project(to.hx, to.hy);
  const count = Math.max(1, Math.abs(to.hx - from.hx), Math.abs(to.hy - from.hy));
  const segments: [number, number, number, number][] = [];
  let first: number | null = null;
  for (let i = 0; i <= count + 1; i++) {
    const t = i / count;
    const visible =
      i <= count &&
      exploredOverlayNode(
        fog,
        Math.round(from.hx + (to.hx - from.hx) * t),
        Math.round(from.hy + (to.hy - from.hy) * t),
      );
    if (visible && first === null) first = i;
    if (!visible && first !== null) {
      if (i - 1 > first) {
        const a = first / count;
        const b = (i - 1) / count;
        segments.push([
          start.x + (end.x - start.x) * a,
          start.y + (end.y - start.y) * a,
          start.x + (end.x - start.x) * b,
          start.y + (end.y - start.y) * b,
        ]);
      }
      first = null;
    }
  }
  return segments;
}

export interface SignpostMapOverlay {
  update(
    snapshot: WorldSnapshot,
    camera: Camera,
    screen: { width: number; height: number },
    player: number | null,
    fog: FogView | null,
  ): void;
  dispose(): void;
}

/** Goods-search areas come from the sim; colour and borders distinguish disconnected networks.
 *  `networkColour` colours a network by its rank among the player's. */
export function createSignpostMapOverlay(
  parent: Container,
  state: MapOverlayControls,
  mapSize: { width: number; height: number },
  elevation?: ElevationField,
  reachFor?: (player: number) => SignpostReachView | null,
  selectedIds: () => readonly number[] = () => [],
  networkColour: (rank: number) => number = rankedNetworkColour,
): SignpostMapOverlay {
  const root = new Container();
  root.zIndex = 890;
  root.eventMode = 'none';
  const field = new Graphics();
  const linkHalo = new Graphics();
  const links = new Graphics();
  const markers = new Graphics();
  const connectionPaths = [linkHalo, links];
  root.addChild(field, linkHalo, links, markers);
  parent.addChild(root);
  let lastIndex: ReturnType<typeof signpostOverlayIndex> | null = null;
  let lastKey = '';
  let lastReach: SignpostReachView | null = null;
  let indexedReach: SignpostReachView | null = null;
  const reachPosts = new Map<number, NonNullable<SignpostReachView>['posts'][number]>();
  const colours = new Map<number, number>();
  const point = (hx: number, hy: number) => {
    const p = halfCellToScreen(hx, hy);
    return { x: p.x, y: p.y - (elevation?.liftAtNode(hx, hy) ?? 0) };
  };
  const lift = patchLift(elevation);
  return {
    update(snapshot, camera, screen, player, fog) {
      root.visible = state.active === 'signposts' && player !== null;
      if (!root.visible || player === null) return;
      const index = signpostOverlayIndex(snapshot);
      const reach = reachFor?.(player) ?? null;
      if (indexedReach !== reach) {
        indexedReach = reach;
        reachPosts.clear();
        colours.clear();
        for (const p of reach?.posts ?? []) reachPosts.set(p.id, p);
        const groups = [...new Set(reach?.posts.map((p) => p.group) ?? [])].sort((a, b) => a - b);
        groups.forEach((group, i) => {
          colours.set(group, networkColour(i));
        });
      }
      const selected = selectedIds();
      const selectedGroup = selected
        .map((id) => reachPosts.get(id)?.group)
        .find((group) => group !== undefined);
      const zoom = camera.scale ?? 1;
      root.position.set(camera.offsetX, camera.offsetY);
      root.scale.set(zoom);
      const vp = cameraViewport(camera, screen.width, screen.height, (elevation?.maxLift ?? 0) + 40);
      const bounds = paddedNodeBox(vp, mapSize);
      const key = `${selected.join(',')}:${index.revision}:${player}:${fog?.player}:${fog?.generation}:${bounds.minX}:${bounds.maxX}:${bounds.minY}:${bounds.maxY}:${zoom}`;
      if (lastIndex === index && lastKey === key && lastReach === reach) return;
      lastReach = reach;
      lastIndex = index;
      lastKey = key;
      field.clear();
      linkHalo.clear();
      links.clear();
      markers.clear();
      const step = patchStep(zoom);
      // Border neighbours may lie beyond the retained drawing. Include their contributing posts too.
      const posts = overlayPostsWithin(index, player, {
        minX: bounds.minX - 2 * step,
        maxX: bounds.maxX + 2 * step,
        minY: bounds.minY - 2 * step,
        maxY: bounds.maxY + 2 * step,
      });
      const groups = new Map<number, NonNullable<typeof reach>['posts'][number][]>();
      for (const visible of posts) {
        const post = reachPosts.get(visible.id);
        if (post === undefined) continue;
        const group = groups.get(post.group);
        if (group === undefined) groups.set(post.group, [post]);
        else group.push(post);
      }
      const colorOf = (group: number): number => colours.get(group) ?? ISOLATED;
      for (const [group, members] of groups) {
        const color = colorOf(group);
        const muted = selectedGroup !== undefined && selectedGroup !== group;
        const covered = (hx: number, hy: number): boolean =>
          exploredOverlayNode(fog, hx, hy) && members.some((p) => reachContains(p.area, hx, hy));
        drawPatches(field, {
          bounds,
          step,
          mapSize,
          lift,
          covered,
          fill: { color, alpha: muted ? 0.035 : 0.13 },
          stroke: { color, alpha: muted ? 0.18 : 0.65, width: 1 / zoom },
        });
      }
      for (const post of posts) {
        const neighbours = linkedPosts(index, post);
        const group = reachPosts.get(post.id)?.group ?? post.id;
        const color = colorOf(group);
        const muted = selectedGroup !== undefined && selectedGroup !== group;
        const start = point(post.hx, post.hy);
        for (const other of neighbours) {
          if (post.id >= other.id) continue;
          for (const [x0, y0, x1, y1] of signpostLinkSegments(post, other, point, fog)) {
            for (const line of connectionPaths) line.moveTo(x0, y0).lineTo(x1, y1);
          }
        }
        if (!exploredOverlayNode(fog, post.hx, post.hy)) continue;
        linkHalo.stroke({ color: 0x102624, width: 5 / zoom, alpha: muted ? 0.3 : 0.85 });
        links.stroke({ color, width: 2 / zoom, alpha: muted ? 0.25 : 0.95 });
        const radius = (selected.includes(post.id) ? 10 : 7) / zoom;
        markers
          .circle(start.x, start.y, radius)
          .fill({ color: 0x102624, alpha: 0.9 })
          .stroke({ color, width: 2 / zoom });
        if (neighbours.length > 0) markers.circle(start.x, start.y, 2.5 / zoom).fill(color);
      }
    },
    dispose: () => root.destroy({ children: true }),
  };
}

import type { Container } from 'pixi.js';
import { DepthSortedLayer } from '../world-renderer/depth-sorted-layer.js';

/** Ticks after its last item a ground point's nodes go even if that alone rebuilds their band. */
export const LONGEST_IDLE_TICKS = 300;

/** One ground point: what is there, the oldest first, and the nodes it draws with. */
interface Place<Item, Node extends Container> {
  readonly depth: number;
  readonly items: Item[];
  readonly nodes: Node[];
  /** Nodes the last draw showed, from the first on. */
  shown: number;
  /** The time of the last draw that showed one. */
  shownAt: number;
}

/**
 * Short-lived things at fixed ground points of the depth-sorted sprite layer, where a node that joins,
 * leaves, hides or changes order rebuilds its depth band. A point keeps its nodes: item `i` draws with node
 * `i`, so one that ends hands its node on, and a new one takes a node an earlier one left. Items of one
 * point paint in the order they were added.
 */
export class GroundPlaces<Item, Node extends Container> {
  /** By depth, which a ground point has to itself. */
  private readonly places = new Map<number, Place<Item, Node>>();
  private readonly placeOf = new Map<Item, Place<Item, Node>>();

  constructor(
    private readonly layer: Container,
    private readonly mint: () => Node,
    /** Make a node draw nothing without a structural change: no size or no opacity, never `visible`. */
    private readonly hide: (node: Node) => void,
    /** Ticks a point keeps its nodes after its last item; then they go with the next rebuild of their
     *  band. Every kept node makes the rebuilds of its band dearer. */
    private readonly keepTicks: number,
  ) {}

  has(item: Item): boolean {
    return this.placeOf.has(item);
  }

  /** Put `item` at the ground point of `depth`, over what is there, the layer's other children included. */
  add(item: Item, depth: number, time: number): void {
    let place = this.places.get(depth);
    if (place === undefined) {
      place = { depth, items: [], nodes: [], shown: 0, shownAt: time };
      this.places.set(depth, place);
    }
    place.items.push(item);
    this.placeOf.set(item, place);
    if (!(this.layer instanceof DepthSortedLayer)) return;
    // A kept node joined the layer before whatever else has come to its exact depth since.
    for (const node of place.nodes.slice(place.items.length - 1)) this.layer.rearrive(node);
  }

  remove(item: Item): void {
    const items = this.placeOf.get(item)?.items;
    if (items === undefined) return;
    this.placeOf.delete(item);
    items.splice(items.indexOf(item), 1);
  }

  /** Show every item at `time` with its node, and drop the nodes of the idle points. */
  draw(time: number, show: (node: Node, item: Item) => void): void {
    for (const place of this.places.values()) {
      const { items, nodes } = place;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item !== undefined) show(nodes[i] ?? this.addNode(place), item);
      }
      for (let i = items.length; i < place.shown; i++) {
        const node = nodes[i];
        if (node !== undefined) this.hide(node);
      }
      place.shown = items.length;
      if (items.length > 0) place.shownAt = time;
      else if (this.leaves(place, time - place.shownAt)) {
        destroyNodes(place);
        this.places.delete(place.depth);
      }
    }
  }

  clear(): void {
    for (const place of this.places.values()) destroyNodes(place);
    this.places.clear();
    this.placeOf.clear();
  }

  private leaves(place: Place<Item, Node>, idle: number): boolean {
    if (idle < this.keepTicks) return false;
    return idle >= LONGEST_IDLE_TICKS || place.nodes[0]?.parentRenderGroup?.structureDidChange !== false;
  }

  private addNode(place: Place<Item, Node>): Node {
    const node = this.mint();
    node.zIndex = place.depth;
    place.nodes.push(node);
    this.layer.addChild(node);
    return node;
  }
}

function destroyNodes(place: Place<unknown, Container>): void {
  for (const node of place.nodes) node.destroy({ children: true });
}

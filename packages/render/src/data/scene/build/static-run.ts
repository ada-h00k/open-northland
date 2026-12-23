import type { SpriteDrawItem } from '../draw-item.js';

/** Depth, then ref: the order every build sorts its draw list in. */
export function drawOrder(a: SpriteDrawItem, b: SpriteDrawItem): number {
  return a.depth - b.depth || a.ref - b.ref;
}

/**
 * The self-contained items of a scene build, one per entity, in {@link drawOrder}. A wide view holds
 * thousands and a tick changes a few, so the depths stand in an array of their own: a change or a merge
 * moves the items that stay without reading one.
 */
export class StaticRun {
  private list: SpriteDrawItem[] = [];
  private depths = new Float64Array(0);
  /** Per item, 0 for one the last {@link splice} put in. */
  private kept = new Uint8Array(0);
  private readonly byRef = new Map<number, SpriteDrawItem>();

  get items(): readonly SpriteDrawItem[] {
    return this.list;
  }

  /** The item of `ref`, if the run holds one. */
  get(ref: number): SpriteDrawItem | undefined {
    return this.byRef.get(ref);
  }

  /** Hold exactly `items`, given in order. */
  reset(items: SpriteDrawItem[]): void {
    this.list = items;
    this.depths = Float64Array.from(items, (item) => item.depth);
    this.kept = new Uint8Array(items.length).fill(1);
    this.byRef.clear();
    for (const item of items) this.byRef.set(item.ref, item);
  }

  /** Take the items of `gone`, which the run holds, out, and put those of `fresh` in, given in order. */
  splice(gone: readonly SpriteDrawItem[], fresh: readonly SpriteDrawItem[]): void {
    this.kept.fill(1);
    if (gone.length === 0 && fresh.length === 0) return;
    const { list, depths } = this;
    const cuts = gone.map((item) => this.rankOf(item)).sort((a, b) => a - b);
    const size = list.length - gone.length + fresh.length;
    const items = new Array<SpriteDrawItem>(size);
    const itemDepths = new Float64Array(size);
    const kept = new Uint8Array(size).fill(1);
    let from = 0;
    let at = 0;
    let cut = 0;
    const copyUntil = (end: number): void => {
      for (; from < end; from++) {
        const item = list[from];
        if (from === cuts[cut]) cut++;
        else if (item !== undefined) {
          itemDepths[at] = depths[from] ?? 0;
          items[at++] = item;
        }
      }
    };
    for (const item of fresh) {
      copyUntil(this.rankOf(item));
      itemDepths[at] = item.depth;
      kept[at] = 0;
      items[at++] = item;
    }
    copyUntil(list.length);
    for (const item of gone) this.byRef.delete(item.ref);
    for (const item of fresh) this.byRef.set(item.ref, item);
    this.list = items;
    this.depths = itemDepths;
    this.kept = kept;
  }

  /** The run and `others`, given in order, as sorting their union would order it, with per item whether
   *  the last {@link splice} kept it. */
  mergedWith(others: readonly SpriteDrawItem[]): { items: SpriteDrawItem[]; kept: Uint8Array } {
    const { list, depths } = this;
    const n = list.length;
    const items = new Array<SpriteDrawItem>(n + others.length);
    const kept = new Uint8Array(items.length);
    let i = 0;
    let at = 0;
    const copyUntil = (depth: number, ref: number): void => {
      for (; i < n; i++) {
        const own = depths[i] ?? 0;
        if (own > depth) return;
        const item = list[i];
        if (item === undefined || (own === depth && item.ref > ref)) return;
        kept[at] = this.kept[i] ?? 0;
        items[at++] = item;
      }
    };
    for (const other of others) {
      copyUntil(other.depth, other.ref);
      items[at++] = other;
    }
    copyUntil(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
    return { items, kept };
  }

  /** The place of `item` in the run, or the one it would take. */
  private rankOf(item: SpriteDrawItem): number {
    let low = 0;
    let high = this.list.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const depth = this.depths[middle] ?? 0;
      const before = depth < item.depth || (depth === item.depth && (this.list[middle]?.ref ?? 0) < item.ref);
      if (before) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}

import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { GroundPlaces, LONGEST_IDLE_TICKS } from '../../../src/gpu/overlays/ground-places.js';
import { DepthSortedLayer } from '../../../src/gpu/world-renderer/depth-sorted-layer.js';

const NEAR = 500;
const FAR = 100;
const KEEP_TICKS = 72;

/** A node whose label names the item it shows. */
function setup() {
  const layer = new DepthSortedLayer();
  const places = new GroundPlaces<string, Container>(
    layer,
    () => new Container(),
    (node) => {
      node.label = '';
    },
    KEEP_TICKS,
  );
  const draw = (time: number): string[] => {
    places.draw(time, (node, item) => {
      node.label = item;
    });
    return layer.entries().map((node) => node.label);
  };
  /** Whether a band's instructions changed since the last call. */
  const rebuilds = (): boolean => {
    layer.sortChildren();
    const changed = layer.children.some((band) => band.renderGroup.structureDidChange);
    for (const band of layer.children) band.renderGroup.structureDidChange = false;
    return changed;
  };
  return { layer, places, draw, rebuilds };
}

describe('GroundPlaces', () => {
  it('paints the items of a point in the order they came, a later one over those that outlived others', () => {
    const { places, draw } = setup();
    places.add('a', NEAR, 0);
    places.add('b', NEAR, 1);
    places.add('behind', FAR, 1);
    expect(draw(1)).toEqual(['behind', 'a', 'b']);
    places.remove('a');
    places.add('c', NEAR, 2);
    expect(draw(2)).toEqual(['behind', 'b', 'c']);
    expect(places.has('a')).toBe(false);
  });

  it('paints an item over a child of the layer that came to its exact depth before it, on a kept node too', () => {
    const { layer, places, draw } = setup();
    places.add('a', NEAR, 0);
    draw(0);
    places.remove('a');
    draw(1);
    const other = new Container({ label: 'other' });
    layer.addChild(other);
    other.zIndex = NEAR;
    expect(draw(2)).toEqual(['', 'other']);
    places.add('b', NEAR, 3);
    expect(draw(3)).toEqual(['other', 'b']);
  });

  it('leaves the items a point draws already in their place when another comes', () => {
    const { layer, places, draw } = setup();
    places.add('a', NEAR, 0);
    draw(0);
    const other = new Container({ label: 'other' });
    layer.addChild(other);
    other.zIndex = NEAR;
    draw(1);
    places.add('b', NEAR, 2);
    expect(draw(2)).toEqual(['a', 'other', 'b']);
  });

  it('draws the items that follow one another at a point without rebuilding its band', () => {
    const { places, draw, rebuilds } = setup();
    places.add('a', NEAR, 0);
    places.add('b', NEAR, 0);
    draw(0);
    expect(rebuilds()).toBe(true);
    places.remove('a');
    expect(draw(1)).toEqual(['b', '']);
    places.remove('b');
    expect(draw(2)).toEqual(['', '']);
    places.add('c', NEAR, KEEP_TICKS);
    expect(draw(KEEP_TICKS)).toEqual(['c', '']);
    expect(rebuilds()).toBe(false);
  });

  it('drops the nodes of an idle point with the next rebuild of their band, or at last without one', () => {
    const { layer, places, draw, rebuilds } = setup();
    places.add('a', NEAR, 0);
    places.add('far', FAR, 0);
    draw(0);
    rebuilds();
    places.remove('a');
    places.remove('far');
    draw(KEEP_TICKS);
    expect(rebuilds()).toBe(false);
    const neighbour = new Container({ zIndex: NEAR + 1 });
    layer.addChild(neighbour);
    draw(KEEP_TICKS);
    expect(layer.entries()).toHaveLength(2);
    expect(layer.entries()).toContain(neighbour);
    draw(LONGEST_IDLE_TICKS);
    expect(layer.entries()).toEqual([neighbour]);
  });
});

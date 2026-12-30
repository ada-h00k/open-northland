import { describe, expect, it } from 'vitest';
import { displayPixelRatioOf } from '../../src/graphics/display-ratio.js';
import { defaultSettings, windowBacking } from '../../src/settings/store.js';

/** The browser's own bars above a page, in unzoomed CSS px. */
const TOOLBAR = 87;

/** A window on a display of ratio `display`, its page zoomed by `zoom` beside a side panel. */
function view(display: number, zoom: number, { width = 1920, height = 1080, panel = 0 } = {}) {
  return {
    devicePixelRatio: display * zoom,
    outerWidth: width,
    outerHeight: height,
    innerWidth: Math.floor((width - panel) / zoom),
    innerHeight: Math.floor((height - TOOLBAR) / zoom),
  };
}

describe('displayPixelRatioOf', () => {
  it.each([
    [1, 1],
    [1, 1.25],
    [1, 1.5],
    [1, 2],
    [2, 1],
    [2, 1.5],
    [1.5, 1],
    [1.5, 1.5],
  ])('reads a display of ratio %d through a browser zoom of %d', (display, zoom) => {
    expect(displayPixelRatioOf(view(display, zoom))).toBeCloseTo(display);
  });

  it('allows for a window border', () => {
    expect(displayPixelRatioOf(view(1, 1.5, { width: 1400, panel: 16 }))).toBeCloseTo(1);
  });

  it('reads the zoom of a fullscreen page', () => {
    const page = { outerWidth: 3840, outerHeight: 2160, innerWidth: 2560, innerHeight: 1440 };
    expect(displayPixelRatioOf({ devicePixelRatio: 1.5, ...page })).toBe(1);
  });

  it.each([
    ['a third of the window', 2, { width: 1512, height: 982, panel: 504 }],
    ['half of the window', 2, { width: 1512, height: 982, panel: 756 }],
    ['a fifth of the window', 1.5, { width: 1707, height: 960, panel: 341 }],
  ])('takes no side panel for zoom, at %s', (_share, display, size) => {
    expect(displayPixelRatioOf(view(display, 1, size))).toBe(display);
  });

  it('keeps the ratio of a window without a size', () => {
    const none = { outerWidth: 0, outerHeight: 0, innerWidth: 0, innerHeight: 0 };
    expect(displayPixelRatioOf({ devicePixelRatio: 2, ...none })).toBe(2);
  });
});

describe('windowBacking', () => {
  it('draws a zoomed page natively on an ordinary display and upscales on a dense one', () => {
    const settings = defaultSettings();
    expect(windowBacking(settings, view(1, 1.5)).density).toBe('native');
    expect(windowBacking(settings, view(2, 1)).density).toBe('xbr');
    expect(windowBacking(settings, view(2, 1.5)).density).toBe('xbr');
  });
});

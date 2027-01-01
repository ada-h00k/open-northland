// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBundleCard } from '../../src/parts/bundle-card.js';
import { createSocket, type SocketModel } from '../../src/parts/socket.js';
import { TIP_DELAY_MS } from '../../src/parts/tip-layer.js';

const bundled = (meadPct: number): SocketModel => ({
  kind: 'item',
  goodId: 'provisions',
  wearPct: null,
  inert: false,
  label: 'Provisions',
  tooltip: 'Food: 1 of 2',
  removeLabel: null,
  bundle: {
    foodPct: 50,
    besidePct: meadPct,
    card: {
      note: '',
      cells: [
        { goodId: 'food_simple', label: 'Food', lines: [], leftPct: 100 },
        { goodId: 'mead', label: 'Mead', lines: [`${meadPct}%`], leftPct: meadPct },
      ],
    },
  },
});
const EMPTY: SocketModel = { kind: 'empty', ghost: null, inert: false, label: 'Bag', tooltip: 'Bag' };

const CURSOR = { clientX: 100, clientY: 60 };

function panelWithSocket() {
  const panel = document.createElement('aside');
  document.body.append(panel);
  const socket = createSocket({ bag: true, card: createBundleCard(panel, undefined) });
  panel.append(socket.element);
  const face = socket.element.querySelector('button');
  const card = panel.querySelector<HTMLElement>('.on-bundle-card');
  if (face === null || card === null) throw new Error('no socket or card');
  const state = { ':hover': false, ':focus-visible': false };
  vi.spyOn(face, 'matches').mockImplementation((selector) => state[selector as keyof typeof state]);
  const hover = (on: boolean): void => {
    state[':hover'] = on;
    face.dispatchEvent(new MouseEvent(on ? 'mouseenter' : 'mouseleave', CURSOR));
  };
  const press = (type: 'keydown' | 'keyup', key = 'Alt'): void => {
    window.dispatchEvent(new KeyboardEvent(type, { key }));
  };
  return { panel, socket, face, card, state, hover, press };
}

describe('the card of a bundle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('opens over a resting cursor in the stead of the tooltip, follows the bundle and goes on leave', () => {
    const { socket, face, card, hover } = panelWithSocket();
    socket.update(bundled(75));
    expect(face.hasAttribute('data-tip')).toBe(false);
    expect(face.getAttribute('aria-description')).toBe('Food: 1 of 2');
    hover(true);
    expect(card.hidden).toBe(true);
    vi.advanceTimersByTime(TIP_DELAY_MS);
    expect(card.hidden).toBe(false);
    const left = (): string[] =>
      [...card.querySelectorAll<HTMLElement>('.on-socket__wear')].map((wear) =>
        wear.style.getPropertyValue('--value'),
      );
    expect(left()).toEqual(['100%', '75%']);
    socket.update(bundled(25));
    expect(left()).toEqual(['100%', '25%']);
    hover(false);
    expect(card.hidden).toBe(true);
  });

  it('goes with the bundle, and when the panel is repainted with no cursor over it', () => {
    const { socket, face, card, state, hover } = panelWithSocket();
    socket.update(bundled(75));
    hover(true);
    vi.advanceTimersByTime(TIP_DELAY_MS);
    expect(card.hidden).toBe(false);
    socket.update(EMPTY);
    expect(card.hidden).toBe(true);
    expect(face.getAttribute('data-tip')).toBe('Bag');
    socket.update(bundled(75)); // packed anew under the resting cursor
    expect(card.hidden).toBe(false);
    state[':hover'] = false;
    socket.update(bundled(75));
    expect(card.hidden).toBe(true);
    state[':hover'] = true;
    socket.update(bundled(75));
    expect(card.hidden).toBe(true);
  });

  it('opens at once on keyboard focus, and goes when the cursor comes onto another part of the panel', () => {
    const { panel, socket, face, card, state } = panelWithSocket();
    const other = document.createElement('button');
    panel.append(other);
    socket.update(bundled(75));
    state[':focus-visible'] = true;
    face.dispatchEvent(new FocusEvent('focus'));
    expect(card.hidden).toBe(false);
    other.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(card.hidden).toBe(true);
    socket.update(bundled(50));
    expect(card.hidden).toBe(true);
  });

  it('follows the cursor as a tooltip does', () => {
    const { socket, face, card, hover } = panelWithSocket();
    const at = (): number[] => [Number.parseFloat(card.style.left), Number.parseFloat(card.style.top)];
    socket.update(bundled(75));
    hover(true);
    vi.advanceTimersByTime(TIP_DELAY_MS);
    const [x = 0, y = 0] = at();
    expect(x).toBeGreaterThan(CURSOR.clientX);
    expect(y).toBeGreaterThan(CURSOR.clientY);
    face.dispatchEvent(
      new MouseEvent('mousemove', { clientX: CURSOR.clientX + 5, clientY: CURSOR.clientY + 3 }),
    );
    expect(at()).toEqual([x + 5, y + 3]);
  });

  it('stays where it is while Alt is down, with a tip on each place, and goes when it is let go', () => {
    const { socket, face, card, state, hover, press } = panelWithSocket();
    const open = (): void => {
      socket.update(bundled(75));
      hover(true);
      vi.advanceTimersByTime(TIP_DELAY_MS);
    };
    open();
    const { left, top } = card.style;
    press('keydown');
    expect(card.classList.contains('on-bundle-card--held')).toBe(true);
    face.dispatchEvent(new MouseEvent('mousemove', { clientX: 300, clientY: 300, altKey: true }));
    hover(false);
    socket.update(bundled(50));
    expect([card.hidden, card.style.left, card.style.top]).toEqual([false, left, top]);
    expect(card.querySelector('.on-socket:last-child')?.getAttribute('data-tip')).toBe('Mead\n50%');
    press('keyup', 'Shift');
    expect(card.hidden).toBe(false);
    state[':focus-visible'] = true; // a focus left on the socket does not keep what the cursor opened
    press('keyup');
    expect(card.hidden).toBe(true);

    open();
    press('keydown');
    hover(false);
    window.dispatchEvent(new Event('blur')); // Alt + Tab sends no key up
    expect(card.hidden).toBe(true);

    open();
    press('keydown');
    press('keyup');
    expect(card.hidden).toBe(false); // the cursor is still on the socket
    expect(card.classList.contains('on-bundle-card--held')).toBe(false);
  });

  it('fills one half for the food and one for what is packed with it', () => {
    const { socket, face } = panelWithSocket();
    const half = (name: string): string | undefined =>
      face.querySelector<HTMLElement>(`.on-socket__half--${name}`)?.style.getPropertyValue('--value');
    socket.update(bundled(75));
    expect([half('food'), half('beside')]).toEqual(['50%', '75%']);
    socket.update(bundled(0));
    expect([half('food'), half('beside')]).toEqual(['50%', '0%']);
  });
});

// @vitest-environment jsdom

import { type PlayerCommand, type ShownButton, TICKS_PER_SECOND } from '@open-northland/sim';
import { DEFAULT_KEY_BINDINGS } from '@open-northland/ui/keybindings';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OWN_BUTTONS } from '../../../src/hud/dom/map-buttons/rows.js';
import { mountScriptButtons, type OwnButton, type ScriptButtons } from '../../../src/view/script/buttons.js';

const SEAT = 0;
const CALL = 4;
const GIFT = 7;
const WOOD = 3;
const TEXTS: Readonly<Record<number, string>> = { 1: 'Call', 2: 'Gift', 3: 'Not yet' };

const shown = (button: number, over: Partial<ShownButton> = {}): ShownButton => ({
  button,
  stringId: 1,
  hintStringId: null,
  icon: 'horn',
  pinned: false,
  locked: false,
  lockStringId: null,
  readyTick: 0,
  cost: [],
  payable: true,
  ...over,
});

let mounted: ScriptButtons | null = null;
afterEach(() => {
  mounted?.dispose();
  mounted = null;
  document.body.replaceChildren();
});

async function mount(first: readonly ShownButton[], canCommand = true, modalOpen = false) {
  let held = first;
  const submitted: PlayerCommand[] = [];
  const cues: string[] = [];
  const shownButtons = vi.fn((_player: number) => Promise.resolve(held));
  let own: readonly OwnButton[] = [];
  const buttons = mountScriptButtons({
    plane: document.body,
    host: { shownButtons },
    seat: () => SEAT,
    canCommand: () => canCommand,
    modalOpen: () => modalOpen,
    mapText: (id) => TEXTS[id],
    goodLabel: (good) => (good === WOOD ? 'wood' : undefined),
    submit: (command) => submitted.push(command),
    bindings: DEFAULT_KEY_BINDINGS,
    cue: (cue) => cues.push(cue),
    own: () => own,
  });
  mounted = buttons;
  let tick = 0;
  /** A frame after the host's answer landed. */
  const frame = async (): Promise<void> => {
    await Promise.resolve();
    buttons.frame(++tick);
  };
  await frame();
  const control = (button: number) =>
    document.querySelector<HTMLElement>(`.on-acts [data-button="${button}"]`);
  return {
    buttons,
    submitted,
    cues,
    shownButtons,
    frame,
    control,
    hold: (next: readonly ShownButton[]) => {
      held = next;
    },
    give: (next: readonly OwnButton[]) => {
      own = next;
    },
  };
}

describe("the buttons a seat's own house gives it", () => {
  const RITE = OWN_BUTTONS.divineCare;
  const rite = (status: string, press: () => void): OwnButton => ({
    row: {
      button: RITE,
      caption: 'Rite',
      hint: 'What it does',
      icon: 'dove',
      locked: false,
      lockReason: null,
      waitSeconds: 0,
      cost: [],
      payable: true,
      own: { status, ready: status === '', store: null },
      armed: false,
    },
    press,
  });

  it('opens the sheet as the house gives one, shows what it still lacks, and presses it by click and key', async () => {
    const press = vi.fn();
    const view = await mount([]);
    expect(document.querySelector('.on-acts__sheet')).toBeNull();

    view.give([rite('3/12', press)]);
    await view.frame();
    expect(document.querySelector('.on-acts__sheet')).not.toBeNull();
    expect(view.control(RITE)?.querySelector('.on-act__wait')?.textContent).toBe('3/12');
    view.control(RITE)?.click();
    expect(press).not.toHaveBeenCalled();

    view.give([rite('', press)]);
    await view.frame();
    view.control(RITE)?.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'F1', shiftKey: true }));
    expect(press).toHaveBeenCalledTimes(2);
    expect(view.submitted).toEqual([]);
  });
});

describe("the buttons a map shows the viewer's seat", () => {
  it('lists them and sends a press of one that takes it, refusing a locked one', async () => {
    const view = await mount([
      shown(CALL, { stringId: 1 }),
      shown(GIFT, { stringId: 2, locked: true, lockStringId: 3 }),
    ]);
    expect(view.control(CALL)?.textContent).toContain('Call');
    expect(view.control(GIFT)?.getAttribute('data-tip')).toBe('Not yet');
    view.control(CALL)?.click();
    view.control(GIFT)?.click();
    expect(view.submitted).toEqual([{ kind: 'pressButton', player: SEAT, button: CALL }]);
    expect(view.cues).toEqual(['confirm', 'fail']);
  });

  it('greys every button of a viewer who may give no orders, names no key and sends nothing', async () => {
    const view = await mount([shown(CALL, { pinned: true })], false);
    expect(view.control(CALL)?.getAttribute('aria-disabled')).toBe('true');
    expect(view.control(CALL)?.querySelector('kbd')).toBeNull();
    expect(view.control(CALL)?.getAttribute('data-tip') ?? '').toBe('');
    view.control(CALL)?.click();
    expect(view.submitted).toEqual([]);
  });

  it('counts a wait down by the game second and takes a press once it is over', async () => {
    const readyTick = 2 * TICKS_PER_SECOND + 1;
    const view = await mount([shown(CALL, { readyTick })]);
    const read: string[] = [];
    // The first frame ran on tick 1; one frame a tick up to the ready one.
    for (let tick = 1; tick <= readyTick; tick++) {
      if (tick > 1) await view.frame();
      const wait = view.control(CALL)?.querySelector('.on-act__wait')?.textContent ?? '';
      if (read.at(-1) !== wait) read.push(wait);
    }
    expect(read).toEqual(['00:02', '00:01', '']);
    view.control(CALL)?.click();
    expect(view.submitted).toEqual([{ kind: 'pressButton', player: SEAT, button: CALL }]);
  });

  it('shows a cost, refuses a press the stock cannot pay and reads the stock again as the game runs', async () => {
    const priced = (onHand: number) =>
      shown(GIFT, { cost: [{ good: WOOD, amount: 5, onHand }], payable: onHand >= 5 });
    const view = await mount([priced(4)]);
    expect(view.control(GIFT)?.textContent).toContain('5 wood');
    view.control(GIFT)?.click();
    expect(view.submitted).toEqual([]);
    view.hold([priced(5)]);
    // No event tells of the stock: the list is read again within a game second.
    for (let frames = 0; frames < 14; frames++) await view.frame();
    view.control(GIFT)?.click();
    expect(view.submitted).toEqual([{ kind: 'pressButton', player: SEAT, button: GIFT }]);
  });

  it('presses nothing by key while a window owns the keyboard', async () => {
    const view = await mount([shown(GIFT, { pinned: true })], true, true);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'F1', shiftKey: true }));
    expect(view.submitted).toEqual([]);
  });

  it('keeps the pinned ones as a row of pictures and presses them by their keys', async () => {
    const view = await mount([shown(CALL), shown(GIFT, { pinned: true })]);
    document.querySelector<HTMLElement>('.on-acts [data-fold]')?.click();
    expect(view.control(CALL)).toBeNull();
    expect(view.control(GIFT)?.getAttribute('aria-label')).toBe('Call');
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'F1', shiftKey: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'F2', shiftKey: true }));
    expect(view.submitted).toEqual([{ kind: 'pressButton', player: SEAT, button: GIFT }]);
  });
});

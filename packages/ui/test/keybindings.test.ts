import { describe, expect, it } from 'vitest';
import {
  assignBinding,
  bindingAllowedFor,
  bindingLabel,
  bindingsConflict,
  chordsOf,
  DEFAULT_KEY_BINDINGS,
  isBindableBinding,
  isBindableCode,
  KEYBINDING_ACTIONS,
  matchesKeyboardBindingUnderShift,
  matchesMouseBinding,
  parseKeyBindings,
} from '../src/keybindings.js';

/** The main slot parsed from a record that stores nothing for the alternative one. */
const parseMain = (main: unknown) => parseKeyBindings({ main, alternative: undefined }).main;

describe('parseKeyBindings', () => {
  it('falls back to all defaults for a missing or non-object blob', () => {
    for (const blob of [undefined, null, 'KeyA', 42]) {
      expect(parseKeyBindings({ main: blob, alternative: blob })).toEqual(DEFAULT_KEY_BINDINGS);
    }
  });

  it('drops an invalid or unbindable code to the default', () => {
    expect(parseMain({ pauseToggle: 7 }).pauseToggle).toBe('KeyP');
    expect(parseMain({ pauseToggle: 'Escape' }).pauseToggle).toBe('KeyP');
    expect(parseMain({ pauseToggle: 'F11' }).pauseToggle).toBe('KeyP');
  });

  it('preserves an explicit null as unbound', () => {
    expect(parseMain({ attackMove: null }).attackMove).toBeNull();
  });

  it("keeps a player's chord over a default that claims the same key", () => {
    const earlier = parseMain({ panLeft: 'KeyP' });
    expect(earlier.panLeft).toBe('KeyP');
    expect(earlier.pauseToggle).toBeNull();
    // Subjects comes first in action order, yet its default must not take the player's F2.
    const later = parseMain({ attackMove: 'F2' });
    expect(later.attackMove).toBe('F2');
    expect(later.residents).toBeNull();
  });

  it('lets a spectator key share a control group chord, never another chord', () => {
    const parsed = parseMain({ watchRevealedMap: 'Digit2', watchSeat1: 'KeyB' });
    expect(parsed.watchRevealedMap).toBe('Digit2');
    expect(parsed.controlGroup2).toBe('Digit2');
    expect(parsed.watchSeat2).toBeNull();
    expect(parsed.watchSeat1).toBe('KeyB');
    expect(parsed.construction).toBeNull();
  });

  it('gives a chord stored twice to the earlier action and unbinds the later one', () => {
    const parsed = parseMain({ panLeft: 'KeyJ', attackMove: 'KeyJ' });
    expect(parsed.panLeft).toBe('KeyJ');
    expect(parsed.attackMove).toBeNull();
  });

  it('puts a stored alternative before every default, and a stored main key before it', () => {
    const parsed = parseKeyBindings({
      main: { attackMove: 'KeyJ' },
      alternative: { roadTool: 'KeyP', patrol: 'KeyJ', attackMove: 'KeyJ' },
    });
    expect(parsed.alternative.roadTool).toBe('KeyP');
    expect(parsed.main.pauseToggle).toBeNull();
    expect(parsed.main.attackMove).toBe('KeyJ');
    expect(parsed.alternative.patrol).toBeNull();
    expect(parsed.alternative.attackMove).toBeNull();
  });

  it('leaves the default alternative out where the player keeps its key on another action', () => {
    const parsed = parseKeyBindings({ main: { keepHeroes: 'KeyX' }, alternative: undefined });
    expect(parsed.main.keepHeroes).toBe('KeyX');
    expect(chordsOf(parsed, 'nextCivilian')).toEqual(['Period']);
    expect(chordsOf(parsed, 'addNextCivilian')).toEqual(['Shift+Period', 'Shift+KeyX']);
  });
});

describe('defaults', () => {
  it('gives no default chord to two conflicting actions', () => {
    const clashes = KEYBINDING_ACTIONS.flatMap((a) =>
      KEYBINDING_ACTIONS.filter(
        (b) =>
          a < b &&
          bindingsConflict(a, b) &&
          chordsOf(DEFAULT_KEY_BINDINGS, a).some((chord) =>
            chordsOf(DEFAULT_KEY_BINDINGS, b).includes(chord),
          ),
      ).map((b) => `${a}/${b}`),
    );
    expect(clashes).toEqual([]);
  });

  it('gives the free civilians X beside the period, with the same modifiers', () => {
    const chords = (['nextCivilian', 'addNextCivilian', 'selectCivilians', 'addCivilians'] as const).map(
      (action) => chordsOf(DEFAULT_KEY_BINDINGS, action),
    );
    expect(chords).toEqual([
      ['Period', 'KeyX'],
      ['Shift+Period', 'Shift+KeyX'],
      ['Alt+Period', 'Alt+KeyX'],
      ['Shift+Alt+Period', 'Shift+Alt+KeyX'],
    ]);
    expect(chordsOf(DEFAULT_KEY_BINDINGS, 'keepHeroes')).toEqual([]);
  });
});

describe('assignBinding', () => {
  it('takes a claimed code over and unbinds its previous owner', () => {
    const next = assignBinding(DEFAULT_KEY_BINDINGS, 'pauseToggle', 'main', 'KeyA');
    expect(next.main.pauseToggle).toBe('KeyA');
    expect(next.main.attackMove).toBeNull();
  });

  it('keeps a control group beside a spectator key given its chord, and unbinds both for another action', () => {
    const spectator = assignBinding(DEFAULT_KEY_BINDINGS, 'watchRevealedMap', 'main', 'Digit3').main;
    expect(spectator.controlGroup3).toBe('Digit3');
    expect(spectator.watchSeat3).toBeNull();
    const pause = assignBinding(DEFAULT_KEY_BINDINGS, 'pauseToggle', 'main', 'Digit3').main;
    expect(pause.controlGroup3).toBeNull();
    expect(pause.watchSeat3).toBeNull();
  });

  it('fills the alternative slot beside the main key and takes the chord from either slot', () => {
    const both = assignBinding(DEFAULT_KEY_BINDINGS, 'pauseToggle', 'alternative', 'KeyX');
    expect(chordsOf(both, 'pauseToggle')).toEqual(['KeyP', 'KeyX']);
    expect(chordsOf(both, 'nextCivilian')).toEqual(['Period']);
    const moved = assignBinding(both, 'pauseToggle', 'alternative', 'KeyP');
    expect(moved.main.pauseToggle).toBeNull();
    expect(chordsOf(moved, 'pauseToggle')).toEqual(['KeyP']);
  });

  it('empties one slot with null', () => {
    const next = assignBinding(DEFAULT_KEY_BINDINGS, 'nextCivilian', 'main', null);
    expect(chordsOf(next, 'nextCivilian')).toEqual(['KeyX']);
    expect(bindingLabel(next, 'nextCivilian')).toBe('X');
  });
});

describe('isBindableCode', () => {
  it('rejects modifiers and browser-owned keys', () => {
    for (const code of ['ShiftLeft', 'ControlLeft', 'AltRight', 'MetaLeft', 'Enter', 'F11', 'F12']) {
      expect(isBindableCode(code), code).toBe(false);
    }
  });
});

describe('Escape', () => {
  it('is bindable, but only plain and only to the game menu', () => {
    expect(isBindableCode('Escape')).toBe(true);
    expect(isBindableBinding('Escape')).toBe(true);
    expect(isBindableBinding('Shift+Escape')).toBe(false);
    expect(bindingAllowedFor('gameMenu', 'Escape')).toBe(true);
    expect(bindingAllowedFor('gameMenu', 'KeyM')).toBe(true);
    for (const action of ['pauseToggle', 'construction', 'actionRing', 'controlGroup1'] as const) {
      expect(bindingAllowedFor(action, 'Escape'), action).toBe(false);
    }
  });

  it('never sticks to another action through storage', () => {
    const parsed = parseMain({ pauseToggle: 'Escape', gameMenu: 'KeyM' });
    expect(parsed.pauseToggle).toBe(DEFAULT_KEY_BINDINGS.main.pauseToggle);
    expect(parsed.gameMenu).toBe('KeyM');
  });
});

describe('input chords', () => {
  it('accepts normalized keyboard and mouse chords', () => {
    for (const binding of ['Shift+Digit2', 'Ctrl+KeyG', 'Ctrl+Shift+KeyG', 'Ctrl+Mouse2', 'Primary+Mouse2']) {
      expect(isBindableBinding(binding), binding).toBe(true);
    }
    for (const binding of [
      'ShiftLeft+Digit2',
      'Shift+Shift+Digit2',
      'Shift+Ctrl+KeyG',
      'Ctrl+Primary+Mouse2',
      'Mouse4',
      'Ctrl+Escape',
    ]) {
      expect(isBindableBinding(binding), binding).toBe(false);
    }
  });

  it('keeps work-flag bindings modified and away from the camera button', () => {
    expect(bindingAllowedFor('workFlagOrder', 'Ctrl+Mouse2')).toBe(true);
    expect(bindingAllowedFor('workFlagOrder', 'Mouse2')).toBe(false);
    expect(bindingAllowedFor('workFlagOrder', 'Shift+Mouse1')).toBe(false);
    expect(bindingAllowedFor('workFlagOrder', 'Shift+Mouse0')).toBe(false);
    expect(bindingAllowedFor('workFlagOrder', 'Shift+Mouse2')).toBe(false); // the queued walk
  });

  it('matches the primary mouse modifier to Ctrl or Cmd', () => {
    const event = (overrides: Partial<MouseEvent>) =>
      ({
        button: 2,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        metaKey: false,
        ...overrides,
      }) as MouseEvent;
    expect(matchesMouseBinding(event({ ctrlKey: true }), ['Primary+Mouse2'])).toBe(true);
    expect(matchesMouseBinding(event({ metaKey: true }), ['Primary+Mouse2'])).toBe(true);
    expect(matchesMouseBinding(event({ shiftKey: true }), ['Primary+Mouse2'])).toBe(false);
  });
});

describe('matchesKeyboardBindingUnderShift', () => {
  const press = (code: string, mods: { shiftKey?: boolean; ctrlKey?: boolean } = {}) => ({
    code,
    shiftKey: mods.shiftKey ?? false,
    ctrlKey: mods.ctrlKey ?? false,
    altKey: false,
    metaKey: false,
  });

  it('takes an order key with Shift held, as a Shift-queue goes on', () => {
    expect(matchesKeyboardBindingUnderShift(press('KeyA'), ['KeyA'])).toBe(true);
    expect(matchesKeyboardBindingUnderShift(press('KeyA', { shiftKey: true }), ['KeyA'])).toBe(true);
  });

  it('still tells the other modifiers and a Shift binding apart', () => {
    expect(matchesKeyboardBindingUnderShift(press('KeyA', { shiftKey: true, ctrlKey: true }), ['KeyA'])).toBe(
      false,
    );
    expect(matchesKeyboardBindingUnderShift(press('KeyA'), ['Shift+KeyA'])).toBe(false);
    expect(matchesKeyboardBindingUnderShift(press('KeyB', { shiftKey: true }), ['KeyA'])).toBe(false);
    expect(matchesKeyboardBindingUnderShift(press('KeyA', { shiftKey: true }), [])).toBe(false);
  });
});

import { messages } from '@open-northland/i18n';
import {
  assignBinding,
  bindingAllowedFor,
  bindingFromKeyboardEvent,
  bindingFromMouseEvent,
  CONTROL_GROUP_ACTIONS,
  isSpectatorAction,
  KEYBINDING_ACTIONS,
  KEYBINDING_SLOTS,
  type KeybindingAction,
  type KeybindingSlot,
  keyDisplayLabel,
} from '@open-northland/ui/keybindings';
import { settingRow } from './controls.js';
import type { MenuSettings } from './store.js';

/** The group-recall keys, whose rows also explain the centring press. */
const RECALL_ACTIONS: ReadonlySet<string> = new Set(CONTROL_GROUP_ACTIONS);
/** The camera's fixed numpad scrolling, as its row names the keys. */
const NUMPAD_PAN_KEYS = 'Num 8 2 4 6 / 7 9 1 3';
/** No binding may take it, so while a chip waits for a chord it empties the slot instead. */
const CLEAR_CODE = 'Backspace';
/** An empty alternative slot: most actions have none, so it stays quieter than a missing main key. */
const EMPTY_ALTERNATIVE = '+';

export interface ControlsTab {
  rows(): HTMLElement[];
  disarm(): void;
}

const focusKey = (action: KeybindingAction, slot: KeybindingSlot): string => `binding:${action}:${slot}`;

export function createControlsTab(opts: {
  readonly current: () => MenuSettings;
  readonly update: (patch: Partial<MenuSettings>) => Promise<boolean>;
  readonly repaintPanel: (focusKey?: string) => void;
}): ControlsTab {
  let cancelCapture: (() => void) | null = null;

  const paintKeyChip = (chip: HTMLElement, action: KeybindingAction, slot: KeybindingSlot): void => {
    const text = messages().mainMenu.settings;
    const binding = opts.current().keyBindings[slot][action];
    const empty = slot === 'main' ? text.bindingUnassigned : EMPTY_ALTERNATIVE;
    chip.classList.remove('is-capturing');
    chip.classList.toggle('is-unassigned', binding === null);
    chip.textContent = binding === null ? empty : keyDisplayLabel(binding);
    if (slot === 'alternative') {
      const shown = binding === null ? text.bindingUnassigned : keyDisplayLabel(binding);
      chip.setAttribute('aria-label', `${text.alternativeBinding}: ${shown}`);
    }
  };

  const startCapture = (action: KeybindingAction, slot: KeybindingSlot, chip: HTMLButtonElement): void => {
    cancelCapture?.();
    const text = messages().mainMenu.settings;
    chip.classList.add('is-capturing');
    chip.textContent = action === 'workFlagOrder' ? text.pointerBindingPrompt : text.bindingPrompt;
    const stop = (): void => {
      cancelCapture = null;
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
      window.removeEventListener('blur', stop);
      paintKeyChip(chip, action, slot);
    };
    const take = (event: Event, binding: string | null): void => {
      event.preventDefault();
      event.stopPropagation();
      const next = assignBinding(opts.current().keyBindings, action, slot, binding);
      void opts.update({ keyBindings: next }).then((applied) => {
        stop();
        if (applied) opts.repaintPanel(focusKey(action, slot));
      });
    };
    const onKey = (event: KeyboardEvent): void => {
      if (!chip.isConnected) {
        stop();
        return;
      }
      if (event.code === 'Escape' && !bindingAllowedFor(action, 'Escape')) {
        event.preventDefault();
        event.stopPropagation();
        stop();
        return;
      }
      if (event.code === CLEAR_CODE) {
        take(event, null);
        return;
      }
      const binding = bindingFromKeyboardEvent(event);
      if (binding === null || !bindingAllowedFor(action, binding)) return;
      take(event, binding);
    };
    const onMouse = (event: MouseEvent): void => {
      const binding = bindingFromMouseEvent(event);
      if (binding === null || !bindingAllowedFor(action, binding)) {
        if (event.target !== chip) stop();
        return;
      }
      take(event, binding);
    };
    cancelCapture = stop;
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    window.addEventListener('blur', stop);
  };

  const rows = (): HTMLElement[] => {
    const text = messages().mainMenu.settings;
    const keyChip = (action: KeybindingAction, slot: KeybindingSlot): HTMLButtonElement => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'main-menu__settings-key';
      chip.dataset.settingsFocus = focusKey(action, slot);
      paintKeyChip(chip, action, slot);
      chip.addEventListener('click', () => startCapture(action, slot, chip));
      return chip;
    };
    const rebindable = KEYBINDING_ACTIONS.map((action) => {
      const chips = document.createElement('div');
      chips.className = 'main-menu__settings-keys';
      chips.append(...KEYBINDING_SLOTS.map((slot) => keyChip(action, slot)));
      return settingRow(text.bindings[action], chips, {
        tip: [
          action === 'workFlagOrder'
            ? text.pointerBindingRebindTip
            : bindingAllowedFor(action, 'Escape')
              ? text.escapeBindingRebindTip
              : text.bindingRebindTip,
          text.bindingClearTip,
          ...(RECALL_ACTIONS.has(action) ? [text.recallSelectedTip] : []),
          ...(action === 'hudToggle' ? [text.hudToggleTip] : []),
          ...(isSpectatorAction(action) ? [text.spectatorKeyTip] : []),
        ].join(' '),
      });
    });
    const fixedRow = (label: string, keys: string): HTMLDivElement => {
      const chip = document.createElement('span');
      chip.className = 'main-menu__settings-key is-fixed';
      chip.textContent = keys;
      return settingRow(label, chip, { tip: text.bindingFixedTip });
    };
    return [
      ...rebindable,
      fixedRow(text.bindings.cancel, 'Esc'),
      fixedRow(text.bindings.numpadPan, NUMPAD_PAN_KEYS),
      fixedRow(text.bindings.toggleSelection, text.shiftClick),
      fixedRow(text.bindings.queueOrder, text.shiftOrder),
      fixedRow(text.bindings.selectJobMates, text.doubleClick),
      fixedRow(text.bindings.coarseStep, text.ctrlClick),
      fixedRow(text.bindings.craftToggle, text.ctrlClick),
    ];
  };

  return {
    rows,
    disarm: () => cancelCapture?.(),
  };
}

import { components } from '@open-northland/sim';
import { element, setAttribute, setTip } from '@open-northland/ui/parts/dom';
import { quietTextField } from '@open-northland/ui/parts/text-field';

const { ASSISTANT_EXPERIENCE_LIMIT_MIN: MIN, ASSISTANT_EXPERIENCE_LIMIT_MAX: MAX } = components;

/** The percent `text` names, kept in the limit's range; null while it names none. */
export function limitFromText(text: string): number | null {
  const typed = Number.parseInt(text, 10);
  return Number.isFinite(typed) ? Math.min(MAX, Math.max(MIN, typed)) : null;
}

/** A typed percent; `onChange` receives it, brought into the range, once the field is left by Enter or a press
 *  elsewhere. Escape leaves it as it was. */
export interface LimitField {
  readonly element: HTMLElement;
  update(percent: number, enabled: boolean): void;
}

const MAX_DIGITS = String(MAX).length;

export function createLimitField(
  label: string,
  tip: string,
  onChange: (percent: number) => void,
): LimitField {
  const field = element('label', 'on-asst-limit');
  setTip(field, tip);
  const input = quietTextField(element('input', ''));
  // A number input would step on the up and down arrows, which pan the map.
  input.type = 'text';
  input.inputMode = 'numeric';
  input.maxLength = MAX_DIGITS;
  input.setAttribute('aria-label', label);
  const unit = element('span', '');
  unit.textContent = '%';
  field.append(input, unit);
  let shown = '';
  // A press places the caret after the focus lands, so the text is selected once the click is through.
  let entered = false;
  input.addEventListener('focus', () => {
    entered = true;
    input.select();
  });
  input.addEventListener('click', () => {
    if (entered) input.select();
    entered = false;
  });
  input.addEventListener('input', () => {
    entered = false;
    const digits = input.value.replace(/\D/g, '');
    if (digits !== input.value) input.value = digits;
  });
  input.addEventListener('blur', () => {
    const percent = limitFromText(input.value);
    if (percent !== null) onChange(percent);
    input.value = shown;
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation(); // the game's Escape would drop the selection
      input.value = shown;
    }
    if (event.key === 'Enter' || event.key === 'Escape') input.blur();
  });
  return {
    element: field,
    update(percent, enabled): void {
      input.disabled = !enabled;
      setAttribute(field, 'aria-disabled', String(!enabled));
      shown = String(percent);
      if (document.activeElement !== input && input.value !== shown) input.value = shown;
    },
  };
}

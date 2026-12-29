import { components } from '@open-northland/sim';
import { element, setAttribute, setTip } from '@open-northland/ui/parts/dom';
import { quietTextField } from '@open-northland/ui/parts/text-field';

const { ASSISTANT_EXPERIENCE_LIMIT_MIN: MIN, ASSISTANT_EXPERIENCE_LIMIT_MAX: MAX } = components;

/** The percent `text` names, kept in the limit's range; null while it names none. */
export function limitFromText(text: string): number | null {
  const typed = Number.parseInt(text, 10);
  return Number.isFinite(typed) ? Math.min(MAX, Math.max(MIN, typed)) : null;
}

/** A typed percent; `onChange` receives each percent the text names as it is typed. */
export interface LimitField {
  readonly element: HTMLElement;
  update(percent: number, enabled: boolean): void;
}

export function createLimitField(
  label: string,
  tip: string,
  onChange: (percent: number) => void,
): LimitField {
  const field = element('label', 'on-asst-limit');
  setTip(field, tip);
  const input = quietTextField(element('input', ''));
  input.type = 'number';
  input.min = String(MIN);
  input.max = String(MAX);
  input.setAttribute('aria-label', label);
  const unit = element('span', '');
  unit.textContent = '%';
  field.append(input, unit);
  let shown = '';
  // A press on the map keeps the field focused, so a `change` commit could never come.
  input.addEventListener('input', () => {
    const percent = limitFromText(input.value);
    if (percent === null) return;
    if (Number(input.value) !== percent) input.value = String(percent);
    onChange(percent);
  });
  input.addEventListener('blur', () => {
    input.value = shown;
  });
  input.addEventListener('keydown', (event) => {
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

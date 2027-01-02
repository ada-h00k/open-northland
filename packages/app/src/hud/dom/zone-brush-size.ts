import { messages } from '@open-northland/i18n';
import { setDisabled, setTip } from '@open-northland/ui/parts/dom';
import { attachTipLayer, type TipChip } from '@open-northland/ui/parts/tip-layer';

/** The forbidden zone brush's size stepper in the placement strip. */
export interface ZoneBrushSize {
  /** Show step `step` of `steps`, or hide the stepper for null. */
  show(step: number | null, steps: number): void;
  dispose(): void;
}

/** `onStep` takes the brush one size down (-1) or up (1). */
export function createZoneBrushSize(
  mount: (row: HTMLElement) => void,
  tooltip: TipChip,
  onStep: (by: -1 | 1) => void,
): ZoneBrushSize {
  const copy = messages().hud.mapOverlays;
  const element = document.createElement('div');
  element.className = 'on-strip__toggles on-zone-size';
  element.hidden = true;
  const stepButton = (by: -1 | 1, sign: string, tip: string): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'on-strip__toggle';
    button.textContent = sign;
    button.setAttribute('aria-label', tip);
    setTip(button, tip);
    // A press on the button must not reach the map under it as a stroke.
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      button.blur();
      onStep(by);
    });
    return button;
  };
  const less = stepButton(-1, '−', copy.brushSmaller);
  const more = stepButton(1, '+', copy.brushLarger);
  const size = document.createElement('span');
  size.className = 'on-zone-size__value';
  element.append(less, size, more);
  const tips = attachTipLayer(element, tooltip);
  mount(element);
  return {
    show: (step, steps) => {
      element.hidden = step === null;
      if (step === null) {
        tips.hide();
        return;
      }
      size.textContent = `${step + 1}/${steps}`;
      setDisabled(less, step === 0);
      setDisabled(more, step === steps - 1);
    },
    dispose: () => {
      tips.dispose();
      element.remove();
    },
  };
}

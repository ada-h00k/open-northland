import { messages } from '@open-northland/i18n';
import type { ForbiddenZoneShape } from '@open-northland/sim';
import { setAttribute, setDisabled, setTip } from '@open-northland/ui/parts/dom';
import { attachTipLayer, type TipChip } from '@open-northland/ui/parts/tip-layer';

/** The brush as its controls show it. */
export interface ZoneBrushState {
  readonly shape: ForbiddenZoneShape;
  /** The size in hand, counted from 0, of `steps` sizes. */
  readonly step: number;
  readonly steps: number;
}

/** The forbidden zone brush's shapes and size in the placement strip. */
export interface ZoneBrushBar {
  /** Show the brush in hand, or hide the controls for null. */
  show(brush: ZoneBrushState | null): void;
  dispose(): void;
}

const SHAPE_ICONS: Readonly<Record<ForbiddenZoneShape, string>> = {
  circle:
    '<svg class="on-zone-brush__shape" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/></svg>',
  square:
    '<svg class="on-zone-brush__shape" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 3.5h13v13h-13z"/></svg>',
};

/** `onStep` takes the brush one size down (-1) or up (1), `onShape` takes up another shape. */
export function createZoneBrushBar(
  mount: (row: HTMLElement) => void,
  tooltip: TipChip,
  onStep: (by: -1 | 1) => void,
  onShape: (shape: ForbiddenZoneShape) => void,
): ZoneBrushBar {
  const copy = messages().hud.mapOverlays;
  const element = document.createElement('div');
  element.className = 'on-strip__toggles on-zone-brush';
  element.hidden = true;
  const control = (content: string, tip: string, press: () => void): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'on-strip__toggle';
    button.innerHTML = content;
    button.setAttribute('aria-label', tip);
    setTip(button, tip);
    // A press on the button must not reach the map under it as a stroke.
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      button.blur();
      press();
    });
    return button;
  };
  const shapes: Readonly<Record<ForbiddenZoneShape, HTMLButtonElement>> = {
    circle: control(SHAPE_ICONS.circle, copy.brushCircle, () => onShape('circle')),
    square: control(SHAPE_ICONS.square, copy.brushSquare, () => onShape('square')),
  };
  const less = control('−', copy.brushSmaller, () => onStep(-1));
  const more = control('+', copy.brushLarger, () => onStep(1));
  const size = document.createElement('span');
  size.className = 'on-zone-brush__size';
  element.append(shapes.circle, shapes.square, less, size, more);
  const tips = attachTipLayer(element, tooltip);
  mount(element);
  return {
    show: (brush) => {
      element.hidden = brush === null;
      if (brush === null) {
        tips.hide();
        return;
      }
      setAttribute(shapes.circle, 'aria-pressed', String(brush.shape === 'circle'));
      setAttribute(shapes.square, 'aria-pressed', String(brush.shape === 'square'));
      size.textContent = `${brush.step + 1}/${brush.steps}`;
      setDisabled(less, brush.step === 0);
      setDisabled(more, brush.step === brush.steps - 1);
    },
    dispose: () => {
      tips.dispose();
      element.remove();
    },
  };
}

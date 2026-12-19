import type { UpdateWindowBridge } from '../../update-preload.js';
import type { UpdateScreen } from '../screen.js';

declare global {
  interface Window {
    readonly updateWindow?: UpdateWindowBridge;
  }
}

const PERCENT = 100;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function draw(root: HTMLElement, screen: UpdateScreen, bridge: UpdateWindowBridge): void {
  const body = element('div', 'update__body');
  body.append(element('h1', 'update__heading', screen.heading));
  for (const paragraph of screen.paragraphs) body.append(element('p', 'update__text', paragraph));
  if (screen.progress !== null) {
    const bar = element('div', 'update__bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(PERCENT));
    bar.setAttribute('aria-valuenow', String(Math.round(screen.progress.fraction * PERCENT)));
    const fill = element('div', 'update__bar-fill');
    fill.style.width = `${screen.progress.fraction * PERCENT}%`;
    bar.append(fill);
    body.append(bar, element('p', 'update__progress', screen.progress.label));
  }
  const buttons = element('div', 'update__buttons');
  for (const button of screen.buttons) {
    const node = element(
      'button',
      button.primary ? 'update__button update__button--primary' : 'update__button',
      button.label,
    );
    node.type = 'button';
    node.addEventListener('click', () => bridge.act(button.action));
    buttons.append(node);
  }
  document.documentElement.lang = screen.lang;
  root.replaceChildren(body, buttons);
}

const bridge = window.updateWindow;
const root = document.getElementById('update');
if (bridge !== undefined && root !== null) {
  bridge.onScreen((screen) => draw(root, screen, bridge));
  void bridge.screen().then((screen) => {
    if (screen !== null) draw(root, screen, bridge);
  });
}

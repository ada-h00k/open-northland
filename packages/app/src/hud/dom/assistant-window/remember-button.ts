import { messages } from '@open-northland/i18n';
import { GLYPH } from '@open-northland/ui/icons';
import { button, setClass, setHidden, setTip, write } from '@open-northland/ui/parts/dom';

/** `changed`: a press would change what is remembered; `kept`: the settings are the remembered ones; `plain`:
 *  nothing is remembered and nothing differs from a game's own start. */
export type RememberState = 'hidden' | 'changed' | 'kept' | 'plain';

export interface RememberButton {
  readonly element: HTMLButtonElement;
  update(state: RememberState): void;
}

/** The quiet button in the window's head that keeps its settings for the next games. It lights up once there is
 *  something to keep and turns into a tick when it is kept. */
export function createRememberButton(press: () => void): RememberButton {
  const copy = messages().hud.assistant.remember;
  const node = button('on-asst-remember', `<i></i><span></span>`);
  const [mark, text] = node.children;
  if (mark === undefined || text === undefined) throw new Error('assistant: remember button');
  setTip(node, copy.tip);
  let shown: RememberState | null = null;
  node.addEventListener('click', () => {
    if (shown === 'changed') press();
  });
  return {
    element: node,
    update(state) {
      if (state === shown) return;
      shown = state;
      setHidden(node, state === 'hidden');
      setClass(node, 'is-changed', state === 'changed');
      setClass(node, 'is-kept', state === 'kept');
      node.setAttribute('aria-disabled', String(state !== 'changed'));
      mark.innerHTML = state === 'kept' ? GLYPH.check : GLYPH.bookmark;
      write(text, state === 'kept' ? copy.kept : copy.label);
    },
  };
}

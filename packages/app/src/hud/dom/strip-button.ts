import { button } from '@open-northland/ui/parts/dom';

/** A button in the placement strip, which hangs over the map while a tool is held. */
export function createStripButton(className: string, html: string, onPress: () => void): HTMLButtonElement {
  const node = button(className, html);
  // A press on the button must not reach the map under it as a click of the held tool.
  node.addEventListener('pointerdown', (event) => event.stopPropagation());
  node.addEventListener('click', (event) => {
    event.stopPropagation();
    // Enter and Space stay the game's while the tool is held.
    node.blur();
    onPress();
  });
  return node;
}

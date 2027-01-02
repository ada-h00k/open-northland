import { type PickGesture, pickGestureOf } from './tool-panel/residents/rows.js';

/** Ctrl and Cmd both toggle; onPress also takes the context-menu event macOS sends for Ctrl click. */
export const gestureOf = (event: MouseEvent): PickGesture =>
  pickGestureOf({ range: event.shiftKey, toggle: event.ctrlKey || event.metaKey });

/** Whether a press replaces the selection and shows it, as a key or a plain click does. With a modifier it
 *  adds. */
export const showsPick = (event: MouseEvent | KeyboardEvent): boolean =>
  !(event instanceof MouseEvent) || gestureOf(event) === 'show';

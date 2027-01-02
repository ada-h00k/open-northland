/** `MouseEvent.button` values. */
export const LEFT_BUTTON = 0;
export const MIDDLE_BUTTON = 1;
export const RIGHT_BUTTON = 2;

export type ButtonPress = Pick<MouseEvent, 'button' | 'ctrlKey'>;

/** macOS turns Ctrl with the left button into a right-button press. */
function platformCtrlClickIsRightButton(): boolean {
  return typeof navigator !== 'undefined' && /Macintosh|Mac OS X/.test(navigator.userAgent);
}

/** Whether a press is the right button's. Where Ctrl+left-click arrives as button 2, a Ctrl press counts as the
 *  primary press, so a wall tool stays armed for the next line. */
export function isRightPress(
  e: ButtonPress,
  ctrlClickIsRightButton = platformCtrlClickIsRightButton(),
): boolean {
  return e.button === RIGHT_BUTTON && !(e.ctrlKey && ctrlClickIsRightButton);
}

/** Whether a mouseup ends the press of `button`: its own, or one that leaves no button down, since a Ctrl let
 *  go on the way may rename the button where Ctrl+left-click is the right one. */
export function endsPress(e: Pick<MouseEvent, 'button' | 'buttons'>, button: number): boolean {
  return e.button === button || e.buttons === 0;
}

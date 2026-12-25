import { BUTTON_ICONS, type ButtonIcon } from '@open-northland/data';
import {
  buttonIconMarkup,
  isRiteIcon,
  type RiteIcon,
  riteIconMarkup,
} from '@open-northland/ui/parts/button-icon';

/** A picture on a button or a notice: one a map may give its buttons, or one of the seat's own rites. */
export type ButtonPicture = ButtonIcon | RiteIcon;

/** `picture` in a box `className` sizes. */
export function buttonPictureMarkup(picture: ButtonPicture, className: string): string {
  return isRiteIcon(picture)
    ? riteIconMarkup(picture, className)
    : buttonIconMarkup(BUTTON_ICONS.indexOf(picture), className);
}

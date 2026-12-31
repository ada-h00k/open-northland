/** The player's own choice, shown and changed on from the click. A view of the room that was on its way by then
 *  still tells of the choice before, so the last one made stands until the relay shows or refuses it. */
export function ownChoice<T>(key: (choice: T) => string) {
  /** Boxed, as null may be a choice. */
  let made: { readonly choice: T } | null = null;
  return {
    make(choice: T): void {
      made = { choice };
    },
    refused(): void {
      made = null;
    },
    /** A view came with `told`; `open` is whether an answer may still follow. */
    seen(told: T, open: boolean): void {
      if (!open || (made !== null && key(made.choice) === key(told))) made = null;
    },
    over: (told: T): T => (made === null ? told : made.choice),
  };
}

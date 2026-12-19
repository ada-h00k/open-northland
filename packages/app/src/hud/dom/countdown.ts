const SECONDS_PER_MINUTE = 60;
const SECONDS_DIGITS = 2;

/** `m:ss` of a countdown in game seconds, a part second counted whole. */
export function countdownText(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(SECONDS_DIGITS, '0');
  return `${Math.floor(whole / SECONDS_PER_MINUTE)}:${rest}`;
}

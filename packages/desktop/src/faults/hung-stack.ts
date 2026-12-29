import type { WebFrameMain } from 'electron';

/** A hung page that never yields its stack is recorded without one. */
const HUNG_STACK_TIMEOUT_MS = 5_000;
/**
 * The vitals entry with the milliseconds a page took to answer for its stack. Running JavaScript answers
 * at once, so the stack is what hung the page. A page that waits, or sits in native code, answers once it
 * runs JavaScript again: a late stack, or none, names no cause.
 */
export const STACK_AFTER_FACT = 'stackAfterMs';
/**
 * One V8 frame line (`    at f (app://game/assets/a.js:1:2)`). Without the page's `Document-Policy`
 * opt-in Chromium answers with an explanatory sentence instead, which is not a stack.
 */
const STACK_FRAME = /^\s*at \S/m;

export interface StackSource {
  readonly mainFrame: Pick<WebFrameMain, 'collectJavaScriptCallStack'>;
}

/** The hung page's JavaScript stack: the page opts in through its `Document-Policy` header. */
export async function hungStack(contents: StackSource): Promise<string | undefined> {
  let stopTimer = (): void => {};
  const timeout = new Promise<undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), HUNG_STACK_TIMEOUT_MS);
    stopTimer = () => clearTimeout(timer);
  });
  try {
    const stack = await Promise.race([contents.mainFrame.collectJavaScriptCallStack(), timeout]);
    return typeof stack === 'string' && STACK_FRAME.test(stack) ? stack : undefined;
  } catch {
    return undefined;
  } finally {
    stopTimer();
  }
}

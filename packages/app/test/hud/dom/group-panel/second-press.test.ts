// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { awaitSecondPress } from '../../../../src/hud/dom/group-panel/second-press.js';

const RIGHT_BUTTON = 2;

let stop = (): void => {};
afterEach(() => {
  stop();
  document.body.replaceChildren();
});

/** A control the first press left under the cursor, and what of a press reaches it. */
function control() {
  const node = document.createElement('button');
  const reached: string[] = [];
  for (const type of ['mousedown', 'click', 'dblclick']) {
    node.addEventListener(type, () => reached.push(type));
  }
  document.body.append(node);
  const press = (detail: number, button = 0): void => {
    const types = detail === 2 ? ['mousedown', 'click', 'dblclick'] : ['mousedown', 'click'];
    for (const type of types) node.dispatchEvent(new MouseEvent(type, { bubbles: true, detail, button }));
  };
  return { press, reached };
}

describe('the second press of a double one', () => {
  it('runs its own action once and never reaches the control under the cursor', () => {
    const { press, reached } = control();
    let seconds = 0;
    stop = awaitSecondPress(() => seconds++);
    press(2);
    expect(seconds).toBe(1);
    expect(reached).toEqual([]);

    press(3);
    expect(reached).toEqual(['mousedown', 'click']);
    press(2);
    expect(seconds).toBe(1);
  });

  it('lets a press elsewhere or by another button through and waits no longer', () => {
    for (const [detail, button] of [
      [1, 0],
      [2, RIGHT_BUTTON],
    ] as const) {
      const { press, reached } = control();
      let seconds = 0;
      stop = awaitSecondPress(() => seconds++);
      press(detail, button);
      expect(reached).toContain('click');
      press(2);
      expect(seconds).toBe(0);
    }
  });
});

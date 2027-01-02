// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { GroupMemberModel } from '../../../../src/hud/details-panel/model/index.js';
import { createMemberRoster } from '../../../../src/hud/dom/group-panel/members.js';

afterEach(() => document.body.replaceChildren());

/** The grid's row height and gap in design px (foundation.css `.on-roster--compact`). */
const ROW_PX = 34;
const GAP_PX = 3;
/** Past the compact threshold, so ten wells to a row. */
const MEMBERS = 200;
const COLUMNS = 10;
const VIEW_ROWS = 4;

const settler = (id: number): GroupMemberModel => ({
  id,
  look: 'settler',
  kind: 'settler',
  name: `Settler ${id}`,
  kindLabel: 'settler',
  healthPct: 100,
  needs: { hungerPct: 100, fatiguePct: 100 },
  bag: [],
});

describe('member roster on the page', () => {
  it('redraws a well when only the needs of its member changed', () => {
    const roster = createMemberRoster(
      () => {},
      () => {},
    );
    document.body.append(roster.element);
    const fresh = settler(1);
    roster.update([fresh], [fresh]);
    const tired = { ...fresh, needs: { hungerPct: 100, fatiguePct: 40 } };
    roster.update([tired], [tired]);
    const well = roster.element.querySelector<HTMLElement>('.on-roster__well');
    expect(well?.style.getPropertyValue('--fatigue')).toBe('40%');
    expect(well?.classList.contains('on-roster__well--no-needs')).toBe(false);

    const needless = { ...fresh, needs: null };
    roster.update([needless], [needless]);
    expect(well?.classList.contains('on-roster__well--no-needs')).toBe(true);
  });

  it('keeps a focused well focused while a scroll shifts the attached rows', () => {
    const roster = createMemberRoster(
      () => {},
      () => {},
    );
    // The page's stylesheet is not loaded here; the grid's pitch is what the roster reads.
    roster.element.style.gridAutoRows = `${ROW_PX}px`;
    roster.element.style.rowGap = `${GAP_PX}px`;
    document.body.append(roster.element);
    const members = Array.from({ length: MEMBERS }, (_, n) => settler(n + 1));
    roster.update(members, members);
    roster.setRows(VIEW_ROWS);
    const wellsAttached = (): number => roster.element.querySelectorAll('.on-roster__well').length;
    const before = wellsAttached();
    expect(before).toBeLessThan(MEMBERS);

    // A well in the fourth row stays attached after the view moves four rows down.
    const focusedRow = 3;
    const focused = roster.element.querySelectorAll<HTMLElement>('.on-roster__well')[focusedRow * COLUMNS];
    focused?.focus();
    expect(document.activeElement).toBe(focused);
    roster.element.scrollTop = VIEW_ROWS * (ROW_PX + GAP_PX);
    roster.element.dispatchEvent(new Event('scroll'));

    expect(roster.element.firstElementChild?.classList.contains('on-roster__pad')).toBe(true);
    expect(roster.element.contains(focused ?? null)).toBe(true);
    expect(document.activeElement).toBe(focused);
  });

  it('hands on a press in the same task, without waiting for a second one', () => {
    const presses: string[] = [];
    const roster = createMemberRoster(
      (member, press) => presses.push(`${press} ${member.id}`),
      () => {},
    );
    document.body.append(roster.element);
    roster.update([settler(1)], [settler(1)]);
    roster.element
      .querySelector('.on-roster__well')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(presses).toEqual(['only 1']);
  });

  it("badges each good of a member's bag, names it in the tooltip, and repaints only a changed bag", () => {
    const painted: string[] = [];
    const roster = createMemberRoster(
      () => {},
      (_frame, goodId) => painted.push(goodId),
    );
    document.body.append(roster.element);
    const show = (member: GroupMemberModel): void => roster.update([member], [member]);
    const badges = (): number => roster.element.querySelectorAll('.on-roster__bag .on-good').length;
    const bag = [
      { goodId: 'mead', label: 'Mead', count: 2 },
      { goodId: 'provisions', label: 'Provisions', count: 1 },
    ];
    show({ ...settler(1), bag });
    expect(badges()).toBe(2);
    expect(painted).toEqual(['mead', 'provisions']);
    const tip = roster.element.querySelector('.on-roster__well')?.getAttribute('aria-description');
    expect(tip).toContain('Mead ×2 · Provisions');

    show({ ...settler(1), bag, healthPct: 50 });
    expect(painted).toHaveLength(2);
    show(settler(1));
    expect(badges()).toBe(0);
  });

  it('paints the badges of a bag that changed while its well was scrolled away', async () => {
    // The game's painter resolves its picture first and skips a frame that left the page meanwhile.
    const roster = createMemberRoster(
      () => {},
      (frame, goodId) => {
        void Promise.resolve().then(() => {
          if (frame.isConnected) frame.dataset.good = goodId;
        });
      },
    );
    roster.element.style.gridAutoRows = `${ROW_PX}px`;
    roster.element.style.rowGap = `${GAP_PX}px`;
    document.body.append(roster.element);
    const scrollTo = (top: number): void => {
      roster.element.scrollTop = top;
      roster.element.dispatchEvent(new Event('scroll'));
    };
    const carrying = (goodId: string) =>
      Array.from({ length: MEMBERS }, (_, n) => ({
        ...settler(n + 1),
        bag: [{ goodId, label: goodId, count: 1 }],
      }));
    const mead = carrying('mead');
    roster.update(mead, mead);
    roster.setRows(VIEW_ROWS);
    scrollTo(3 * VIEW_ROWS * (ROW_PX + GAP_PX));
    const spice = carrying('spice');
    roster.update(spice, spice);
    await Promise.resolve();
    scrollTo(0);
    await Promise.resolve();

    const frames = [...roster.element.querySelectorAll<HTMLElement>('.on-roster__bag .on-good__frame')];
    expect(frames.length).toBeGreaterThan(0);
    expect(new Set(frames.map((frame) => frame.dataset.good))).toEqual(new Set(['spice']));
  });
});

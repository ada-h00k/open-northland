// @vitest-environment jsdom

import { type MapSelectItem, mapItem } from '@open-northland/content/map-source/listing';
import { MAP_TYPE, type MapsIndexPlayerSlot, type RankedSettings } from '@open-northland/data';
import { formatNumber, setActiveLocale } from '@open-northland/i18n';
import { levelBonusOf, levelBonusText } from '@open-northland/world/game/match/level-bonus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TINY_FINGERPRINT } from '../../../../../content/test/support/catalog-maps.js';
import { lobbyScreen } from '../../../../src/entries/main-menu/lobby/index.js';
import { initialLobbyMemory, type LobbyMemory } from '../../../../src/entries/main-menu/lobby/model.js';
import type { MountedScreen } from '../../../../src/entries/main-menu/model.js';
import { menuSettings, updateSettings } from '../../../../src/entries/main-menu/settings/state.js';

const VIKING = 1;
const slot = (player: number, claimable: boolean): MapsIndexPlayerSlot => ({
  player,
  type: claimable ? 'human' : 'ai',
  tribeId: VIKING,
  colorId: player,
  claimable,
  hidden: false,
  aiAllowed: true,
  noneAllowed: true,
  hasComputerControl: true,
});

function map(
  id: string,
  type: number,
  players: readonly MapsIndexPlayerSlot[],
  mode?: string,
): MapSelectItem {
  return mapItem(
    {
      id,
      name: { pol: id },
      fingerprint: TINY_FINGERPRINT,
      minimap: false,
      mapTypes: [type],
      players: [...players],
      ...(mode === undefined ? {} : { mode: { of: 'forteca', name: { pol: mode } } }),
    },
    'pol',
  );
}

const mounted: MountedScreen[] = [];
function lobby(
  item: MapSelectItem,
  memory: LobbyMemory = initialLobbyMemory(),
  ranked: RankedSettings | null = null,
  ask: () => Promise<RankedSettings | null> = async () => null,
) {
  const launch = vi.fn<(search: string) => void>();
  const screen = lobbyScreen(item, vi.fn(), memory, launch, null, { settings: ranked, ask });
  mounted.push(screen);
  document.body.append(screen.element);
  const q = (selector: string): HTMLElement => {
    const found = screen.element.querySelector<HTMLElement>(selector);
    if (found === null) throw new Error(`missing ${selector}`);
    return found;
  };
  const option = (label: string): HTMLElement => {
    const found = [...screen.element.querySelectorAll<HTMLElement>('.main-menu__dropdown-option')].find(
      ({ textContent }) => textContent?.startsWith(label),
    );
    if (found === undefined) throw new Error(`no choice ${label}`);
    return found;
  };
  const kind = (label: string): HTMLElement => {
    const found = [...screen.element.querySelectorAll<HTMLElement>('.main-menu__lobby-kinds label')].find(
      ({ textContent }) => textContent?.includes(label),
    );
    if (found === undefined) throw new Error(`no kind ${label}`);
    return found;
  };
  const started = (): URLSearchParams => {
    q('.main-menu__lobby-start').click();
    return new URLSearchParams(launch.mock.lastCall?.[0]);
  };
  const startedAs = (): string | null => started().get('player');
  return { q, option, kind, started, startedAs };
}

beforeEach(() => {
  setActiveLocale('pol');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
});
afterEach(() => {
  for (const screen of mounted.splice(0)) screen.dispose?.();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('the single-player lobby', () => {
  it('gives an observer back a seat of the map played, not one of a mode left behind', () => {
    const base = map('forteca', MAP_TYPE.MULTI_PLAYER_FREE, [slot(0, true), slot(1, true)]);
    const siege = map(
      'forteca_siege',
      MAP_TYPE.MULTI_PLAYER_FREE,
      [slot(0, true), slot(1, true), slot(5, true)],
      'Oblężenie',
    );
    const { q, option, startedAs } = lobby({ ...base, modes: [siege] });
    const observe = (): void => q('.main-menu__lobby-observer button').click();
    observe();
    option('Oblężenie').click();
    q('[data-focus="sit:5"]').click();
    observe();
    option('Oryginalna').click();
    observe();
    expect(startedAs()).toBe('0');
  });

  it('opens again on the mode and rules it was left with', () => {
    const seats = [slot(0, true), slot(1, true)];
    const base = map('forteca', MAP_TYPE.MULTI_PLAYER_FREE, seats);
    const siege = map('forteca_siege', MAP_TYPE.MULTI_PLAYER_FREE, seats, 'Oblężenie');
    const item = { ...base, modes: [siege] };
    const memory = initialLobbyMemory();
    lobby(item, memory).option('Oblężenie').click();
    const rules = memory.options.get('forteca');
    if (rules === undefined) throw new Error('the rules are not kept');
    rules.settlerNeeds = false;
    const again = lobby(item, memory).started();
    expect([again.get('map'), again.get('needs')]).toEqual(['forteca_siege', 'off']);
  });

  it("names a seat's dropdown by the seat and what is chosen for it", () => {
    const { q } = lobby(map('forteca', MAP_TYPE.MULTI_PLAYER_FREE, [slot(0, true), slot(1, true)]));
    expect(q('[data-focus="vacant:1"]').getAttribute('aria-label')).toBe('Wolny slot: Komputer · Trudny');
  });

  it('tells what the extreme level gives the computer, and starts the game at it', () => {
    const { q, option, started } = lobby(
      map('forteca', MAP_TYPE.MULTI_PLAYER_FREE, [slot(0, true), slot(1, true)]),
    );
    const bonus = levelBonusText('extreme') ?? '';
    for (const figure of Object.values(levelBonusOf('extreme')))
      expect(bonus).toContain(formatNumber(figure, 1));
    option('Komputer · Ekstremalny').click();
    expect(q('[data-focus="vacant:1"]').title).toContain(bonus);
    expect(started().get('difficulty')).toBe('1:extreme');
  });

  it("closes the palette of a map's own seat when the seats fold", () => {
    const { q } = lobby(map('dolina', MAP_TYPE.SINGLE_PLAYER_FREE, [slot(0, true), slot(1, false)]));
    q('.main-menu__lobby-tribes').click();
    q('[data-focus="chip:1"]').click();
    q('.main-menu__lobby-tribes').click();
    const escaped = vi.fn();
    window.addEventListener('keydown', escaped, { once: true });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(escaped).toHaveBeenCalledOnce();
  });

  describe('on a map of the ranked pool', () => {
    const SETTINGS: RankedSettings = {
      closesAt: null,
      vetoes: 0,
      peaceMinutes: 60,
      speeds: [3, 2],
      nations: [VIKING, 2],
      pool: [{ map: 'forteca', pairs: [[0, 1]] }],
    };
    const seats = [slot(0, true), slot(1, true)];
    const base = map('forteca', MAP_TYPE.MULTI_PLAYER_FREE, seats);

    it('starts an ordinary game until training is chosen, and keeps that choice for the next visit', () => {
      const memory = initialLobbyMemory();
      const { kind, started, q } = lobby(base, memory, SETTINGS);
      expect(started().get('duel')).toBeNull();
      kind('Trening rankingowy').click();
      expect(q('.main-menu__lobby-ordinary').hidden).toBe(true);
      const [, computer] = document.querySelectorAll('.main-menu__training-side');
      const button = (label: string) =>
        [...(computer?.querySelectorAll('button') ?? [])].find(({ textContent }) => textContent === label);
      button('Łatwy')?.click();
      const nations = computer?.querySelectorAll<HTMLElement>('.network-nations__nation') ?? [];
      // Any nation is ticked at first, so a click takes one out.
      nations[0]?.click();
      const training = started();
      expect(['duel', 'speed', 'papers', 'peace'].map((name) => training.get(name))).toEqual([
        'on',
        '3',
        'off',
        '60',
      ]);
      const at = training.get('computer');
      expect(training.get('difficulty')).toBe(`${at}:easy`);
      expect(training.get('tribes')).toContain(`${at}:2`);
      expect(lobby(base, memory, SETTINGS).started().get('duel')).toBe('on');
    });

    it('offers training once the pool is told, which may be after the lobby opened', async () => {
      const { q } = lobby(base, initialLobbyMemory(), null, async () => SETTINGS);
      expect(q('.main-menu__lobby-kinds').hidden).toBe(true);
      await vi.waitFor(() => expect(q('.main-menu__lobby-kinds').hidden).toBe(false));
    });

    it('takes an open colour palette down with the ordinary seats', () => {
      const { q, kind } = lobby(base, initialLobbyMemory(), SETTINGS);
      q('[data-focus="chip:0"]').click();
      expect(document.querySelector('.main-menu__lobby-picker')).not.toBeNull();
      kind('Trening rankingowy').click();
      expect(document.querySelector('.main-menu__lobby-picker')).toBeNull();
    });

    it('plays the nation picked, whatever setting the menu writes after it', async () => {
      menuSettings();
      const { kind, started, q } = lobby(base, initialLobbyMemory(), SETTINGS);
      kind('Trening rankingowy').click();
      const own = document.querySelector('.main-menu__training-side');
      own?.querySelectorAll<HTMLElement>('.network-nations__nation')[1]?.click();
      await updateSettings({ missionBookLanguage: 'pol' });
      const training = started();
      expect(training.get('tribes')).toContain(`${training.get('player')}:2`);
      expect(q('.network-nations__nation input:checked').closest('label')?.textContent).toContain('Frank');
    });

    it('offers training on its map alone, not on another mode of it', () => {
      const siege = map('forteca_siege', MAP_TYPE.MULTI_PLAYER_FREE, seats, 'Oblężenie');
      const { q, option, started } = lobby({ ...base, modes: [siege] }, initialLobbyMemory(), SETTINGS);
      expect(q('.main-menu__lobby-kinds').hidden).toBe(false);
      option('Oblężenie').click();
      expect(q('.main-menu__lobby-kinds').hidden).toBe(true);
      expect(started().get('duel')).toBeNull();
    });
  });
});

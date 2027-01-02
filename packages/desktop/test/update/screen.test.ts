import { describe, expect, it } from 'vitest';
import { downloadPageUrl, releaseNotesUrl, UPDATE_COPY } from '../../src/update/copy.js';
import { type UpdateStage, updateScreen } from '../../src/update/screen.js';

const facts = { version: '0.9.1', current: '0.9.0', context: 'startup', lang: 'en', notes: true } as const;
const actions = (stage: UpdateStage, context: 'startup' | 'game' = 'startup'): string[] =>
  updateScreen(stage, { ...facts, context }, UPDATE_COPY.eng).buttons.map((button) => button.action);

describe('updateScreen', () => {
  it('offers the update, the running version and the release notes, and warns about saves', () => {
    const screen = updateScreen({ kind: 'offer' }, facts, UPDATE_COPY.eng);
    expect(screen.heading).toBe('Version 0.9.1 is available');
    expect(screen.paragraphs.join(' ')).toContain(
      'Saved games from version 0.9.0 will not load in version 0.9.1',
    );
    expect(screen.buttons.map((button) => button.label)).toEqual([
      'Update',
      'Play version 0.9.0',
      "What's new",
    ]);
    expect(screen.buttons.filter((button) => button.primary).map((button) => button.action)).toEqual([
      'update',
    ]);
  });

  it('words leaving as "not now" over a game that is already open', () => {
    const screen = updateScreen({ kind: 'offer' }, { ...facts, context: 'game' }, UPDATE_COPY.eng);
    expect(screen.buttons[1]?.label).toBe('Not now');
  });

  it('shows whole megabytes and a fraction while downloading, with one way out', () => {
    const megabyte = 1024 * 1024;
    const stage = { kind: 'downloading', receivedBytes: 205 * megabyte, totalBytes: 820 * megabyte } as const;
    const screen = updateScreen(stage, facts, UPDATE_COPY.eng);
    expect(screen.progress).toEqual({ fraction: 0.25, label: '205 of 820 MB' });
    expect(actions(stage)).toEqual(['play']);
  });

  it('leaves no button while the installer takes over', () => {
    expect(actions({ kind: 'installing' })).toEqual([]);
  });

  it('always leaves a failed update a way to the website and to the running version', () => {
    for (const reason of ['download', 'damaged', 'disk', 'install'] as const) {
      const offered = actions({ kind: 'failed', reason, totalBytes: 1 });
      expect(offered).toContain('downloadPage');
      expect(offered).toContain('play');
      expect(offered.includes('update')).toBe(reason !== 'install');
    }
  });

  it('names the space a full disk lacked', () => {
    const gigabyte = 1024 ** 3;
    const screen = updateScreen(
      { kind: 'failed', reason: 'disk', totalBytes: gigabyte },
      facts,
      UPDATE_COPY.eng,
    );
    expect(screen.paragraphs).toEqual([
      'There is not enough free disk space. The update needs about 2.5 GB.',
    ]);
  });

  it('fills every placeholder in every language', () => {
    const megabyte = 1024 * 1024;
    const stages: UpdateStage[] = [
      { kind: 'offer' },
      { kind: 'manual', platform: 'windows' },
      { kind: 'manual', platform: 'linux' },
      { kind: 'downloading', receivedBytes: megabyte, totalBytes: 2 * megabyte },
      { kind: 'installing' },
      { kind: 'failed', reason: 'disk', totalBytes: megabyte },
    ];
    for (const copy of Object.values(UPDATE_COPY))
      for (const context of ['startup', 'game'] as const)
        for (const stage of stages) {
          const screen = updateScreen(stage, { ...facts, context }, copy);
          const text = [
            screen.heading,
            ...screen.paragraphs,
            screen.progress?.label,
            ...screen.buttons.map((b) => b.label),
          ];
          expect(text.join(' ')).not.toMatch(/[{}]/);
        }
  });
});

describe('site pages', () => {
  it("follow the website's language folders", () => {
    expect(downloadPageUrl('https://opennorthland.org', 'eng')).toBe('https://opennorthland.org/download/');
    expect(downloadPageUrl('https://opennorthland.org/', 'pol')).toBe(
      'https://opennorthland.org/pl/download/',
    );
    expect(releaseNotesUrl('https://opennorthland.org', 'cht', '0.9.1')).toBe(
      'https://opennorthland.org/zh-Hant/releases/0.9.1/',
    );
  });
});

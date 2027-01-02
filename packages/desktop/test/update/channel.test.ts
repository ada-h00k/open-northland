import { expect, it } from 'vitest';
import { updateChannel } from '../../src/update/channel.js';

const SITE = 'https://opennorthland.org';

it('keeps test builds and releases on separate documents, keys and pages', () => {
  const test = updateChannel('1.0.0-test.3');
  const release = updateChannel('1.0.0');
  expect(test.documentPath).not.toBe(release.documentPath);
  expect(test.publicKey).not.toBe(release.publicKey);
  expect(test.downloadPage(SITE, 'pol')).toBe('https://opennorthland.org/dev-build/');
  expect(release.downloadPage(SITE, 'pol')).toBe('https://opennorthland.org/pl/download/');
});

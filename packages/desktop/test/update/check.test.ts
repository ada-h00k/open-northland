import { describe, expect, it } from 'vitest';
import { updateChannel } from '../../src/update/channel.js';
import { checkForUpdate, type Fetch } from '../../src/update/check.js';
import { SETUP_FILE, testSigner, WINDOWS_TARGET } from './signed.js';

const signer = testSigner();
const { documentPath } = updateChannel('0.9.0');
const options = { target: WINDOWS_TARGET, runningVersion: '0.9.0', publicKey: signer.publicKey };
const document = signer.document({ version: '0.9.1', files: [SETUP_FILE] });

describe('checkForUpdate', () => {
  it("asks the site's downloads folder and offers the signed release", async () => {
    const asked: string[] = [];
    const fetch: Fetch = async (url) => {
      asked.push(url);
      return new Response(document);
    };
    expect((await checkForUpdate('https://example.test/', documentPath, options, fetch))?.version).toBe(
      '0.9.1',
    );
    expect(asked).toEqual(['https://example.test/downloads/update.json']);
  });

  it('stops reading an answer far larger than any update document', async () => {
    const endless: Fetch = async () => new Response(`${document}${' '.repeat(1024 * 1024)}`);
    expect(await checkForUpdate('https://example.test', documentPath, options, endless)).toBeNull();
  });

  it('offers nothing when the host is unreachable, answers an error or never answers', async () => {
    const offline: Fetch = async () => {
      throw new TypeError('fetch failed');
    };
    const missing: Fetch = async () => new Response('not found', { status: 404 });
    const silent: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason));
      });
    expect(await checkForUpdate('https://example.test', documentPath, options, offline)).toBeNull();
    expect(await checkForUpdate('https://example.test', documentPath, options, missing)).toBeNull();
    expect(await checkForUpdate('https://example.test', documentPath, options, silent, 20)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { isNewer, readUpdate, UPDATE_DOCUMENT_SCHEMA } from '../../src/update/release.js';
import { SETUP_FILE, testSigner, WINDOWS_TARGET } from './signed.js';

const signer = testSigner();
const options = { target: WINDOWS_TARGET, runningVersion: '0.9.0', publicKey: signer.publicKey };
const release = (over: Record<string, unknown> = {}): unknown => ({
  version: '0.9.1',
  files: [SETUP_FILE],
  ...over,
});

describe('isNewer', () => {
  it('orders releases by their three numbers', () => {
    expect(isNewer('0.10.0', '0.9.9')).toBe(true);
    expect(isNewer('1.0.0', '0.99.99')).toBe(true);
    expect(isNewer('0.9.0', '0.9.0')).toBe(false);
    expect(isNewer('0.8.5', '0.9.0')).toBe(false);
  });

  it('never ranks a version it cannot read', () => {
    expect(isNewer('1.0.0-beta', '0.9.0')).toBe(false);
    expect(isNewer('1.0.0', 'dev')).toBe(false);
  });

  it('orders test builds among themselves and never against a release', () => {
    expect(isNewer('1.0.0-test.10', '1.0.0-test.9')).toBe(true);
    expect(isNewer('1.0.0-test.9', '1.0.0-test.9')).toBe(false);
    expect(isNewer('1.0.1-test.1', '1.0.0-test.9')).toBe(true);
    expect(isNewer('1.0.0-test.1', '0.9.0')).toBe(false);
    expect(isNewer('1.0.0', '1.0.0-test.1')).toBe(false);
  });
});

describe('readUpdate', () => {
  it('offers the file of this build from a signed newer release', () => {
    const { platform: _platform, arch: _arch, kind: _kind, ...file } = SETUP_FILE;
    expect(readUpdate(signer.document(release()), options)).toEqual({ version: '0.9.1', file });
  });

  it('refuses a document signed by another key', () => {
    expect(readUpdate(testSigner().document(release()), options)).toBeNull();
  });

  it('refuses a release changed after it was signed', () => {
    const document = JSON.parse(signer.document(release())) as { release: string };
    document.release = document.release.replace('0.9.1', '0.9.2');
    expect(readUpdate(JSON.stringify(document), options)).toBeNull();
  });

  it('refuses a correctly signed release that is not newer than the running one', () => {
    expect(readUpdate(signer.document(release({ version: '0.9.0' })), options)).toBeNull();
    expect(readUpdate(signer.document(release({ version: '0.8.0' })), options)).toBeNull();
  });

  it('offers nothing when the release has no file for this build', () => {
    const linux = { ...WINDOWS_TARGET, platform: 'linux', kind: 'appimage' } as const;
    expect(readUpdate(signer.document(release()), { ...options, target: linux })).toBeNull();
  });

  it('refuses a file it could not safely download or name', () => {
    const withFile = (over: Record<string, unknown>): string =>
      signer.document(release({ files: [{ ...SETUP_FILE, ...over }] }));
    expect(readUpdate(withFile({ url: 'http://example.test/setup.exe' }), options)).toBeNull();
    expect(readUpdate(withFile({ name: '../setup.exe' }), options)).toBeNull();
    expect(readUpdate(withFile({ sha256: 'A'.repeat(64) }), options)).toBeNull();
    expect(readUpdate(withFile({ size: 0 }), options)).toBeNull();
    expect(
      readUpdate(withFile({ url: 'http://127.0.0.1:9/setup.exe' }), { ...options, allowInsecureUrls: true }),
    ).not.toBeNull();
  });

  it('reads anything else as no update', () => {
    expect(readUpdate('<html>502</html>', options)).toBeNull();
    expect(readUpdate('[]', options)).toBeNull();
    const other = JSON.parse(signer.document(release())) as Record<string, unknown>;
    expect(readUpdate(JSON.stringify({ ...other, schema: UPDATE_DOCUMENT_SCHEMA + 1 }), options)).toBeNull();
  });
});

import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { UPDATE_DOCUMENT_SCHEMA } from '../../src/update/release.js';

export interface TestSigner {
  readonly publicKey: string;
  readonly document: (release: unknown) => string;
}

/** A throwaway key pair and the update document it signs, as the release pipeline writes one. */
export function testSigner(): TestSigner {
  const pair = generateKeyPairSync('ed25519');
  return {
    publicKey: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    document: (release) => signedDocument(release, pair.privateKey),
  };
}

function signedDocument(release: unknown, key: KeyObject): string {
  const text = JSON.stringify(release);
  const signature = sign(null, Buffer.from(text, 'utf8'), key).toString('base64');
  return JSON.stringify({ schema: UPDATE_DOCUMENT_SCHEMA, release: text, signature });
}

export const SETUP_FILE = {
  platform: 'windows',
  arch: 'x64',
  kind: 'installer',
  name: 'OpenNorthland-0.9.1-setup.exe',
  size: 12,
  sha256: 'a'.repeat(64),
  url: 'https://example.test/downloads/0.9.1/OpenNorthland-0.9.1-setup.exe',
} as const;

export const WINDOWS_TARGET = { platform: 'windows', arch: 'x64', kind: 'installer' } as const;

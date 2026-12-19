import { createPublicKey, verify } from 'node:crypto';

declare const __UPDATE_PUBLIC_KEY__: string | undefined;

/**
 * The Ed25519 key the release pipeline signs the update document with, as base64 SPKI DER. It is the
 * shell's only root of trust for an update: the host that serves the document and the installers is
 * not trusted. `scripts/bundle.mjs` swaps it for a test installer through `ON_UPDATE_BAKED_PUBLIC_KEY`.
 */
export const UPDATE_PUBLIC_KEY =
  typeof __UPDATE_PUBLIC_KEY__ === 'string'
    ? __UPDATE_PUBLIC_KEY__
    : 'MCowBQYDK2VwAyEA/Knn6t8/2QQy6VjTShpQHk8TOEil8iT6qTbYxcoZTII=';

export const UPDATE_DOCUMENT_SCHEMA = 1;

export type UpdatePlatform = 'windows' | 'linux';
export type UpdateFileKind = 'installer' | 'appimage';

/** The one release file a build replaces itself with. */
export interface UpdateFile {
  readonly name: string;
  readonly size: number;
  /** Lowercase hex. */
  readonly sha256: string;
  readonly url: string;
}

export interface ReleaseUpdate {
  readonly version: string;
  readonly file: UpdateFile;
}

export interface UpdateTarget {
  readonly platform: UpdatePlatform;
  readonly arch: string;
  readonly kind: UpdateFileKind;
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
/** A file name the shell writes to disk as given: no folder, no leading dot. */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const HTTPS = 'https:';

/** Three numeric parts; a prerelease or a `dev` build names no place in the order. */
export function parseVersion(version: string): readonly [number, number, number] | null {
  const parts = VERSION.exec(version);
  if (parts === null) return null;
  return [Number(parts[1]), Number(parts[2]), Number(parts[3])];
}

/** False for either version the order does not know, so an unreadable one never replaces a build. */
export function isNewer(candidate: string, running: string): boolean {
  const next = parseVersion(candidate);
  const current = parseVersion(running);
  if (next === null || current === null) return false;
  for (const [index, part] of next.entries()) {
    const other = current[index] ?? 0;
    if (part !== other) return part > other;
  }
  return false;
}

function record(value: unknown): Readonly<Record<string, unknown>> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

function updateFile(raw: unknown, target: UpdateTarget, allowInsecure: boolean): UpdateFile | null {
  const file = record(raw);
  if (file === null) return null;
  if (file.platform !== target.platform || file.arch !== target.arch || file.kind !== target.kind)
    return null;
  const { name, size, sha256, url } = file;
  if (typeof name !== 'string' || !FILE_NAME.test(name)) return null;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0) return null;
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) return null;
  if (typeof url !== 'string') return null;
  try {
    if (new URL(url).protocol !== HTTPS && !allowInsecure) return null;
  } catch {
    return null;
  }
  return { name, size, sha256, url };
}

export interface ReadUpdateOptions {
  readonly target: UpdateTarget;
  readonly runningVersion: string;
  readonly publicKey?: string;
  /** A test feed on loopback serves plain HTTP; the signature still decides what is trusted. */
  readonly allowInsecureUrls?: boolean;
}

/**
 * The newer release the served update document names for this build, or null: for a document whose
 * signature does not verify, one of another schema, a release that is not newer than the running one
 * (so a replayed older document never downgrades a build) and one without a file for this target.
 *
 * The document is `{ schema, release, signature }`, where `release` is the JSON text the signature
 * covers byte for byte, so the check never depends on how a parser would write it back.
 */
export function readUpdate(text: string, options: ReadUpdateOptions): ReleaseUpdate | null {
  let document: Readonly<Record<string, unknown>> | null;
  try {
    document = record(JSON.parse(text));
  } catch {
    return null;
  }
  if (document === null || document.schema !== UPDATE_DOCUMENT_SCHEMA) return null;
  const { release: signed, signature } = document;
  if (typeof signed !== 'string' || typeof signature !== 'string') return null;
  if (!signatureHolds(signed, signature, options.publicKey ?? UPDATE_PUBLIC_KEY)) return null;

  let release: Readonly<Record<string, unknown>> | null;
  try {
    release = record(JSON.parse(signed));
  } catch {
    return null;
  }
  if (release === null) return null;
  const { version, files } = release;
  if (typeof version !== 'string' || !isNewer(version, options.runningVersion)) return null;
  if (!Array.isArray(files)) return null;
  for (const raw of files) {
    const file = updateFile(raw, options.target, options.allowInsecureUrls === true);
    if (file !== null) return { version, file };
  }
  return null;
}

function signatureHolds(signed: string, signature: string, publicKey: string): boolean {
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(signed, 'utf8'), key, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

import { isAbsolute, relative } from 'node:path';
import type { UpdateTarget } from './release.js';

/** Set by the portable exe's launcher, which unpacks to a temporary folder on every start. */
const PORTABLE_ENV = 'PORTABLE_EXECUTABLE_FILE';
/** Set by the AppImage runtime to the image file the process was started from. */
const APPIMAGE_ENV = 'APPIMAGE';
/** Set by the AppImage runtime to the folder the image is mounted at. */
const APPDIR_ENV = 'APPDIR';

/** Dresses an unpackaged shell as an installed build, so its update window can be driven in a test. */
export const UPDATE_BUILD_ENV = 'ON_UPDATE_BUILD';
/** The key such a dressed shell trusts in place of the release key; a packaged build never reads it. */
export const UPDATE_PUBLIC_KEY_ENV = 'ON_UPDATE_PUBLIC_KEY';

/** Node's `process.arch` as the release files spell it. */
const RELEASE_ARCH: Readonly<Record<string, string>> = { x64: 'x64', arm64: 'arm64' };

export type UpdatableBuild =
  | { readonly kind: 'installer'; readonly target: UpdateTarget; readonly installDir: string }
  | { readonly kind: 'appimage'; readonly target: UpdateTarget; readonly imageFile: string };

export interface BuildFacts {
  readonly packaged: boolean;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  /** The folder of the running executable. */
  readonly execDir: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

/**
 * The build as an update replaces it, or null for one that cannot replace itself: the Windows portable
 * exe, macOS (an unsigned app cannot be swapped under Gatekeeper), a Linux build that is not an
 * AppImage, and a developer's unpackaged shell.
 */
export function updatableBuild(facts: BuildFacts): UpdatableBuild | null {
  const arch = RELEASE_ARCH[facts.arch];
  if (arch === undefined) return null;
  const dressed = facts.packaged ? undefined : facts.env[UPDATE_BUILD_ENV];
  if (dressed === 'installer') return installed(arch, facts.execDir);
  if (!facts.packaged) return null;
  if (facts.platform === 'win32') {
    if (facts.env[PORTABLE_ENV] !== undefined) return null;
    return installed(arch, facts.execDir);
  }
  if (facts.platform === 'linux') {
    const imageFile = facts.env[APPIMAGE_ENV];
    if (imageFile === undefined || !isAbsolute(imageFile)) return null;
    // Both variables are inherited by anything an AppImage starts: only a process that runs from the
    // mounted image may replace the image file.
    const mount = facts.env[APPDIR_ENV];
    if (mount === undefined || !isAbsolute(mount) || !isInside(facts.execDir, mount)) return null;
    return { kind: 'appimage', target: { platform: 'linux', arch, kind: 'appimage' }, imageFile };
  }
  return null;
}

function installed(arch: string, installDir: string): UpdatableBuild {
  return { kind: 'installer', target: { platform: 'windows', arch, kind: 'installer' }, installDir };
}

function isInside(path: string, folder: string): boolean {
  const way = relative(folder, path);
  return way === '' || (!way.startsWith('..') && !isAbsolute(way));
}

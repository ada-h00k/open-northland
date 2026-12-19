import { spawn } from 'node:child_process';
import { access, chmod, constants, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { UpdatableBuild } from './build.js';
import { readyName } from './download.js';

/**
 * The installer's own switch for replacing a running install: keep the install folder and shortcuts of
 * the copy it finds and skip every page but the progress one. `resources/installer.nsh` makes that run
 * start the game again and close without a click. It is not run silently: unpacking takes a minute or
 * more, and a silent run would leave the player with no window at all for that long.
 */
export const INSTALLER_UPDATE_ARGS: readonly string[] = ['--updated'];

const EXECUTABLE_MODE = 0o755;
const PROBE_FILE = '.open-northland-update-probe';

/** The folder a download for this build lands in: beside the AppImage, so the swap is one rename. */
export function downloadDir(build: UpdatableBuild, updatesDir: string): string {
  return build.kind === 'appimage' ? dirname(build.imageFile) : updatesDir;
}

/** The name the verified file waits under: an installer runs under its release name, an AppImage is
 *  renamed over the running one and stays hidden until then. */
export function downloadName(build: UpdatableBuild, releaseName: string): string {
  return build.kind === 'appimage' ? readyName(releaseName) : releaseName;
}

/**
 * Whether this copy can replace its own files without asking for administrator rights. An install for
 * all users, or one under a protected folder, cannot: its update would stop at a system prompt, or fail
 * outright on an account that may not answer it.
 */
export async function canReplaceItself(build: UpdatableBuild): Promise<boolean> {
  if (build.kind === 'appimage') {
    try {
      await access(build.imageFile, constants.W_OK);
      await access(dirname(build.imageFile), constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
  // Windows reports access rights through the attempt, not through `access`.
  const probe = join(build.installDir, PROBE_FILE);
  try {
    await writeFile(probe, '');
    await rm(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

export type Relaunch = { readonly kind: 'installer' } | { readonly kind: 'image'; readonly execPath: string };

/**
 * Hands the verified download over: the Windows installer starts detached and waits for this process to
 * leave, the AppImage is renamed over the running one. Resolves with how the caller ends this process;
 * rejects when nothing was replaced, so the caller can still start the current version.
 */
export async function applyUpdate(build: UpdatableBuild, downloaded: string): Promise<Relaunch> {
  if (build.kind === 'appimage') {
    await chmod(downloaded, EXECUTABLE_MODE);
    await rename(downloaded, build.imageFile);
    return { kind: 'image', execPath: build.imageFile };
  }
  await new Promise<void>((resolve, reject) => {
    const installer = spawn(downloaded, [...INSTALLER_UPDATE_ARGS], { detached: true, stdio: 'ignore' });
    installer.once('error', reject);
    installer.once('spawn', () => {
      installer.unref();
      resolve();
    });
  });
  return { kind: 'installer' };
}

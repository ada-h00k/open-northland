import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { arch, platform } from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
/** npm's record of what it installed, with every package's version and archive hash. */
const INSTALLED_PACKAGES = `${REPO_ROOT}node_modules/.package-lock.json`;
/** Native packages, which cannot be bundled; the installed versions stand for them. */
const NATIVE_PACKAGES = ['sharp'];

export interface TaskCode {
  readonly digest: string;
  /** The files the digest was read from. */
  readonly files: readonly string[];
}

/**
 * Everything that runs for `module` (an `import.meta.url`): the module with all it reaches, comments and
 * whitespace aside, the installed packages, and the Node build. The digest holds no local path, so two
 * checkouts of the same code agree.
 */
export async function taskCode(module: string): Promise<TaskCode> {
  const [bundle, installed] = await Promise.all([
    build({
      entryPoints: [fileURLToPath(module)],
      absWorkingDir: REPO_ROOT,
      bundle: true,
      write: false,
      metafile: true,
      format: 'esm',
      platform: 'node',
      external: NATIVE_PACKAGES,
      minifyWhitespace: true,
      legalComments: 'none',
      logLevel: 'silent',
    }),
    installedPackages(),
  ]);
  const digest = createHash('sha256').update(JSON.stringify([process.version, platform, arch, installed]));
  for (const file of bundle.outputFiles) digest.update(file.contents);
  const sources = Object.keys(bundle.metafile.inputs).map((file) => join(REPO_ROOT, file));
  return { digest: digest.digest('hex'), files: [...sources, INSTALLED_PACKAGES] };
}

/** Whether none of `files` was written or replaced since `sinceMs`. The change time shows both, while a
 *  package's files are installed with old modification times. */
export async function unchangedSince(files: readonly string[], sinceMs: number): Promise<boolean> {
  const changedMs = await Promise.all(
    files.map((file) =>
      stat(file).then(
        ({ ctimeMs }) => ctimeMs,
        () => Number.POSITIVE_INFINITY,
      ),
    ),
  );
  return changedMs.every((ms) => ms <= sinceMs);
}

async function installedPackages(): Promise<unknown> {
  const { packages } = JSON.parse(await readFile(INSTALLED_PACKAGES, 'utf8')) as {
    readonly packages: Readonly<Record<string, { readonly version?: string; readonly integrity?: string }>>;
  };
  return Object.entries(packages)
    .map(([path, { version, integrity }]) => [path, version, integrity])
    .sort(([a = ''], [b = '']) => (a < b ? -1 : 1));
}

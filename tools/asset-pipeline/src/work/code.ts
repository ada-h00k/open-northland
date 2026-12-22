import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { arch, platform } from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
/** npm's record of what it installed, with every package's version and archive hash. */
const INSTALLED_PACKAGES = `${REPO_ROOT}node_modules/.package-lock.json`;
/** Native packages, which cannot be bundled; the installed versions stand for them. */
const NATIVE_PACKAGES = ['sharp'];

/**
 * A digest of everything that runs for `module` (an `import.meta.url`): the module with all it reaches,
 * comments and whitespace aside, the installed packages, and the Node build. It holds no local path, so
 * two checkouts of the same code agree.
 */
export async function codeDigest(module: string): Promise<string> {
  const [bundle, installed] = await Promise.all([
    build({
      entryPoints: [fileURLToPath(module)],
      absWorkingDir: REPO_ROOT,
      bundle: true,
      write: false,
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
  return digest.digest('hex');
}

async function installedPackages(): Promise<unknown> {
  const { packages } = JSON.parse(await readFile(INSTALLED_PACKAGES, 'utf8')) as {
    readonly packages: Readonly<Record<string, { readonly version?: string; readonly integrity?: string }>>;
  };
  return Object.entries(packages)
    .map(([path, { version, integrity }]) => [path, version, integrity])
    .sort(([a = ''], [b = '']) => (a < b ? -1 : 1));
}

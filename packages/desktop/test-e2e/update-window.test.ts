import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright';
import { test } from 'vitest';
import { LOOPBACK_ADDRESS } from '../src/editor-agent/http.js';
import { isAppUrl } from '../src/protocol/routing.js';
import { UPDATE_BUILD_ENV, UPDATE_PUBLIC_KEY_ENV } from '../src/update/build.js';
import { testSigner } from '../test/update/signed.js';
import { launchShell, openProfile } from './launch.js';

const NEW_VERSION = '99.0.0';
const FILE_NAME = `OpenNorthland-${NEW_VERSION}-setup.exe`;
/** Not a program, so the shell's attempt to start it fails the way a blocked installer does. */
const FILE_BYTES = Buffer.from('a release file that no system can run');
const WINDOW_POSITION = /^(-?\d+),(-?\d+)$/.exec(process.env.ON_BENCH_WINDOW_POSITION ?? '');

interface Feed {
  readonly site: string;
  readonly publicKey: string;
  /** Requests for the release file so far; the first is answered with other bytes of the same size. */
  readonly fileRequests: () => number;
  readonly close: () => Promise<void>;
}

async function serveFeed(): Promise<Feed> {
  const signer = testSigner();
  let fileRequests = 0;
  let site = '';
  const server: Server = createServer((request, response) => {
    if (request.url === '/downloads/update.json') {
      const file = {
        platform: 'windows',
        arch: process.arch,
        kind: 'installer',
        name: FILE_NAME,
        size: FILE_BYTES.byteLength,
        sha256: createHash('sha256').update(FILE_BYTES).digest('hex'),
        url: `${site}/downloads/${NEW_VERSION}/${FILE_NAME}`,
      };
      response.end(signer.document({ version: NEW_VERSION, files: [file] }));
    } else if (request.url === `/downloads/${NEW_VERSION}/${FILE_NAME}`) {
      fileRequests++;
      response.end(fileRequests === 1 ? Buffer.alloc(FILE_BYTES.byteLength, 'x') : FILE_BYTES);
    } else {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, LOOPBACK_ADDRESS, resolve));
  site = `http://${LOOPBACK_ADDRESS}:${(server.address() as AddressInfo).port}`;
  return {
    site,
    publicKey: signer.publicKey,
    fileRequests: () => fileRequests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** Keeps the shell's windows off the display somebody works on, and its links out of their browser. */
async function tame(desktop: ElectronApplication): Promise<void> {
  await desktop.evaluate(
    ({ BrowserWindow, shell }, position) => {
      const opened: string[] = [];
      Object.assign(globalThis, { openedPages: opened });
      Object.assign(shell, {
        openExternal: async (url: string) => {
          opened.push(url);
        },
      });
      if (position !== null)
        for (const win of BrowserWindow.getAllWindows()) win.setPosition(position[0], position[1]);
    },
    WINDOW_POSITION === null ? null : ([Number(WINDOW_POSITION[1]), Number(WINDOW_POSITION[2])] as const),
  );
}

const openedPages = (desktop: ElectronApplication): Promise<string[]> =>
  desktop.evaluate(() => (globalThis as unknown as { openedPages: string[] }).openedPages);

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('offers a newer release before the game, survives a bad download and a blocked installer, plays, and offers it again from the game', {
  timeout: 120_000,
}, async () => {
  const profile = await openProfile('northland-desktop-update-');
  const feed = await serveFeed();
  let desktop: ElectronApplication | undefined;
  try {
    desktop = await launchShell(
      profile,
      { [UPDATE_BUILD_ENV]: 'installer', [UPDATE_PUBLIC_KEY_ENV]: feed.publicKey },
      { site: feed.site, lang: 'en-US' },
    );
    const update = await desktop.firstWindow();
    update.setDefaultTimeout(30_000);
    await tame(desktop);
    assert.ok(update.url().endsWith('/update.html'), `the first window is ${update.url()}`);
    assert.equal(desktop.windows().length, 1, 'the game stays closed until the player decides');

    await update.getByRole('heading', { name: `Version ${NEW_VERSION} is available` }).waitFor();
    await update.getByText(`will not load in version ${NEW_VERSION}`).waitFor();
    await button(update, "What's new").click();
    await update.waitForTimeout(200);
    assert.deepEqual(await openedPages(desktop), [`${feed.site}/releases/${NEW_VERSION}/`]);

    // The host serves other bytes first: nothing of them may stay under the release file's name.
    await button(update, 'Update').click();
    await update.getByText('is not the one we published').waitFor();
    assert.deepEqual(await readdir(join(profile, 'updates')), []);

    // The second try is the signed file, which this system cannot start.
    await button(update, 'Try again').click();
    await update.getByRole('heading', { name: 'The update was not installed' }).waitFor();
    await update.getByText('The installer could not start').waitFor();
    assert.equal(feed.fileRequests(), 2);
    assert.deepEqual(await readFile(join(profile, 'updates', FILE_NAME)), FILE_BYTES);
    assert.equal(await button(update, 'Try again').count(), 0);

    const opening = desktop.waitForEvent('window');
    const closed = update.isClosed() ? Promise.resolve() : update.waitForEvent('close').then(() => {});
    await update.getByRole('button', { name: /^Play version / }).click();
    const game = await opening;
    await game.waitForURL((url) => isAppUrl(url.toString()));
    await closed;
    assert.equal(desktop.windows().length, 1, 'only the game window is left');

    // The game's own "update" step opens the same window over the menu.
    const reopening = desktop.waitForEvent('window');
    assert.equal(await game.evaluate(() => window.desktop?.update?.open()), true);
    const over = await reopening;
    await over.getByRole('heading', { name: `Version ${NEW_VERSION} is available` }).waitFor();
    const dismissed = over.waitForEvent('close');
    await button(over, 'Not now').click();
    await dismissed;
    assert.equal(desktop.windows().length, 1, 'the game stays open');
  } finally {
    await desktop?.close();
    await feed.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('opens the game at once when the website does not answer', { timeout: 60_000 }, async () => {
  const profile = await openProfile('northland-desktop-update-');
  let desktop: ElectronApplication | undefined;
  try {
    // The launcher's default website is a port nothing listens on.
    desktop = await launchShell(profile, { [UPDATE_BUILD_ENV]: 'installer' });
    const first = await desktop.firstWindow();
    await first.waitForURL((url) => isAppUrl(url.toString()));
  } finally {
    await desktop?.close();
    await rm(profile, { recursive: true, force: true });
  }
});

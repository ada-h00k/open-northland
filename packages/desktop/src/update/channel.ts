import { isTestVersion } from '@open-northland/platform/build-version';
import type { LocaleCode } from '../window/leave-prompt.js';
import { downloadPageUrl, releaseNotesUrl, siteUrl } from './copy.js';
import { UPDATE_PUBLIC_KEY } from './release.js';

/** Where a build looks for its updates, and whose signature it trusts there. */
export interface UpdateChannel {
  readonly publicKey: string;
  /** The update document's path on the website. */
  readonly documentPath: string;
  readonly downloadPage: (site: string, locale: LocaleCode) => string;
  /** Null for builds the website has no notes for. */
  readonly notesPage: ((site: string, locale: LocaleCode, version: string) => string) | null;
}

const RELEASES: UpdateChannel = {
  publicKey: UPDATE_PUBLIC_KEY,
  documentPath: 'downloads/update.json',
  downloadPage: downloadPageUrl,
  notesPage: releaseNotesUrl,
};

/** A key of its own: what signs a test build can offer nothing to the players of the released game. */
const TEST_BUILDS: UpdateChannel = {
  publicKey: 'MCowBQYDK2VwAyEAfCIqY1LqnHxJRrbDo3tXON21XCy0wc8K0sHWWxq/YSc=',
  documentPath: 'downloads/dev-build/update.json',
  downloadPage: (site) => siteUrl(site, 'dev-build/'),
  notesPage: null,
};

export function updateChannel(runningVersion: string): UpdateChannel {
  return isTestVersion(runningVersion) ? TEST_BUILDS : RELEASES;
}

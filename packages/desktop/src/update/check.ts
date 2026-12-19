import { type ReadUpdateOptions, type ReleaseUpdate, readUpdate } from './release.js';

/** The website whose downloads folder holds the update document, unless `ON_SITE_URL` names another. */
export const DEFAULT_SITE_URL = 'https://opennorthland.org';

/**
 * How long a start waits for the update document. The game window opens only after the answer, so a
 * dead or slow connection costs a start at most this long.
 */
export const CHECK_TIMEOUT_MS = 3000;

/** A signed document is a few kilobytes; a larger answer is not one. */
const MAX_DOCUMENT_BYTES = 256 * 1024;

export function updateDocumentUrl(site: string): string {
  return `${site.replace(/\/+$/, '')}/downloads/update.json`;
}

export type Fetch = (url: string, init: { readonly signal: AbortSignal }) => Promise<Response>;

/** The newer release on offer, or null on any failure: an update check never stops a start. */
export async function checkForUpdate(
  site: string,
  options: ReadUpdateOptions,
  fetchDocument: Fetch,
  timeoutMs: number = CHECK_TIMEOUT_MS,
): Promise<ReleaseUpdate | null> {
  try {
    const response = await fetchDocument(updateDocumentUrl(site), { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return null;
    const text = await boundedText(response);
    return text === null ? null : readUpdate(text, options);
  } catch {
    return null;
  }
}

/** The body as text, or null once it passes the cap: the host is not trusted with the shell's memory. */
async function boundedText(response: Response): Promise<string | null> {
  if (response.body === null) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_DOCUMENT_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

import { pageApi } from '@open-northland/client-shell/api/page';
import { RankedApi } from '@open-northland/client-shell/api/ranked';
import type { RankedSettings } from '@open-northland/data';

/** What the accounts server says ranked games are played under. */
export interface RankedTerms {
  /** Null while it has none set up. */
  readonly settings: RankedSettings | null;
}

/** The settings as this menu knows them, for a screen that may open before their answer. */
export interface RankedSource {
  /** Null while nobody told. */
  readonly settings: RankedSettings | null;
  readonly ask: () => Promise<RankedSettings | null>;
}

/** Null when the server does not answer. */
export async function rankedTerms(): Promise<RankedTerms | null> {
  const answer = await new RankedApi(pageApi().client).config();
  return answer.ok ? { settings: answer.value.settings } : null;
}

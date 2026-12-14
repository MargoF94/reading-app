// Fics come from AO3 or Wattpad: which site a fic is on, its number there, and the
// site's name wherever the app speaks of it.
import type { FicSite, Item } from './types';
import { ao3WorkId } from './util';

export const SITE_NAME: Record<FicSite, string> = { ao3: 'AO3', wattpad: 'Wattpad' };

/** The site's full name, as on a fic's cover. */
export const SITE_FULL_NAME: Record<FicSite, string> = { ao3: 'Archive of Our Own', wattpad: 'Wattpad' };

/** The fic's site (AO3 for fics saved before Wattpad was known). */
export const siteOf = (item: Pick<Item, 'fic'>): FicSite => item.fic?.site ?? 'ao3';

/** "https://www.wattpad.com/story/376161798-a-heart…" → "376161798". */
export function wattpadStoryId(url?: string): string | undefined {
  return url?.match(/wattpad\.com\/(?:[a-z-]+\/)?story\/(\d+)/i)?.[1];
}

export const wattpadStoryUrl = (id: string): string => `https://www.wattpad.com/story/${id}`;

/** The site a fic's link is on, if it's one the app knows. */
export function ficSite(url?: string): FicSite | undefined {
  if (ao3WorkId(url)) return 'ao3';
  if (wattpadStoryId(url)) return 'wattpad';
  return undefined;
}

/** The fic's number on its site, from its link. */
export const ficWorkId = (url?: string): string | undefined => ao3WorkId(url) ?? wattpadStoryId(url);

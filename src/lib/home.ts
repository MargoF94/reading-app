// Home: which sections it shows, and in what order. Saved in the synced settings
// (homeSections); sections added to the app later appear where they'd be by default.

export const HOME_SECTIONS = [
  { id: 'pinned', label: 'Pinned', about: 'What you’ve pinned to the top' },
  { id: 'today', label: 'Today’s reading', about: 'Time read today, your daily goal and streak' },
  { id: 'releases', label: 'Release days', about: 'Books and volumes coming out soon' },
  { id: 'upnext', label: 'Up next', about: 'Reading you’ve planned in the calendar' },
  { id: 'numbers', label: 'This year in numbers', about: 'Books, manga and fics read this year' },
  { id: 'goals', label: 'Goals', about: 'This year’s reading goals' },
  { id: 'reading', label: 'Currently reading', about: 'With progress and a button to carry on' },
  { id: 'nextseries', label: 'Next in your series', about: 'The book after the last one you finished in a series' },
  { id: 'review', label: 'Words to review', about: 'When words you’ve reviewed before are due again' },
  { id: 'chapters', label: 'New chapters', about: 'Fics with chapters you haven’t read yet' },
  { id: 'waiting', label: 'Waiting for updates', about: 'Unfinished fics you’ve put on hold' },
  { id: 'onhold', label: 'On hold', about: 'Everything you’ve put on hold' },
  { id: 'recent', label: 'Recently finished', about: 'The last six you finished' },
] as const;

export type HomeSectionId = (typeof HOME_SECTIONS)[number]['id'];

export interface HomeSection {
  id: HomeSectionId;
  hidden?: boolean;
}

const IDS: readonly string[] = HOME_SECTIONS.map((s) => s.id);
const isSection = (id: string): id is HomeSectionId => IDS.includes(id);

export const DEFAULT_HOME: HomeSection[] = HOME_SECTIONS.map((s) => ({ id: s.id }));

/** The layout to show: the saved one (sections it doesn't know dropped), with any it lacks added where they'd be by default. */
export function homeLayout(saved: readonly { id: string; hidden?: boolean }[] | undefined): HomeSection[] {
  const out: HomeSection[] = [];
  for (const s of saved ?? []) {
    if (isSection(s.id) && !out.some((x) => x.id === s.id)) out.push(s.hidden ? { id: s.id, hidden: true } : { id: s.id });
  }
  IDS.forEach((id, i) => {
    if (out.some((x) => x.id === id) || !isSection(id)) return;
    // After the nearest section that comes before it by default, or first.
    const before = IDS.slice(0, i).reverse().find((b) => out.some((x) => x.id === b));
    out.splice(before ? out.findIndex((x) => x.id === before) + 1 : 0, 0, { id });
  });
  return out;
}

/** The layout with one section moved up (-1) or down (+1). */
export function moveSection(layout: HomeSection[], id: HomeSectionId, by: -1 | 1): HomeSection[] {
  const i = layout.findIndex((s) => s.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= layout.length) return layout;
  const next = [...layout];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** The layout with one section shown or hidden. */
export function showSection(layout: HomeSection[], id: HomeSectionId, show: boolean): HomeSection[] {
  return layout.map((s) => (s.id !== id ? s : show ? { id: s.id } : { id: s.id, hidden: true }));
}

export function isDefaultHome(layout: HomeSection[]): boolean {
  return layout.length === DEFAULT_HOME.length && layout.every((s, i) => s.id === DEFAULT_HOME[i].id && !s.hidden);
}

// Places in the books: countries, kingdoms, cities, castles, schools… A place can be in another
// ("Dragon's Keep" in "the Kingdom of Westmark"). Characters are tied to places in their own
// words ("lives in", "was born at the Red Keep 16 years ago"), and books list the places they're
// set in.
import type { Character, Item, Place, PlaceLink } from './types';
import { collator, normalize } from './util';

/** Kinds of place offered in the form (any other words do too). */
export const PLACE_KINDS = [
  'world',
  'continent',
  'country',
  'kingdom',
  'empire',
  'region',
  'city',
  'town',
  'village',
  'island',
  'castle',
  'keep',
  'palace',
  'house',
  'school',
  'temple',
  'forest',
  'mountain',
  'river',
  'sea',
  'planet',
];

/** Ways a character is tied to a place, offered in the form (or in your own words). */
export const PLACE_TIES: { label: string; hows: string[] }[] = [
  { label: 'Home', hows: ['lives in', 'lived in', 'is from', 'grew up in'] },
  { label: 'Life', hows: ['was born in', 'was born at', 'died in', 'died at'] },
  { label: 'Study and work', hows: ['studied at', 'works at', 'worked at'] },
  { label: 'Power', hows: ['rules', 'ruled'] },
  { label: 'Travel', hows: ['visited', 'travelled to'] },
];
export const PLACE_HOWS = PLACE_TIES.flatMap((g) => g.hows);

// Where a tie sits in a life, for its order: beginnings, the past, now, the end.
const STAGE: Record<string, number> = {
  'was born in': 0,
  'was born at': 0,
  'is from': 0,
  'grew up in': 0.5,
  'lives in': 2,
  'works at': 2,
  rules: 2,
  'died in': 3,
  'died at': 3,
};
const stageOf = (how: string) => STAGE[how.trim().toLowerCase()] ?? 1;

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
};
const UNIT_YEARS: Record<string, number> = { year: 1, month: 1 / 12, week: 1 / 52, day: 1 / 365, decade: 10, century: 100, centurie: 100 };

/** "16 years ago" → 16, "6 months ago" → 0.5, "a year ago" → 1; undefined for other kinds of time. */
export function yearsAgo(when: string | undefined): number | undefined {
  const w = when?.trim().toLowerCase() ?? '';
  if (w === 'last year') return 1;
  const m = w.match(/^(?:about |around |some )?(\d+(?:[.,]\d+)?|[a-z]+)\s+(year|month|week|day|decade|century|centurie)s?\s+ago$/);
  if (!m) return undefined;
  const n = /\d/.test(m[1]) ? parseFloat(m[1].replace(',', '.')) : NUMBER_WORDS[m[1]];
  return n === undefined ? undefined : n * UNIT_YEARS[m[2]];
}

// Where an undated tie goes on the timeline (years from now): beginnings first, other past
// ties just before now, what's now, then the end.
const UNDATED: Record<number, number> = { 0: -Infinity, 0.5: -1e9, 1: -0.001, 2: 0, 3: 1 };

/** A character's places in the order of a life: beginnings first, then by how long ago, what's now last. */
export function lifeOrder(links: PlaceLink[]): PlaceLink[] {
  return links
    .map((link, i) => {
      const ago = yearsAgo(link.when);
      return { link, i, at: ago !== undefined ? -ago : UNDATED[stageOf(link.how)] };
    })
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i))
    .map((x) => x.link);
}

/** The words after the place: " for 2 years, 5 years ago", " 16 years ago". */
export function tieAfter(link: Pick<PlaceLink, 'when' | 'howLong'>): string {
  const howLong = link.howLong?.trim().replace(/^for\s+/i, '');
  const when = link.when?.trim();
  return `${howLong ? ` for ${howLong}` : ''}${when ? `${howLong ? ',' : ''} ${when}` : ''}`;
}

/** "lives in Dragon's Keep", "studied at Green Keep for 2 years, 5 years ago". */
export const tieSentence = (link: PlaceLink, placeName: string): string => `${link.how.trim()} ${placeName}${tieAfter(link)}`;

/** The places a place is in, the nearest first. */
export function placesAround(place: Place, byId: Map<string, Place>): Place[] {
  const out: Place[] = [];
  const seen = new Set([place.id]);
  let p = place.partOf ? byId.get(place.partOf) : undefined;
  while (p && !seen.has(p.id)) {
    out.push(p);
    seen.add(p.id);
    p = p.partOf ? byId.get(p.partOf) : undefined;
  }
  return out;
}

/** "castle · in Dragon's Keep, Westmark": what a place is and where. */
export function placeLine(place: Place, byId: Map<string, Place>): string {
  const around = placesAround(place, byId).slice(0, 2);
  return [place.kind?.trim(), around.length ? `in ${around.map((p) => p.name).join(', ')}` : ''].filter(Boolean).join(' · ');
}

/** The place and all the places in it (and in those…). */
export function placesWithin(id: string, places: Place[]): Set<string> {
  const within = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of places) {
      if (p.partOf && within.has(p.partOf) && !within.has(p.id)) {
        within.add(p.id);
        grew = true;
      }
    }
  }
  return within;
}

export interface PlaceRow {
  place: Place;
  depth: number;
}

/** Every place, each followed by the places in it (indented by depth), by name. */
export function placeTree(places: Place[]): PlaceRow[] {
  const live = places.filter((p) => !p.deleted);
  const ids = new Set(live.map((p) => p.id));
  const byName = (a: Place, b: Place) => collator.compare(a.name, b.name);
  const children = new Map<string, Place[]>();
  for (const p of live) {
    if (p.partOf && ids.has(p.partOf) && p.partOf !== p.id) {
      if (!children.has(p.partOf)) children.set(p.partOf, []);
      children.get(p.partOf)!.push(p);
    }
  }
  const out: PlaceRow[] = [];
  const done = new Set<string>();
  const visit = (p: Place, depth: number) => {
    if (done.has(p.id)) return;
    done.add(p.id);
    out.push({ place: p, depth });
    for (const c of (children.get(p.id) ?? []).sort(byName)) visit(c, depth + 1);
  };
  for (const p of live.filter((p) => !p.partOf || !ids.has(p.partOf) || p.partOf === p.id).sort(byName)) visit(p, 0);
  // Places in a loop (A in B, B in A) are shown at the top level rather than lost.
  for (const p of live.sort(byName)) visit(p, 0);
  return out;
}

export interface PlaceTie {
  character: Character;
  link: PlaceLink;
  place: Place;
}

/** Characters' ties to any of `placeIds`, by character, each life in order. */
export function tiesAt(placeIds: Set<string>, characters: Character[], byId: Map<string, Place>): PlaceTie[] {
  const out: PlaceTie[] = [];
  for (const character of [...characters].filter((c) => !c.deleted).sort((a, b) => collator.compare(a.name, b.name))) {
    for (const link of lifeOrder(character.places ?? [])) {
      const place = byId.get(link.to);
      if (place && !place.deleted && placeIds.has(place.id)) out.push({ character, link, place });
    }
  }
  return out;
}

/** The place called `name` (or one of its other names), if there is one. */
export function placeNamed(places: Place[], name: string): Place | undefined {
  const key = normalize(name.trim());
  return places.find((p) => !p.deleted && [p.name, ...p.altNames].some((n) => normalize(n.trim()) === key));
}

/** What changes when a place is deleted: places in it move up to its own place; characters and books let it go. */
export function withoutPlace(
  place: Place,
  data: { places: Place[]; characters: Character[]; items: Item[] },
): { places: Place[]; characters: Character[]; items: Item[] } {
  return {
    places: data.places.filter((p) => p.partOf === place.id && p.id !== place.id).map((p) => ({ ...p, partOf: place.partOf })),
    characters: data.characters
      .filter((c) => c.places?.some((l) => l.to === place.id))
      .map((c) => ({ ...c, places: c.places!.filter((l) => l.to !== place.id) })),
    items: data.items.filter((i) => i.placeIds?.includes(place.id)).map((i) => ({ ...i, placeIds: i.placeIds!.filter((id) => id !== place.id) })),
  };
}

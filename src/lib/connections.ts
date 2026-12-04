// Character connections: how characters are related (siblings, rivals, partners…).
// A connection is kept on one of the two characters and shown on both pages; on the
// other one's page it reads the other way round (a parent's child is that child's parent).
import type { Character, CharacterLink, LinkKind } from './types';
import { collator, normalize } from './util';

type BuiltIn = Exclude<LinkKind, 'other'>;

interface KindInfo {
  /** What the other character is to this one: "sibling". */
  label: string;
  /** The same connection from the other side. */
  back: BuiltIn;
  /** Both of them, for connections that read the same both ways: "siblings". */
  both?: string;
}

export const KINDS: Record<BuiltIn, KindInfo> = {
  sibling: { label: 'sibling', back: 'sibling', both: 'siblings' },
  parent: { label: 'parent', back: 'child' },
  child: { label: 'child', back: 'parent' },
  relative: { label: 'relative', back: 'relative', both: 'relatives' },
  partner: { label: 'partner', back: 'partner', both: 'partners' },
  spouse: { label: 'spouse', back: 'spouse', both: 'married' },
  ex: { label: 'ex', back: 'ex', both: 'exes' },
  friend: { label: 'friend', back: 'friend', both: 'friends' },
  rival: { label: 'rival', back: 'rival', both: 'rivals' },
  enemy: { label: 'enemy', back: 'enemy', both: 'enemies' },
  mentor: { label: 'mentor', back: 'student' },
  student: { label: 'student', back: 'mentor' },
  colleague: { label: 'colleague', back: 'colleague', both: 'colleagues' },
};

/** The choices in the form, grouped. */
export const KIND_GROUPS: { label: string; kinds: BuiltIn[] }[] = [
  { label: 'Family', kinds: ['sibling', 'parent', 'child', 'relative'] },
  { label: 'Love', kinds: ['partner', 'spouse', 'ex'] },
  { label: 'Others', kinds: ['friend', 'rival', 'enemy', 'mentor', 'student', 'colleague'] },
];

const ORDER = Object.keys(KINDS) as BuiltIn[];
/** One of the kinds above (anything else is treated as 'other'). */
export const known = (k: LinkKind): k is BuiltIn => Object.prototype.hasOwnProperty.call(KINDS, k);
const orderOf = (k: LinkKind) => (known(k) ? ORDER.indexOf(k) : ORDER.length);

/** What the other character is to this one: "sibling", or the connection's own words. */
export function linkLabel(l: CharacterLink): string {
  return known(l.kind) ? KINDS[l.kind].label : l.label?.trim() || 'connected';
}

/** The same connection seen from the other character's side. `ownerId` is the character it's kept on. */
export function flip(l: CharacterLink, ownerId: string): CharacterLink {
  if (known(l.kind)) return { ...l, to: ownerId, kind: KINDS[l.kind].back };
  const label = l.label?.trim() ?? '';
  const back = l.back?.trim() || label;
  return { ...l, to: ownerId, kind: 'other', label: back, back: back !== label ? label : undefined };
}

/** Two connections (seen from the same character) that say the same thing. */
export function sameLink(a: CharacterLink, b: CharacterLink): boolean {
  return a.to === b.to && normalize(linkLabel(a)) === normalize(linkLabel(b));
}

/** A connection as one character sees it, and where it's kept. */
export interface Connection {
  /** As this character sees it: `link.to` is the other character. */
  link: CharacterLink;
  other: Character;
  /** The character it's kept on (this one, or the other). */
  owner: Character;
  stored: CharacterLink;
}

/** Every connection of a character: the ones kept on it and the ones others keep to it. */
export function connectionsOf(c: Character, all: Character[]): Connection[] {
  const byId = new Map(all.filter((x) => !x.deleted).map((x) => [x.id, x]));
  const out: Connection[] = [];
  const add = (link: CharacterLink, owner: Character, stored: CharacterLink) => {
    const other = byId.get(link.to);
    if (!other || other.id === c.id || out.some((x) => sameLink(x.link, link))) return;
    out.push({ link, other, owner, stored });
  };
  for (const l of c.connections ?? []) add(l, c, l);
  for (const x of byId.values()) {
    if (x.id === c.id) continue;
    for (const l of x.connections ?? []) if (l.to === c.id) add(flip(l, x.id), x, l);
  }
  return out.sort((a, b) => orderOf(a.link.kind) - orderOf(b.link.kind) || collator.compare(a.other.name, b.other.name));
}

/** A connection between two characters, written as "left — label — right". */
export interface Pair {
  left: Character;
  right: Character;
  /** "siblings", "parent of", "bodyguard of" */
  label: string;
  note?: string;
}

/** The connections among some characters (a series' cast, say), each once. */
export function connectionsAmong(chars: Character[]): Pair[] {
  const byId = new Map(chars.filter((c) => !c.deleted).map((c) => [c.id, c]));
  const seen = new Set<string>();
  const out: (Pair & { order: number })[] = [];
  for (const owner of byId.values()) {
    for (const l of owner.connections ?? []) {
      const other = byId.get(l.to);
      if (!other || other.id === owner.id) continue;
      let pair: Pair & { order: number };
      if (known(l.kind) && KINDS[l.kind].both) {
        // Reads the same both ways: alphabetical, so it's found again from the other side.
        const [left, right] = [owner, other].sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id));
        pair = { left, right, label: KINDS[l.kind].both!, note: l.note, order: orderOf(l.kind) };
      } else if (l.kind === 'child' || l.kind === 'student') {
        // "Rose's child is Matthew": Rose, parent of Matthew.
        const k = KINDS[l.kind].back;
        pair = { left: owner, right: other, label: `${KINDS[k].label} of`, note: l.note, order: orderOf(k) };
      } else {
        // "Rose's parent is Arthur": Arthur, parent of Rose.
        pair = { left: other, right: owner, label: `${linkLabel(l)} of`, note: l.note, order: orderOf(l.kind) };
      }
      const key = `${pair.left.id}|${pair.right.id}|${normalize(pair.label)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(pair);
    }
  }
  return out
    .sort((a, b) => a.order - b.order || collator.compare(a.left.name, b.left.name) || collator.compare(a.right.name, b.right.name))
    .map(({ order: _, ...p }) => p);
}

/** Connections kept on other characters to one that's being deleted, removed. */
export function withoutLinksTo(chars: Character[], id: string): Character[] {
  return chars
    .filter((c) => c.id !== id && c.connections?.some((l) => l.to === id))
    .map((c) => ({ ...c, connections: c.connections!.filter((l) => l.to !== id) }));
}

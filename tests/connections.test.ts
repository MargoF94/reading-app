import { describe, expect, it } from 'vitest';
import { connectionsAmong, connectionsOf, flip, linkLabel, sameLink, withoutLinksTo } from '../src/lib/connections';
import type { Character, CharacterLink } from '../src/lib/types';

const t = '2026-01-01T00:00:00Z';
const ch = (id: string, name: string, connections?: CharacterLink[], extra: Partial<Character> = {}): Character => ({
  id,
  name,
  altNames: [],
  createdAt: t,
  updatedAt: t,
  connections,
  ...extra,
});
const link = (to: string, kind: CharacterLink['kind'], extra: Partial<CharacterLink> = {}): CharacterLink => ({
  id: `l-${to}-${kind}`,
  to,
  kind,
  ...extra,
});

describe('flip', () => {
  it('reads a connection the other way round', () => {
    expect(flip(link('m', 'child'), 'r')).toMatchObject({ to: 'r', kind: 'parent' });
    expect(flip(link('m', 'mentor'), 'r')).toMatchObject({ to: 'r', kind: 'student' });
    expect(flip(link('m', 'sibling'), 'r')).toMatchObject({ to: 'r', kind: 'sibling' });
  });

  it('swaps the words of a connection in your own words', () => {
    const l = link('m', 'other', { label: 'bodyguard', back: 'charge' });
    const f = flip(l, 'r');
    expect(f).toMatchObject({ to: 'r', label: 'charge', back: 'bodyguard' });
    // …and back again
    expect(flip(f, 'm')).toMatchObject({ to: 'm', label: 'bodyguard', back: 'charge' });
    // the same words both ways stay that way
    expect(flip(link('m', 'other', { label: 'partner in crime' }), 'r')).toMatchObject({ label: 'partner in crime', back: undefined });
  });

  it('treats an unknown kind as its own words', () => {
    const odd = { id: 'x', to: 'm', kind: 'nemesis' as CharacterLink['kind'] };
    expect(linkLabel(odd)).toBe('connected');
    expect(flip(odd, 'r')).toMatchObject({ to: 'r', kind: 'other' });
  });
});

describe('connectionsOf', () => {
  const rose = ch('r', 'Rose', [link('m', 'sibling', { note: 'twins' }), link('a', 'mentor')]);
  const matthew = ch('m', 'Matthew');
  const arthur = ch('a', 'Arthur', [link('r', 'rival')]);
  const lily = ch('l', 'Lily', [link('a', 'child')]);
  const all = [rose, matthew, arthur, lily];

  it('shows the ones kept on a character and the ones kept on others', () => {
    const forArthur = connectionsOf(arthur, all).map((c) => `${c.other.name}: ${linkLabel(c.link)}`);
    // Rose keeps "Arthur is my mentor"; Lily keeps "Arthur is my child" → Lily is Arthur's parent.
    expect(forArthur).toEqual(['Lily: parent', 'Rose: rival', 'Rose: student']);
    expect(connectionsOf(matthew, all).map((c) => [c.other.name, linkLabel(c.link), c.link.note, c.owner.id])).toEqual([
      ['Rose', 'sibling', 'twins', 'r'],
    ]);
  });

  it('shows one connection said on both sides once', () => {
    const m2 = ch('m', 'Matthew', [link('r', 'sibling')]);
    expect(connectionsOf(rose, [rose, m2]).filter((c) => c.other.id === 'm')).toHaveLength(1);
    expect(connectionsOf(m2, [rose, m2])).toHaveLength(1);
  });

  it('leaves out deleted characters', () => {
    expect(connectionsOf(rose, [rose, { ...matthew, deleted: true }, arthur]).map((c) => c.other.name)).toEqual(['Arthur', 'Arthur']);
  });

  it('knows when two say the same', () => {
    expect(sameLink(link('m', 'sibling'), { ...link('m', 'sibling'), id: 'other' })).toBe(true);
    expect(sameLink(link('m', 'sibling'), link('m', 'rival'))).toBe(false);
    expect(sameLink(link('m', 'other', { label: 'Bodyguard' }), link('m', 'other', { label: 'bodyguard ' }))).toBe(true);
  });
});

describe('connectionsAmong', () => {
  it('lists each connection once, parents and mentors first in their sentence', () => {
    const rose = ch('r', 'Rose', [link('m', 'sibling'), link('a', 'mentor'), link('b', 'other', { label: 'bodyguard' })]);
    const matthew = ch('m', 'Matthew', [link('r', 'sibling')]); // said again from the other side
    const arthur = ch('a', 'Arthur', [link('l', 'child')]);
    const lily = ch('l', 'Lily', [link('a', 'parent')]); // the same as Arthur's
    const ben = ch('b', 'Ben');
    const outsider = ch('o', 'Oscar', [link('r', 'enemy')]);
    const pairs = connectionsAmong([rose, matthew, arthur, lily, ben]).map((p) => `${p.left.name} ${p.label} ${p.right.name}`);
    expect(pairs).toEqual(['Matthew siblings Rose', 'Arthur parent of Lily', 'Arthur mentor of Rose', 'Ben bodyguard of Rose']);
    // Oscar isn't among them above, so his connection to Rose isn't either; with him, it is
    // (and Rose's to people who aren't there are left out).
    expect(connectionsAmong([rose, outsider]).map((p) => `${p.left.name} ${p.label} ${p.right.name}`)).toEqual(['Oscar enemies Rose']);
  });
});

describe('withoutLinksTo', () => {
  it('takes connections to a deleted character off the others', () => {
    const rose = ch('r', 'Rose', [link('m', 'sibling'), link('a', 'mentor')]);
    const arthur = ch('a', 'Arthur', [link('l', 'child')]);
    const changed = withoutLinksTo([rose, arthur, ch('m', 'Matthew')], 'm');
    expect(changed.map((c) => [c.id, c.connections?.map((l) => l.to)])).toEqual([['r', ['a']]]);
  });
});

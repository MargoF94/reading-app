import { describe, expect, it } from 'vitest';
import {
  lifeOrder,
  placeNamed,
  placesAround,
  placesWithin,
  placeTree,
  tieSentence,
  tiesAt,
  withoutPlace,
  yearsAgo,
} from '../src/lib/places';
import type { Character, Item, Place, PlaceLink } from '../src/lib/types';

const t = '2026-01-01T00:00:00Z';
const place = (id: string, name: string, partOf?: string, f: Partial<Place> = {}): Place => ({ id, name, altNames: [], createdAt: t, updatedAt: t, partOf, ...f });
const tie = (id: string, to: string, how: string, f: Partial<PlaceLink> = {}): PlaceLink => ({ id, to, how, ...f });
const ch = (id: string, name: string, places: PlaceLink[] = []): Character => ({ id, name, altNames: [], createdAt: t, updatedAt: t, places });

describe('places', () => {
  it('reads how long ago', () => {
    expect(yearsAgo('16 years ago')).toBe(16);
    expect(yearsAgo('a year ago')).toBe(1);
    expect(yearsAgo('Five years ago')).toBe(5);
    expect(yearsAgo('6 months ago')).toBe(0.5);
    expect(yearsAgo('about 2 decades ago')).toBe(20);
    expect(yearsAgo('last year')).toBe(1);
    expect(yearsAgo('as a child')).toBeUndefined();
    expect(yearsAgo('in year 298')).toBeUndefined();
    expect(yearsAgo(undefined)).toBeUndefined();
  });

  it('writes the tie as a sentence', () => {
    expect(tieSentence(tie('a', 'p', 'lives in'), 'Dragon’s Keep')).toBe('lives in Dragon’s Keep');
    expect(tieSentence(tie('a', 'p', 'was born at', { when: '16 years ago' }), 'the Red Keep')).toBe('was born at the Red Keep 16 years ago');
    expect(tieSentence(tie('a', 'p', 'studied at', { when: '5 years ago', howLong: 'for 2 years' }), 'Green Keep')).toBe(
      'studied at Green Keep for 2 years, 5 years ago',
    );
  });

  it('puts a life in order', () => {
    const links = [
      tie('1', 'd', 'lives in'),
      tie('2', 'g', 'studied at', { when: '5 years ago', howLong: '2 years' }),
      tie('3', 'r', 'was born at', { when: '16 years ago' }),
      tie('4', 'x', 'visited'),
      tie('5', 'y', 'lived in', { when: '10 years ago' }),
    ];
    expect(lifeOrder(links).map((l) => l.id)).toEqual(['3', '5', '2', '4', '1']);
    // Without times: born first, now last.
    expect(lifeOrder([tie('1', 'd', 'lives in'), tie('2', 'g', 'visited'), tie('3', 'r', 'was born in')]).map((l) => l.id)).toEqual(['3', '2', '1']);
  });

  const world = [
    place('w', 'Westmark'),
    place('k', 'Dragon’s Keep', 'w'),
    place('r', 'Red Keep', 'w', { altNames: ['The Crimson Hold'] }),
    place('t', 'Tower of Ash', 'k'),
    place('e', 'Elsewhere'),
  ];
  const byId = new Map(world.map((p) => [p.id, p]));

  it('knows what’s in what', () => {
    expect(placesAround(byId.get('t')!, byId).map((p) => p.name)).toEqual(['Dragon’s Keep', 'Westmark']);
    expect([...placesWithin('w', world)].sort()).toEqual(['k', 'r', 't', 'w']);
    expect(placeTree(world).map((r) => `${'-'.repeat(r.depth)}${r.place.name}`)).toEqual([
      'Elsewhere',
      'Westmark',
      '-Dragon’s Keep',
      '--Tower of Ash',
      '-Red Keep',
    ]);
    // A loop doesn't lose places or go on forever.
    const loop = [place('a', 'A', 'b'), place('b', 'B', 'a')];
    expect(placeTree(loop).map((r) => r.place.id).sort()).toEqual(['a', 'b']);
    expect(placesAround(loop[0], new Map(loop.map((p) => [p.id, p]))).map((p) => p.id)).toEqual(['b']);
  });

  it('finds who’s tied to a place and the places in it', () => {
    const chars = [
      ch('c1', 'Arion', [tie('1', 'k', 'lives in'), tie('2', 'r', 'was born at', { when: '16 years ago' })]),
      ch('c2', 'Bran', [tie('3', 'e', 'lives in')]),
    ];
    const ties = tiesAt(placesWithin('w', world), chars, byId);
    expect(ties.map((x) => `${x.character.name} ${tieSentence(x.link, x.place.name)}`)).toEqual([
      'Arion was born at Red Keep 16 years ago',
      'Arion lives in Dragon’s Keep',
    ]);
  });

  it('finds a place by any of its names', () => {
    expect(placeNamed(world, 'the crimson hold')?.id).toBe('r');
    expect(placeNamed(world, 'Nowhere')).toBeUndefined();
  });

  it('lets a deleted place go everywhere', () => {
    const item = { id: 'b', placeIds: ['k', 'w'] } as Item;
    const chars = [ch('c1', 'Arion', [tie('1', 'k', 'lives in'), tie('2', 'r', 'was born at')])];
    const changed = withoutPlace(byId.get('k')!, { places: world, characters: chars, items: [item, { id: 'z' } as Item] });
    expect(changed.places).toEqual([{ ...byId.get('t'), partOf: 'w' }]); // the tower moves up into Westmark
    expect(changed.characters[0].places?.map((l) => l.to)).toEqual(['r']);
    expect(changed.items.map((i) => i.placeIds)).toEqual([['w']]);
  });
});

describe('places in the library file', () => {
  it('are saved and read back, and older files load without them', async () => {
    const { parseLibraryFile, toLibraryFile, emptyCollections } = await import('../src/lib/merge');
    const c = { ...emptyCollections(), places: [place('w', 'Westmark')] };
    const file = toLibraryFile(c, t);
    expect(file.schema).toBe(10);
    expect(parseLibraryFile(JSON.stringify(file)).places.map((p) => p.name)).toEqual(['Westmark']);
    expect(parseLibraryFile(JSON.stringify({ app: 'reading-app', schema: 7, items: [] })).places).toEqual([]);
  });
});

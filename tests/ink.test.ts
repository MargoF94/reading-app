import { describe, expect, it } from 'vitest';
import { addPoint, inkId, inkKey, packPoints, strokePath, touches, unpackPoints, withStrokes, type InkPoint } from '../src/lib/ink';
import type { InkStroke } from '../src/lib/types';

describe('packing points', () => {
  it('round-trips points closely, in 5 bytes each', () => {
    const pts: InkPoint[] = [
      [0, 0, 0],
      [0.25, 0.5, 0.5],
      [0.999, 0.123456, 1],
      [1, 1, 0.3],
    ];
    const packed = packPoints(pts);
    expect(atob(packed).length).toBe(pts.length * 5);
    const back = unpackPoints(packed);
    back.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(pts[i][0], 4);
      expect(p[1]).toBeCloseTo(pts[i][1], 4);
      expect(p[2]).toBeCloseTo(pts[i][2], 2);
    });
  });

  it('keeps points on the page and survives bad data', () => {
    expect(unpackPoints(packPoints([[-1, 2, 5]]))[0]).toEqual([0, 1, 1]);
    expect(unpackPoints('not base64!!')).toEqual([]);
  });

  it('packs long strokes', () => {
    const pts: InkPoint[] = Array.from({ length: 20000 }, (_, i) => [i / 20000, 0.5, 0.5]);
    expect(unpackPoints(packPoints(pts)).length).toBe(20000);
  });
});

describe('drawing', () => {
  it('skips points that barely move', () => {
    const pts: InkPoint[] = [];
    expect(addPoint(pts, [0.5, 0.5, 0.5])).toBe(true);
    expect(addPoint(pts, [0.5003, 0.5, 0.5])).toBe(false);
    expect(addPoint(pts, [0.51, 0.5, 0.5])).toBe(true);
    expect(pts.length).toBe(2);
  });

  it('makes a closed SVG path in a page 1000 wide', () => {
    const d = strokePath({ tool: 'pen', size: 0.004 }, [[0.1, 0.1, 0.5], [0.2, 0.15, 0.6], [0.3, 0.2, 0.5]], 1.4);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.max(...nums)).toBeLessThan(320);
    expect(strokePath({ tool: 'marker', size: 0.02 }, [], 1)).toBe('');
  });
});

describe('the eraser', () => {
  const stroke: InkStroke = { tool: 'pen', color: '#000', size: 0.004, points: '' };
  const pts: InkPoint[] = [
    [0.1, 0.1, 0.5],
    [0.5, 0.1, 0.5],
  ];
  it('touches a stroke it passes over, not one beyond its reach', () => {
    expect(touches(stroke, pts, 0.3, 0.1, 0.01, 1.4)).toBe(true);
    expect(touches(stroke, pts, 0.3, 0.1 + 0.005 / 1.4, 0.01, 1.4)).toBe(true);
    expect(touches(stroke, pts, 0.3, 0.2, 0.01, 1.4)).toBe(false);
    expect(touches(stroke, [[0.7, 0.7, 0.5]], 0.705, 0.7, 0.01, 1)).toBe(true);
  });
});

describe('page records', () => {
  const stroke: InkStroke = { tool: 'pen', color: '#000', size: 0.004, points: '' };
  it('one id per file and page; changing keeps when it was made, and brings back an erased page', () => {
    expect(inkId('f1', 3)).toBe('ink:f1:3');
    const a = withStrokes(undefined, { itemId: 'b', fileId: 'f1', page: 3 }, [], '2026-12-01T00:00:00Z');
    expect(a).toMatchObject({ id: 'ink:f1:3', createdAt: '2026-12-01T00:00:00Z', page: 3, strokes: [] });
    const b = withStrokes({ ...a, deleted: true }, { itemId: 'b', fileId: 'f1', page: 3 }, [stroke], '2026-12-02T00:00:00Z');
    expect(b.createdAt).toBe('2026-12-01T00:00:00Z');
    expect(b.updatedAt).toBe('2026-12-02T00:00:00Z');
    expect(b.deleted).toBeUndefined();
    expect(b.strokes.length).toBe(1);
  });
});

describe('telling copies apart', () => {
  it('same strokes, same key, whatever order their fields are in', () => {
    const a = { tool: 'pen', color: '#000', size: 0.004, points: 'AAAA' } as const;
    const b = { points: 'AAAA', size: 0.004, color: '#000', tool: 'pen' } as const;
    expect(inkKey([a])).toBe(inkKey([b]));
    expect(inkKey([])).toBe('');
    expect(inkKey([a])).not.toBe(inkKey([{ ...a, points: 'AAAB' }]));
    expect(inkKey([a])).not.toBe(inkKey([a, a]));
  });
});

describe('handwriting in the library file', () => {
  it('is saved and read back; older files load without it, newer ones are refused', async () => {
    const { parseLibraryFile, toLibraryFile, emptyCollections } = await import('../src/lib/merge');
    const c = emptyCollections();
    const pts = packPoints([
      [0.1, 0.2, 0.5],
      [0.3, 0.4, 0.5],
    ]);
    c.ink.push(withStrokes(undefined, { itemId: 'b', fileId: 'f', page: 3 }, [{ tool: 'pen', color: '#000', size: 0.004, points: pts }], 'now'));
    const file = toLibraryFile(c, 'now');
    expect(file.schema).toBe(10);
    const back = parseLibraryFile(JSON.stringify(file)).ink;
    expect(back).toHaveLength(1);
    expect(back[0].id).toBe(inkId('f', 3));
    expect(unpackPoints(back[0].strokes[0].points)).toHaveLength(2);
    expect(parseLibraryFile(JSON.stringify({ app: 'reading-app', schema: 9, items: [] })).ink).toEqual([]);
    expect(() => parseLibraryFile(JSON.stringify({ app: 'reading-app', schema: 11 }))).toThrow();
  });
});

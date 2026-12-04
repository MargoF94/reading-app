import { describe, expect, it } from 'vitest';
import { contrast, dominantColour, mix, pageTint, readableShade, type Rgb } from '../src/lib/coverColour';

/** Pixels: `n` of each colour. */
const pixels = (...parts: [Rgb, number, number?][]) =>
  parts.flatMap(([c, n, alpha = 255]) => Array.from({ length: n }, () => [...c, alpha])).flat();

const parse = (s: string): Rgb => s.match(/\d+/g)!.map(Number) as Rgb;

describe('cover colour', () => {
  it('finds the most common colour, vivid ones counting more', () => {
    expect(dominantColour(pixels([[200, 40, 40], 10], [[240, 240, 240], 12]))).toEqual([200, 40, 40]);
    expect(dominantColour(pixels([[200, 40, 40], 3], [[240, 240, 240], 12]))).toEqual([240, 240, 240]);
    // see-through pixels don't count
    expect(dominantColour(pixels([[0, 0, 255], 50, 0], [[20, 120, 60], 2]))).toEqual([20, 120, 60]);
    expect(dominantColour([])).toBeNull();
  });

  it('picks a shade that reads well on the page', () => {
    const yellow: Rgb = [233, 196, 106];
    const lightBg: Rgb = [232, 233, 234];
    const darkBg: Rgb = [17, 19, 21];
    expect(contrast(yellow, lightBg)).toBeLessThan(4.5);
    expect(contrast(readableShade(yellow, [lightBg], false), lightBg)).toBeGreaterThanOrEqual(4.5);
    const navy: Rgb = [20, 40, 75];
    expect(readableShade(navy, [lightBg], false)).toEqual(navy); // already fine
    expect(contrast(readableShade(navy, [darkBg], true), darkBg)).toBeGreaterThanOrEqual(4.5);
  });

  it('tints the page in both themes, with readable links', () => {
    const red: Rgb = [184, 50, 42];
    const t = pageTint(red);
    expect(t.vivid).toBe(true);
    for (const [k, bg] of [['l', [232, 233, 234]], ['d', [17, 19, 21]]] as [string, Rgb][]) {
      const accent = parse(t.vars[`--cover-accent-${k}`]);
      expect(contrast(accent, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent, parse(t.vars[`--wash-top-${k}`]))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent, parse(t.vars[`--cover-accent-soft-${k}`]))).toBeGreaterThanOrEqual(4.5);
    }
    expect(parse(t.vars['--wash-top-l'])).toEqual(mix(red, [232, 233, 234], 0.24));
  });

  it('keeps the usual accent for greyish covers', () => {
    const t = pageTint([232, 226, 214]);
    expect(t.vivid).toBe(false);
    expect(t.vars['--cover-accent-l']).toBeUndefined();
    expect(t.vars['--wash-top-l']).toBeDefined();
  });
});

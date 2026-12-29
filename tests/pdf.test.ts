import { describe, expect, it } from 'vitest';
import { isPdf, pdfCfi, pdfFraction, pdfHighlight, pdfHighlightCfi, pdfPlace } from '../src/lib/pdf';

describe('PDF places', () => {
  it('knows PDFs by name or type', () => {
    expect(isPdf({ name: 'Notes.PDF' })).toBe(true);
    expect(isPdf({ name: 'scan', type: 'application/pdf' })).toBe(true);
    expect(isPdf({ name: 'book.epub' })).toBe(false);
  });

  it('writes and reads a page and how far down it', () => {
    expect(pdfCfi(12)).toBe('pdf:12');
    expect(pdfCfi(12, 0.004)).toBe('pdf:12');
    expect(pdfCfi(12, 0.4)).toBe('pdf:12@0.40');
    expect(pdfPlace({ cfi: 'pdf:12@0.40', fraction: 0 }, 300)).toEqual({ page: 12, within: 0.4 });
    expect(pdfPlace({ cfi: 'pdf:12', fraction: 0 }, 300)).toEqual({ page: 12, within: 0 });
    expect(pdfPlace({ cfi: 'pdf:12@0.25#7', fraction: 0 }, 300)).toEqual({ page: 12, within: 0.25 });
    expect(pdfPlace({ cfi: 'pdf:12@0.25#s7', fraction: 0 }, 300)).toEqual({ page: 12, within: 0.25 });
    // Kept on the PDF's pages.
    expect(pdfPlace({ cfi: 'pdf:900', fraction: 0 }, 300).page).toBe(300);
    expect(pdfPlace({ cfi: 'pdf:0', fraction: 0 }, 300).page).toBe(1);
  });

  it('keeps which text a highlight covers, on one page or across pages', () => {
    const one = pdfHighlightCfi([{ page: 12, a: 812, b: 1500 }], 0.41);
    expect(one).toBe('pdf:12@0.41#h12:812-1500');
    expect(pdfHighlight(one)).toEqual([{ page: 12, a: 812, b: 1500 }]);
    const two = pdfHighlightCfi(
      [
        { page: 12, a: 1400, b: 1520 },
        { page: 13, a: 0, b: 120 },
      ],
      0.9,
    );
    expect(two).toBe('pdf:12@0.90#h12:1400-1520;13:0-120');
    expect(pdfHighlight(two)).toEqual([
      { page: 12, a: 1400, b: 1520 },
      { page: 13, a: 0, b: 120 },
    ]);
    // At the top of a page, the place has no "@".
    expect(pdfHighlightCfi([{ page: 3, a: 0, b: 9 }], 0)).toBe('pdf:3#h3:0-9');
    // Its place is the page it starts on, like any other.
    expect(pdfPlace({ cfi: two, fraction: 0 }, 300)).toEqual({ page: 12, within: 0.9 });
    // Not a highlight, or a broken one.
    expect(pdfHighlight('pdf:12@0.25#s7')).toBeNull();
    expect(pdfHighlight('pdf:12')).toBeNull();
    expect(pdfHighlight('epubcfi(/6/4!/4/2,/1:0,/1:9)')).toBeNull();
    expect(pdfHighlight('pdf:12#h12:90-40')).toBeNull();
    expect(pdfHighlight('pdf:12#h12:4')).toBeNull();
    expect(pdfHighlight(undefined)).toBeNull();
  });

  it('turns how far through into a page, and back', () => {
    // Progress logged by hand, or a place saved without a page.
    expect(pdfPlace({ cfi: '', fraction: 0.5 }, 300)).toEqual({ page: 151, within: 0 });
    expect(pdfPlace(undefined, 300)).toEqual({ page: 1, within: 0 });
    const end = pdfPlace({ cfi: '', fraction: 1 }, 300);
    expect(end.page).toBe(300);
    expect(pdfFraction(151, 0, 300)).toBeCloseTo(0.5);
    expect(pdfFraction(300, 0.99, 300)).toBeLessThan(1);
    expect(pdfFraction(1, 0, 0)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { isPdf, pdfCfi, pdfFraction, pdfPlace } from '../src/lib/pdf';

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

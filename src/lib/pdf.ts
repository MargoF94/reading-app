// PDFs: read in the app with PDF.js, loaded only when a PDF opens (it's large). Its support files
// (character maps, standard fonts, image decoders) are served from ./pdfjs/ (see vite.config.ts)
// and kept for offline use once fetched.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { ReaderPosition, StoredFile } from './types';

export type { PDFDocumentProxy };

export const isPdf = (f: Pick<StoredFile, 'name' | 'type'>): boolean => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';

/**
 * A PDF's place, kept where an EPUB keeps its CFI: "pdf:12" is page 12, "pdf:12@0.40" 40% of the
 * way down it.
 */
export const pdfCfi = (page: number, within = 0): string => `pdf:${page}${within >= 0.01 ? `@${within.toFixed(2)}` : ''}`;

export function pdfPlace(position: Pick<ReaderPosition, 'cfi' | 'fraction'> | undefined, pages: number): { page: number; within: number } {
  // "#…" after it tells apart several targets on one page (contents entries "#3", search matches
  // "#s7") or says which text a highlight covers ("#h12:80-140", see pdfHighlightCfi).
  const m = position?.cfi.match(/^pdf:(\d+)(?:@([\d.]+))?(?:#[\w:;-]+)?$/);
  if (m) {
    const page = Math.min(Math.max(1, Number(m[1])), pages);
    return { page, within: Math.min(Math.max(Number(m[2] ?? 0), 0), 0.99) };
  }
  // Only how far through (e.g. progress logged by hand): that page.
  const f = Math.min(Math.max(position?.fraction ?? 0, 0), 1);
  const at = f * pages;
  const page = Math.min(pages, Math.floor(at) + 1);
  return { page, within: Math.min(at - (page - 1), 0.99) };
}

/** Part of a highlight in a PDF: characters a–b of a page's text (pages counted from 1). */
export interface PdfSpan {
  page: number;
  a: number;
  b: number;
}

/**
 * A highlighted passage's place: where it starts (as pdfCfi, `within` its first page), then "#h"
 * and the text it covers on each page, e.g. "pdf:12@0.41#h12:812-1500;13:0-120".
 */
export const pdfHighlightCfi = (spans: PdfSpan[], within: number): string =>
  `${pdfCfi(spans[0].page, within)}#h${spans.map((s) => `${s.page}:${s.a}-${s.b}`).join(';')}`;

/** The text a highlight covers, from its place (null if it isn't a PDF highlight's). */
export function pdfHighlight(cfi: string | undefined): PdfSpan[] | null {
  const m = cfi?.match(/^pdf:\d+(?:@[\d.]+)?#h([\d:;-]+)$/);
  if (!m) return null;
  const out: PdfSpan[] = [];
  for (const part of m[1].split(';')) {
    const p = part.match(/^(\d+):(\d+)-(\d+)$/);
    if (!p) return null;
    const s = { page: Number(p[1]), a: Number(p[2]), b: Number(p[3]) };
    if (s.page < 1 || s.b <= s.a) return null;
    out.push(s);
  }
  return out.length ? out : null;
}

/** How far through the PDF a place is (0–1). */
export const pdfFraction = (page: number, within: number, pages: number): number =>
  pages ? Math.min(1, (page - 1 + within) / pages) : 0;

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const base = new URL('pdfjs/', document.baseURI).href;
  return pdfjs.getDocument({
    data,
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/',
    iccUrl: base + 'iccs/',
    enableXfa: false,
  }).promise;
}

export interface PdfHeading {
  label: string;
  page: number;
  depth: number;
}

/** The PDF's own contents (its bookmarks), with the page each one goes to. */
export async function pdfOutline(pdf: PDFDocumentProxy): Promise<PdfHeading[]> {
  const out: PdfHeading[] = [];
  const outline = await pdf.getOutline().catch(() => null);
  type Entries = Awaited<ReturnType<PDFDocumentProxy['getOutline']>> | null | undefined;
  const walk = async (items: Entries, depth: number) => {
    for (const it of items ?? []) {
      const page = await pageOf(pdf, it.dest).catch(() => undefined);
      if (page && it.title?.trim()) out.push({ label: it.title.trim(), page, depth });
      if (it.items?.length && depth < 4) await walk(it.items, depth + 1);
    }
  };
  await walk(outline, 0);
  return out;
}

async function pageOf(pdf: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | undefined> {
  const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
  const ref = Array.isArray(explicit) ? explicit[0] : undefined;
  if (ref && typeof ref === 'object') return (await pdf.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1;
  if (typeof ref === 'number') return ref + 1;
  return undefined;
}

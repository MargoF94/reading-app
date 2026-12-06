// foliate-js ships without type declarations; only the parts the reader uses are typed.
declare module 'foliate-js/view.js' {
  export interface TocItem {
    label?: string;
    href?: string;
    subitems?: TocItem[];
  }
  export interface Book {
    dir?: string;
    toc?: TocItem[];
    metadata?: { title?: unknown; language?: string | string[] };
    sections: { linear?: string }[];
    resolveHref(href: string): { index: number } | undefined;
  }
  export interface RelocateDetail {
    fraction: number;
    cfi: string;
    range?: Range;
    /** The chapter (spine item) shown, by its place in the book. */
    section?: { current: number; total: number };
    location?: { current: number; next: number; total: number };
    tocItem?: { label?: string; href?: string };
  }
  export interface SearchResult {
    label?: string;
    subitems?: { cfi: string; excerpt: { pre: string; match: string; post: string } }[];
    progress?: number;
  }
  export interface OverlayRect {
    left: number;
    top: number;
    width: number;
    height: number;
  }
  /** A chapter's highlights, drawn over its text. */
  export interface Overlay {
    add<T>(key: string, range: Range, draw: (rects: OverlayRect[], options: T) => SVGElement, options: T): void;
    remove(key: string): void;
  }
  export interface Renderer extends HTMLElement {
    page: number;
    pages: number;
    /** On the last page of the last chapter. */
    readonly atEnd: boolean;
    setStyles(css: string): void;
    /** The chapter laid out now, with its overlay for highlights. */
    getContents(): { index: number; doc?: Document; overlayer?: Overlay }[];
  }
  export class View extends HTMLElement {
    book: Book;
    renderer: Renderer;
    lastLocation?: RelocateDetail;
    open(file: Blob): Promise<void>;
    close(): void;
    /** lastLocation: a CFI or link, a section index, or a fraction through the book. */
    init(opts: { lastLocation?: string | number | { fraction: number }; showTextStart?: boolean }): Promise<void>;
    goTo(target: string | number): Promise<unknown>;
    goToFraction(fraction: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    next(): Promise<void>;
    prev(): Promise<void>;
    getSectionFractions(): number[];
    search(opts: { query: string }): AsyncGenerator<SearchResult | 'done'>;
    clearSearch(): void;
    deselect(): void;
    addAnnotation(a: { value: string }): Promise<unknown>;
    deleteAnnotation(a: { value: string }): Promise<unknown>;
    getCFI(index: number, range?: Range): string;
  }
}

declare module 'foliate-js/epubcfi.js' {
  export function collapse(cfi: string, toEnd?: boolean): string;
  export function compare(a: string, b: string): number;
}

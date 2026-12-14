// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ficSite, ficWorkId, siteOf, wattpadStoryId } from '../src/lib/fics';
import { draftFromEpub } from '../src/lib/import/epub';
import { countWords } from '../src/lib/import/wattpad';
import { coverText } from '../src/lib/placeholderCover';
import type { Item } from '../src/lib/types';

const CONTAINER = '<?xml version="1.0" encoding="utf-8"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile media-type="application/oebps-package+xml" full-path="EPUB/content.opf"/></rootfiles></container>';
const page = (title: string, body: string) =>
  `<?xml version='1.0' encoding='utf-8'?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body>${body}</body></html>`;

/** A made-up story, laid out like a Wattpad downloader's EPUB. */
function wattpadEpub(opts: { identifier?: string; about: string; chapters: string[]; lang?: string; source?: string }) {
  const chapters = opts.chapters.map((c, i) => [`chap_${String(i + 1).padStart(4, '0')}.xhtml`, page(`Part ${i + 1}`, c)] as const);
  const opf = `<?xml version='1.0' encoding='utf-8'?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">${opts.identifier ?? 'wattpad-123456789'}</dc:identifier>
    <dc:title>Harbor Lights || slow burn ||</dc:title>
    <dc:creator id="creator">quietmoth</dc:creator>
    <dc:language>${opts.lang ?? 'en'}</dc:language>${opts.source ? `\n    <dc:source>${opts.source}</dc:source>` : ''}
  </metadata>
  <manifest>
    <item href="nav.xhtml" id="nav" media-type="application/xhtml+xml" properties="nav"/>
    <item href="intro.xhtml" id="chapter_0" media-type="application/xhtml+xml"/>
${chapters.map(([href], i) => `    <item href="${href}" id="chapter_${i + 1}" media-type="application/xhtml+xml"/>`).join('\n')}
  </manifest>
  <spine>
    <itemref idref="chapter_0"/>
${chapters.map((_, i) => `    <itemref idref="chapter_${i + 1}"/>`).join('\n')}
  </spine>
</package>`;
  return zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(CONTAINER),
    'EPUB/content.opf': strToU8(opf),
    'EPUB/nav.xhtml': strToU8(page('Contents', '<nav><ol><li><a href="intro.xhtml">About</a></li></ol></nav>')),
    'EPUB/intro.xhtml': strToU8(page('About', opts.about)),
    ...Object.fromEntries(chapters.map(([href, xhtml]) => [`EPUB/${href}`, strToU8(xhtml)])),
  });
}

const ABOUT = `<h1>Harbor Lights || slow burn ||</h1><h2>About</h2><div class="metadata">
<p><strong>Author:</strong> quietmoth</p>
<p><strong>Summary:</strong> Two keepers, one lighthouse.

°°°

Mara wants the light. The Keeper won't share it.</p>
<p><strong>Status:</strong> In-Progress</p>
<p><strong>Genre:</strong> slowburn, enemiestolovers, lighthouse</p>
<p><strong>Rating:</strong> Mature</p>
<p><strong>Chapters:</strong> 2</p>
<p><strong>Published:</strong> 2024-09-05</p>
<p><strong>Updated:</strong> 2026-11-22</p>
<p><strong>Source:</strong> <a href="https://www.wattpad.com/story/123456789-harbor-lights">https://www.wattpad.com/story/123456789-harbor-lights</a></p>
</div>`;

describe('Wattpad EPUBs', () => {
  it('makes a fic from the story’s details page', () => {
    const d = draftFromEpub(wattpadEpub({ about: ABOUT, chapters: ['<h1>One</h1><p>The boards were soft with salt.</p>', '<h1>Two</h1><p>She waited, and waited &amp; waited.</p>'] }));
    expect(d).toMatchObject({
      type: 'fic',
      source: 'Wattpad EPUB',
      title: 'Harbor Lights || slow burn ||',
      authors: ['quietmoth'],
      language: 'en',
      // The summary keeps its lines.
      description: "Two keepers, one lighthouse.\n\n°°°\n\nMara wants the light. The Keeper won't share it.",
      // Counted from the chapters (not the details page): 1 + 6 words, and 1 + 5.
      wordCount: 13,
    });
    expect(d.fic).toMatchObject({
      site: 'wattpad',
      workId: '123456789',
      url: 'https://www.wattpad.com/story/123456789-harbor-lights',
      rating: 'mature',
      additionalTags: ['slowburn', 'enemiestolovers', 'lighthouse'],
      publishedDate: '2024-09-05',
      updatedDate: '2026-11-22',
      complete: false,
      chaptersAvailable: 2,
      chaptersTotal: undefined,
      completedDate: undefined,
    });
  });

  it('reads other downloaders’ title pages too: labels in one block, words given, finished stories', () => {
    const about = `<h3>Harbor Lights</h3><div><b>Author:</b> quietmoth<br/><b>Status:</b> Completed<br/><b>Published:</b> 2023-01-02<br/>
      <b>Updated:</b> 2023-05-06<br/><b>Words:</b> 12,345<br/><b>Chapters:</b> 30<br/><b>Category:</b> Romance<br/><b>Tags:</b> keepers, sea<br/>
      <b>Summary:</b> A light.<br/></div>`;
    const d = draftFromEpub(wattpadEpub({ identifier: 'urn:uuid:1', source: 'https://www.wattpad.com/story/987654321', about, chapters: ['<p>x</p>'] }));
    expect(d).toMatchObject({ wordCount: 12345, genres: ['Romance'], description: 'A light.', authors: ['quietmoth'] });
    expect(d.fic).toMatchObject({
      site: 'wattpad',
      workId: '987654321',
      url: 'https://www.wattpad.com/story/987654321',
      complete: true,
      chaptersAvailable: 30,
      chaptersTotal: 30,
      completedDate: '2023-05-06',
      additionalTags: ['keepers', 'sea'],
    });
  });

  it('leaves other EPUBs to the AO3 and book readers', () => {
    const notWattpad = wattpadEpub({ identifier: 'urn:uuid:2', about: '<p>Just a book.</p>', chapters: ['<p>x</p>'] });
    expect(draftFromEpub(notWattpad).fic?.site).toBe('ao3');
  });

  it('counts words, also in languages written without spaces', () => {
    expect(countWords('Mara’s light — it’s on! 1999 °°° ***')).toBe(5);
    expect(countWords('灯台の光が海を照らす。', 'ja')).toBeGreaterThan(3);
  });
});

describe('fic sites', () => {
  it('knows a fic’s site and number from its link', () => {
    expect(wattpadStoryId('https://www.wattpad.com/story/376161798-a-heart')).toBe('376161798');
    expect(wattpadStoryId('https://m.wattpad.com/story/1')).toBe('1');
    expect(wattpadStoryId('https://www.wattpad.com/1234-part-one')).toBeUndefined(); // a part, not the story
    expect(ficSite('https://archiveofourown.org/works/42')).toBe('ao3');
    expect(ficSite('https://www.wattpad.com/story/7-x')).toBe('wattpad');
    expect(ficSite('https://example.com')).toBeUndefined();
    expect(ficWorkId('https://archiveofourown.org/works/42/chapters/9')).toBe('42');
    expect(ficWorkId('https://www.wattpad.com/story/7-x')).toBe('7');
  });

  it('says Wattpad on a Wattpad fic’s drawn cover, and treats older fics as AO3', () => {
    const fic = (site?: 'ao3' | 'wattpad') =>
      ({ type: 'fic', title: 'T', fic: { site, fandoms: [], relationships: [] } }) as unknown as Item;
    expect(coverText(fic('wattpad')).label).toBe('Wattpad');
    expect(coverText(fic('ao3')).label).toBe('Archive of Our Own');
    expect(siteOf(fic())).toBe('ao3');
  });
});

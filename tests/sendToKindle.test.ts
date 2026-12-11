// The Send to Kindle workflow's own steps (Python), run here with a stand-in for the mail server:
// they only ever run in the data repository on GitHub, so this is where they get checked.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(new URL('../src/lib/sendToKindle.yml', import.meta.url), 'utf8');
const hasPython = spawnSync('python3', ['--version']).status === 0;

/** Each step's name and Python script. */
const steps = workflow
  .split(/^ {6}- name: /m)
  .slice(1)
  .map((part) => {
    const name = part.split('\n')[0];
    const run = part.split(/^ {8}run: \|\n/m)[1] ?? '';
    return { name, script: run.replace(/^ {10}/gm, '') };
  });

const FAKE_SMTP = `import email.generator, io, os
class _Server:
    def __init__(self, *a, **k): pass
    def starttls(self, **k): pass
    def login(self, user, password): pass
    def send_message(self, msg):
        buf = io.BytesIO()
        email.generator.BytesGenerator(buf).flatten(msg, linesep="\\r\\n")
        open(os.environ["CAPTURE"], "wb").write(buf.getvalue())
    def __enter__(self): return self
    def __exit__(self, *a): pass
SMTP = SMTP_SSL = _Server
`;

/** Runs the steps after "Get the file" (the file is put in place) and "Sign in" (skipped). */
function send(file: Uint8Array, name: string, server = 'smtp.gmail.com:465') {
  const dir = mkdtempSync(join(tmpdir(), 'kindle-'));
  mkdirSync(join(dir, 'fake'));
  writeFileSync(join(dir, 'fake', 'smtplib.py'), FAKE_SMTP);
  writeFileSync(join(dir, 'file'), file);
  const env = { ...process.env, RUNNER_TEMP: dir, FILE_NAME: name, MAIL_SERVER: server, MAIL_FROM: 'me@example.com', MAIL_TO: 'me@kindle.com', MAIL_PASSWORD: 'x', CAPTURE: join(dir, 'email.eml') };
  const log: string[] = [];
  try {
    for (const step of steps.slice(1)) {
      if (step.name === 'Sign in to the email account') continue;
      writeFileSync(join(dir, 'step.py'), step.script);
      const r = spawnSync('python3', [join(dir, 'step.py')], { env: { ...env, PYTHONPATH: join(dir, 'fake') }, encoding: 'utf8' });
      log.push(`${step.name}: ${(r.stdout + r.stderr).trim()}`);
      if (r.status !== 0) return { failed: step.name, log };
    }
    return { failed: undefined, log, email: readFileSync(join(dir, 'email.eml'), 'latin1'), sent: new Uint8Array(readFileSync(join(dir, 'send'))) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const UID = 'urn:uuid:12345678-1234-4234-9234-123456789abc';
const FONT = new Uint8Array(3000).map((_, i) => (i < 4 ? [0, 1, 0, 0][i] : (i * 7) % 251));
const scramble = (data: Uint8Array, key: Uint8Array, n: number) => data.map((b, i) => (i < n ? b ^ key[i % key.length] : b));
const IDPF = new Uint8Array(createHash('sha1').update(UID).digest());

function epub(extra: Record<string, Uint8Array> = {}, manifest = '', scripted = true) {
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${UID}</dc:identifier><dc:title>T</dc:title><dc:language>en</dc:language></metadata>
<manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"${scripted ? ' properties="scripted"' : ''}/>${manifest}</manifest><spine><itemref idref="c1"/></spine></package>`;
  return zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8('<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'),
    'OEBPS/content.opf': strToU8(opf),
    'OEBPS/c1.xhtml': strToU8(`<html xmlns="http://www.w3.org/1999/xhtml"><head>${scripted ? '<script src="app.js"></script>' : ''}</head><body><p>Hello</p></body></html>`),
    ...extra,
  });
}
const encryption = (algorithm: string, uri: string) =>
  strToU8(`<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="${uri}"/></enc:CipherData></enc:EncryptedData></encryption>`);

describe.skipIf(!hasPython)('the Send to Kindle workflow', () => {
  it('sends a store book Kindle can take: fonts unscrambled, scripts out, a plain file name on one line', () => {
    const book = epub(
      { 'OEBPS/f.ttf': scramble(FONT, IDPF, 1040), 'OEBPS/app.js': strToU8('x()'), 'META-INF/encryption.xml': encryption('http://www.idpf.org/2008/embedding', 'OEBPS/f.ttf') },
      '<item id="f" href="f.ttf" media-type="font/ttf"/><item id="js" href="app.js" media-type="application/javascript"/>',
    );
    const r = send(book, 'Mira Holt - The Glass Abbey Cycle 02 - The Salt Choir (Second Edition)’s Notes.epub');
    expect(r.failed, r.log.join('\n')).toBeUndefined();
    const files = unzipSync(r.sent!);
    expect(Object.keys(files)[0]).toBe('mimetype');
    expect([...files['OEBPS/f.ttf']]).toEqual([...FONT]);
    expect(files['META-INF/encryption.xml']).toBeUndefined();
    expect(files['OEBPS/app.js']).toBeUndefined();
    expect(strFromU8(files['OEBPS/c1.xhtml'])).not.toContain('<script');
    const opf = strFromU8(files['OEBPS/content.opf']);
    expect(opf).not.toContain('app.js');
    expect(opf).not.toContain('scripted');
    // Not the long RFC 2231 form (filename*0*=…), which Amazon misreads.
    expect(r.email).toContain('Content-Disposition: attachment; filename="Mira Holt - The Glass Abbey Cycle 02 - The Salt.epub"\r\n');
    expect(r.email).toContain('name="Mira Holt - The Glass Abbey Cycle 02 - The Salt.epub"');
    expect(r.email).not.toContain('filename*');
  });

  it('gives names in other scripts a plain one, and leaves a book with nothing to fix as it is', () => {
    const book = epub({}, '', false);
    const r = send(book, 'カラーレシピ 上.epub');
    expect(r.failed, r.log.join('\n')).toBeUndefined();
    expect(r.email).toContain('filename="Book.epub"');
    expect([...r.sent!]).toEqual([...book]);
    const pdf = send(strToU8('%PDF-1.4\n%%EOF\n'), 'Notes (draft) é.pdf');
    expect(pdf.email).toContain('Content-Type: application/pdf; name="Notes draft e.pdf"');
  });

  it('stops at copy-protected books', () => {
    expect(send(epub({ 'META-INF/rights.xml': strToU8('<rights/>') }), 'a.epub').failed).toBe('Check for copy protection');
    const kobo = epub({ 'META-INF/encryption.xml': encryption('http://www.w3.org/2001/04/xmlenc#aes128-cbc', 'OEBPS/c1.xhtml') });
    expect(send(kobo, 'b.epub').failed).toBe('Check for copy protection');
  });

  it('stops at files too big to email, saying how big they may be', () => {
    const r = send(new Uint8Array(15 * 1024 * 1024).fill(65), 'Scans.pdf', 'smtp.mail.me.com:587');
    expect(r.failed).toBe('Check it fits in an email');
    expect(r.log.at(-1)).toContain('about 14.0 MB at most');
  });
});

// A file's contents as text or, when text cannot hold them, as its bytes (#9291, #9292): a project's binary files (a
// picture, a firmware) and the sources saved in another encoding than UTF-8 (Latin-1, as ISE and older editors write
// them) are no UTF-8, and their text written back as UTF-8 is another file. What keeps a
// file to put it back later (Undo and Redo, the versions) keeps its text when the text gives the same bytes, else its
// bytes. Isomorphic, no imports.
//   exactText(bytes) -> its text, or null when the text would not give the same bytes back (or it is a binary file)
//   bytesBeside(text, bytes) -> the bytes to keep beside a file's text as it was read, null when the text is enough
//   textOfBytes(bytes) -> its text as every store reads it: UTF-8, else one character a byte (Latin-1, as Windows writes it)
//   withoutMark(text) -> it without its byte order mark; keepMark(text, was) -> `text` with the one `was` has (#9761)
//   sameEncoding(text, was) -> { data, converted? }   what a store writes over a file: in the encoding it has (#9321, #9326)
//   exactly(data) -> its bytes: a merge's, an undo's or a restore's write, never in the encoding of the file it replaces
//   convertedLine(path, char)   what is said of a file that had to become UTF-8
//   sameBytes(a, b), isBytes(data)
//   readWhole(read), changedInRead(what), sameFiles(before, after): a project's files read, none changed meanwhile (#9931)

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });   // (a byte order mark kept: written back as it was)
// Windows-1252's characters of the bytes 80 to 9F (its five unused ones as themselves, so that every byte has a character
// of its own); Latin-1 has none there, and the two are the same everywhere else. (A table: TextDecoder's differs by runtime)
const HIGH = '\u20ac\x81\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\x8d\u017d\x8f\x90\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\x9d\u017e\u0178';
const CHAR = Uint16Array.from({ length: 256 }, (_, b) => (b >= 0x80 && b < 0xa0 ? HIGH.charCodeAt(b - 0x80) : b));
const HIGH_BYTE = new Map([...HIGH].map((c, i) => [c.charCodeAt(0), 0x80 + i]));

export const isBytes = data => data instanceof Uint8Array;
/** The bytes as the stores read them as text: UTF-8 (a byte order mark kept), else one character for each byte, so that
 *  none is lost and sameEncoding gives the bytes back. */
export function textOfBytes(bytes) {
  try { return strict.decode(bytes); } catch { /* another encoding */ }
  const codes = Uint16Array.from(bytes, b => CHAR[b]);
  let t = '';
  for (let i = 0; i < codes.length; i += 8192) t += String.fromCharCode(...codes.subarray(i, i + 8192));
  return t;
}

/** A text as a store gives it when it is read: its byte order mark, which is no character of it, left out; and `text` as it
 *  is written over the text `was`: the file's mark kept (#9761, difference 15). */
export const withoutMark = text => (typeof text === 'string' && text.startsWith('\ufeff') ? text.slice(1) : text);
export const keepMark = (text, was) => (typeof text === 'string' && was?.startsWith('\ufeff') && !text.startsWith('\ufeff') ? `\ufeff${text}` : text);

/** What a store writes for `text` over a file whose bytes are `was` (null: a new file): { data }: the text itself (UTF-8,
 *  with the byte order mark the file has), or, over a file that is not UTF-8, its bytes in the encoding the file has; the text, with `converted` its first
 *  character that encoding does not have, when it does not fit: the file becomes UTF-8. So it does when its bytes would be
 *  read back as UTF-8, as another text (the two characters \xc3 \xa3 alone, read as \xe3). */
export function sameEncoding(text, was) {
  if (typeof text !== 'string' || !was) return { data: text };
  try { strict.decode(was); return { data: keepMark(text, was[0] === 0xef && was[1] === 0xbb && was[2] === 0xbf ? '\ufeff' : '') }; } catch { /* another encoding */ }
  const windows = was.some(b => b >= 0x80 && b < 0xa0), data = new Uint8Array(text.length);   // (Latin-1 alone: no Windows character added)
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i), b = c < 0x80 || (c >= 0xa0 && c < 0x100) ? c : windows ? HIGH_BYTE.get(c) : undefined;
    if (b === undefined) return { data: text, converted: String.fromCodePoint(text.codePointAt(i)) };
    data[i] = b;
  }
  return { data: textOfBytes(data) === text ? data : text };
}

/** A text as its UTF-8 bytes, bytes as they are: written so whatever encoding the file it replaces has. */
export const exactly = data => (typeof data === 'string' ? new TextEncoder().encode(data) : data);

/** What is said of a file that had to become UTF-8. */
export const convertedLine = (path, char) => `${path}: saved in UTF-8 from now on: it was in Latin-1, which does not have '${char}'; its accents are kept.`;

/** The bytes as a text that gives them back: UTF-8 with no NUL, else null (a binary file, another encoding). */
export function exactText(bytes) {
  if (bytes.includes(0)) return null;
  try { return strict.decode(bytes); } catch { return null; }
}

export function sameBytes(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The bytes to keep beside the `text` a file was read as: null when writing the text gives them back; null too when
 *  they are another content's (the file changed between the two reads: the text is what was read). */
export function bytesBeside(text, bytes) {
  if (!isBytes(bytes) || exactText(bytes) === text) return null;
  const read = textOfBytes(bytes);
  return read === text || read === `\ufeff${text}` ? bytes : null;   // (a byte order mark, which a page's read leaves out)
}

/** A file of an import whose `text` (its `bytes` decoded) does not give the same bytes back (#9322): `bytes`, those to
 *  write in a folder; `binary`, no text can stand for it, in a storage that keeps text only (a text kind's file in
 *  another encoding has its text, with its accents, as the import gate says). null: its text is enough. */
export function importedBytes({ data, kind, text }) {
  const exact = exactText(data);
  return exact === text ? null : { bytes: data, binary: exact === null && kind === 'opaque' };
}

/** What a read of a project's files throws when the project changed under it (what: "src/a.vhd went away"): readWhole reads again. */
export const changedInRead = what => Object.assign(new Error(what), { changedInRead: true });

/** A project's files read with none of them changed meanwhile (#9931): read() run again, whole, when one was (it throws
 *  changedInRead), a few times, a little later each; then refused (409, `unsettled`), saying what changed. Any other error
 *  is thrown as it is: a file that is there and cannot be read is never left out. */
export async function readWhole(read, { tries = 8, wait = 25 } = {}) {
  for (let i = 1; ; i++) {
    try { return await read(); } catch (e) {
      if (!e?.changedInRead) throw e;
      if (i >= tries) throw Object.assign(new Error(`the project kept changing while it was read (${e.message}): try again`), { status: 409, unsettled: true });
    }
    await new Promise(ok => setTimeout(ok, wait * i));
  }
}

// (what a version does not read, ISE's project, and a firmware a build writes in its device's folder, <id>/build/<name>.hex:
// a build in progress never holds a version back)
const UNCOMPARED = /\.xise$|^[^/]+\/build\/[^/]+\.hex$/i;
/** Throws changedInRead when the project's files are not the same after a read as before it (path -> its stamp: its size and
 *  date): one gone, one more, one written. */
export function sameFiles(before, after) {
  const changed = [...new Set([...before.keys(), ...after.keys()])].find(f => !UNCOMPARED.test(f) && before.get(f) !== after.get(f));
  if (changed !== undefined) throw changedInRead(`${changed} ${!after.has(changed) ? 'went away' : before.has(changed) ? 'was written' : 'was added'}`);
}

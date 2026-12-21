// A file's contents as text or, when text cannot hold them, as its bytes (#9291, #9292): a project's binary files (a
// picture, a firmware) and the sources saved in another encoding than UTF-8 (Latin-1, as ISE and older editors write
// them) decode to a text with their bytes replaced (U+FFFD), and that text written back would destroy them. What keeps a
// file to put it back later (Undo and Redo, the versions) keeps its text when the text gives the same bytes, else its
// bytes. Isomorphic, no imports.
//   exactText(bytes) -> its text, or null when the text would not give the same bytes back (or it is a binary file)
//   bytesBeside(text, bytes) -> the bytes to keep beside a file's text as it was read, null when the text is enough
//   sameBytes(a, b), textOfBytes(bytes), isBytes(data)

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });   // (a byte order mark kept: written back as it was)
const loose = new TextDecoder('utf-8', { ignoreBOM: true });

export const isBytes = data => data instanceof Uint8Array;
/** The bytes as the stores read them as text: what is not UTF-8 replaced. */
export const textOfBytes = bytes => loose.decode(bytes);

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
 *  another encoding has its text, its bytes replaced, as the import gate says). null: its text is enough. */
export function importedBytes({ data, kind, text }) {
  const exact = exactText(data);
  return exact === text ? null : { bytes: data, binary: exact === null && kind === 'opaque' };
}

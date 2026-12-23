// A project's files as their bytes in git through GitHub's API (#10085, core/git-rest.js): a file's content is its text, or, where
// the project's storage keeps bytes (projects.bytes) and the file is no UTF-8 text (a picture, a source in Latin-1), a
// Uint8Array. What a commit sends of it, a clone and a pull take, and a merge reads and writes. Isomorphic.
import { DRAWING_RE } from './drawing-merge.js';
import { convertedLine, exactText, isBytes, sameEncoding, textOfBytes } from './file-bytes.js';
import { PROJECT_FILE } from './fold-name.js';
import { toBase64 } from './github-api.js';
import { kindOf } from './import-gate.js';

/** A project's changes since its last commit or pull, [{ path, state }]: its files' hashes now against its record's (m).
 *  unread: those that are there and cannot be read ({ path: why }), never taken as deleted (#10088). */
export function changesOf(m, now, unread = {}) {
  const files = [];
  for (const [p, sha] of Object.entries(now)) {
    const base = m.paths[p];
    if (!base) files.push({ path: p, state: 'new' });
    else if (base.local !== sha) files.push({ path: p, state: 'modified' });
  }
  for (const p of Object.keys(m.paths)) if (!(p in now) && !(p in unread)) files.push({ path: p, state: 'deleted' });
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** What is said of the files that cannot be read ({ path: why }): { warnings }, or {} with none. */
export const unreadLines = unread => (Object.keys(unread).length ? { warnings: Object.values(unread).map(why => `${why}: its changes are not known nor committed; its version on GitHub stays as it is`) } : {});

/** A file's content as a tree's entry takes it: its text, or the blob made of its bytes (post(body): GitHub's POST of one). */
export const blobEntry = async (data, post) => (isBytes(data) ? { sha: (await post({ content: toBase64(data), encoding: 'base64' })).sha } : { content: data });

/** The files the import gate let through, as the project takes them, { path: content }: `keeps`, a storage of bytes; else the
 *  text files only (a binary one is the repository's, left on GitHub). */
export function takenFiles(gated, keeps) {
  const files = {};
  for (const f of gated) {
    if (keeps && f.path !== PROJECT_FILE && exactText(f.data) !== f.text) files[f.path] = f.data;
    else if (typeof f.text === 'string') files[f.path] = f.text;
  }
  return files;
}

/** A file's content (its text, or its bytes) as the text a merge reads: a source in Latin-1 with its accents; null: none (a
 *  picture, any other binary file). */
export function mergeable(path, data) {
  if (!isBytes(data)) return data;
  const t = exactText(data) ?? (kindOf(path) === 'opaque' || data.includes(0) ? null : textOfBytes(data));
  return t !== null && DRAWING_RE.test(path) ? t.replace(/^\ufeff/, '') : t;
}

/** A merged text in the encoding the file has (`was`: its content), as an edit of it is saved; one that has to become UTF-8
 *  said in `lines`. */
export function encodedAs(path, text, was, lines) {
  if (!isBytes(was)) return text;
  const { data, converted } = sameEncoding(text, was);
  if (converted) lines.push(convertedLine(path, converted));
  return data;
}

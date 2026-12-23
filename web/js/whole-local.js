// The browser edition's project read with none of its files changed meanwhile (#9931, core/file-bytes.js readWhole; the server's:
// server/whole-read.js): for a version and a merge (web/js/merge-local.js), an export (#9937, web/js/api-local.js). A workspace
// folder's files may be changed by another program or tab meanwhile; the browser's own storage reads a project whole, one entry.
import { changedInRead, isBytes, readWhole, sameFiles } from '../../core/file-bytes.js';
import { PROJECT_FILE } from '../../core/fold-name.js';

/** A store's project whole: { json, files (path -> its text, as the store reads it), bytes (Map: path -> its bytes, of a
 *  file whose text may not give them back) }; read again when a file went away, came or was written meanwhile, then
 *  refused (409). skip(path): a file left out. exact: the bytes of a file with a byte order mark too, which its text leaves
 *  out. */
export function readStoreWhole(store, name, { skip = () => false, exact = false } = {}) {
  const folder = store.kind === 'folder';
  return readWhole(async () => {
    const before = folder ? await store.stamps(name) : null, p = await store.load(name, { fresh: true });
    const { json, text: described } = p, files = {}, bytes = new Map();
    // (all its characters ASCII's: its size in bytes the text's, but for a byte order mark)
    const marked = (k, t) => exact && !String(before.get(k)).startsWith(`${t.length}:`);
    for (const [k, t] of Object.entries(p.files)) {
      if (skip(k)) continue;
      files[k] = t;
      if (isBytes(t)) { bytes.set(k, t); continue; }
      // (the browser's own storage has no bytes: its text is the file)
      if (!folder || !(/[\0\x80-\uffff]/.test(t) || marked(k, t))) continue;
      const data = await store.readBinary(name, k);
      if (!data) throw changedInRead(`${k} went away`);
      bytes.set(k, data);
    }
    if (folder) {
      sameFiles(before, await store.stamps(name));
      if (await store.readText(name, PROJECT_FILE) !== described) throw changedInRead(`${PROJECT_FILE} was written`);
    }
    return { json, files, bytes };
  });
}

// What was dropped on a page (#8837, Import Project…'s Project: row, web/js/project-chooser.js): a folder's files read
// through its entries (a DataTransfer item's webkitGetAsEntry()), each given the path the folder picker would give it
// (webkitRelativePath, '<folder>/<path in it>'), or the files dropped.

/** A File given the path a folder picker would (webkitRelativePath: '<folder>/<path in it>'). */
function withPath(file, rel) {
  Object.defineProperty(file, 'webkitRelativePath', { value: rel, configurable: true });
  return file;
}

// a directory entry's entries, every one (readEntries gives them a batch at a time, until an empty one)
function readAll(dir) {
  const reader = dir.createReader(), out = [];
  return new Promise((resolve, reject) => {
    const next = () => reader.readEntries(batch => { if (!batch.length) return resolve(out); out.push(...batch); next(); }, reject);
    next();
  });
}
const fileOf = entry => new Promise((resolve, reject) => entry.file(resolve, reject));

/** The files of the entries dropped (a DataTransfer's items' webkitGetAsEntry(), read while the drop's event lasts):
 *  a folder among them, { folder: [its files, each with its path in it] }; else { files: [the files] }. */
export async function droppedEntries(entries) {
  const dir = entries.find(e => e?.isDirectory);
  if (!dir) return { files: await Promise.all(entries.filter(e => e?.isFile).map(fileOf)) };
  const folder = [];
  const walk = async (d, prefix) => {
    for (const e of await readAll(d)) {
      if (e.isDirectory) await walk(e, `${prefix}${e.name}/`);
      else if (e.isFile) folder.push(withPath(await fileOf(e), `${prefix}${e.name}`));
    }
  };
  await walk(dir, `${dir.name}/`);
  return { folder };
}

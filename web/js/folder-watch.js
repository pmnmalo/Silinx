// The browser edition's projects in a workspace folder, changed there by another program (an editor, git, a sync
// client, the MCP server): what the local server does with its watcher (server/project-watch.js, #2843) and its revisions
// (#4726, #5915), on the File System Access API, which tells nothing of a file's changes. The store (project-store.js
// folderStore) knows each file's text as Silinx last read or wrote it; what the disk holds and that text differ only by
// another program's change:
//   - told, whichever read finds it (the look every `interval` ms at a project a page listens to, or an operation's own
//     read), to the page that has it open, as the server's events: web/js/project-watch.js shows it, or asks;
//   - never written over: a write compares the disk with the text its writer knew first, and is refused (412) when it is
//     another.
// Silinx's own writes are in the store's texts at once, one operation at a time, so they are never told.
import { textOfBytes } from '../../core/file-bytes.js';
import { diffScans } from '../../core/scan-diff.js';
import { changedMeanwhile, textTag } from '../../core/text-tag.js';
import { foldsToProjectFile, PROJECT_FILE } from '../../core/fold-name.js';
import { mergeDescription } from '../../core/project-desc-merge.js';
import { migrateProject, parseDescription } from '../../core/project-json.js';

/** Whether a project's walk lists `path` (no hidden entry, no build/ at the top, not silinx.json: kept apart). */
export const listed = path => !path.split('/').some(p => p.startsWith('.')) && !/^build(\/|$)/.test(path) && !foldsToProjectFile(path);
// a text as a file gives it back (its byte order mark gone, a lone surrogate replaced)
export const textOf = bytes => textOfBytes(bytes).replace(/^\ufeff/, '');   // (one in Latin-1 with its accents, #9321)
export const fileText = async f => textOf(new Uint8Array(await f.arrayBuffer()));
const asRead = t => textOf(typeof t === 'string' ? new TextEncoder().encode(t) : t);
export const sameText = (a, b) => a === b || (a != null && b != null && asRead(a) === asRead(b));

// a project as the store knows it ({ files, text: silinx.json's }), for diffScans
const scanOf = p => new Map([...Object.entries(p.files).filter(([k]) => listed(k)), ...(p.text == null ? [] : [[PROJECT_FILE, p.text]])]);
/** What another program changed: the project as known (`was`, null: not read yet) and as just read. */
export const outsideChanges = (was, now) => (was ? diffScans(scanOf(was), scanOf(now), sameText) : []);
// the next look after SLOW times the last one's length at least (a big project's, #4775)
const SLOW = 4;

/** A folder store's changes by other programs. look(name): the project read again (what it finds told through tell);
 *  get(name): the project as known, { json, files, text }; fileAt(name, path): its entry on the disk, or null. */
export function folderWatch({ look, get, fileAt }) {
  const watched = new Map();   // name -> { listeners, timer }
  const tell = (name, changes) => {
    if (changes.length) for (const fn of [...(watched.get(name)?.listeners || [])]) fn(changes);
  };
  const textAt = async (name, path) => { const e = await fileAt(name, path); return e?.handle.kind === 'file' ? fileText(await e.handle.getFile()) : null; };
  /** A file's text on the disk now (null: none), another program's change of it known from here on, and told. */
  async function current(name, path) {
    const p = await get(name), was = p.files[path] ?? null, now = await textAt(name, path);
    if (listed(path) && !sameText(was, now)) {
      if (now === null) delete p.files[path]; else p.files[path] = now;
      tell(name, [{ path, kind: was === null ? 'created' : now === null ? 'deleted' : 'changed' }]);
    }
    return now;
  }
  return {
    tell, current,
    /** Before `text` is written to `path`: a 412, as the local server's (#5915), when the disk's is another than the one
     *  its writer knew (over; undefined: the one last read or written), but the very text to write. */
    async check(name, path, text, over) {
      if (!listed(path)) return;
      const known = over === undefined ? (await get(name)).files[path] ?? null : over, now = await current(name, path);
      if (!sameText(now, known) && !sameText(now, text)) throw Object.assign(new Error(changedMeanwhile(path, now, 'another')), { status: 412, tag: textTag(now) });
    },
    /** silinx.json changed on the disk since it was read: `json`, to write, merged into it, as the page's is (#4726), else
     *  null; one that is no JSON: refused, never written over. described(json): as the store reads one. */
    async theirJson(name, json, described) {
      const p = await get(name), now = await textAt(name, PROJECT_FILE);
      if (now === null || sameText(now, p.text)) return null;
      let theirs;
      try { theirs = parseDescription(now); } catch (e) { throw new Error(`${PROJECT_FILE} was changed outside Silinx and is not valid JSON (${e.message.replace(/\s+/g, ' ')}): not written over`, { cause: e }); }
      tell(name, [{ path: PROJECT_FILE, kind: 'changed' }]);
      return mergeDescription(migrateProject(p.json), json, described(theirs));
    },
    /** onChange([{ path, kind }]) for each change found -> the function that ends it. */
    watch(name, onChange, { interval = 500 } = {}) {
      let w = watched.get(name);
      if (!w) {
        w = { listeners: new Set(), timer: null };
        watched.set(name, w);
        const next = ms => { w.timer = setTimeout(async () => {
          const t0 = Date.now();
          // (the folder's permission gone, the project removed: a write says it)
          await look(name).catch(() => {});
          if (watched.get(name) === w) next(Math.max(interval, SLOW * (Date.now() - t0)));
        }, ms); w.timer.unref?.(); };
        next(interval);
      }
      w.listeners.add(onChange);
      return () => {
        w.listeners.delete(onChange);
        if (!w.listeners.size && watched.get(name) === w) { clearTimeout(w.timer); watched.delete(name); }
      };
    },
  };
}

/** The descriptions' revisions, as the local server's ETags (server/projects.js, #4726): a description sent marked with the
 *  revision of the one stored; a write over another refused, a 412 with the current one. */
export function revisions() {
  const tags = new WeakMap(), tagOf = json => textTag(JSON.stringify(json));
  const mark = (sent, stored) => { tags.set(sent, tagOf(stored)); return sent; };
  return {
    mark, of: sent => tags.get(sent),
    require(name, now, ifMatch) {
      if (!ifMatch || tagOf(now) === ifMatch) return;
      const project = mark(structuredClone(now), now);
      throw Object.assign(new Error(`the project '${name}' was changed meanwhile (by another tab or process)`), { status: 412, project, etag: tags.get(project) });
    },
  };
}

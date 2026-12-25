// A project's versions (#5740, phase 2 of #5743): snapshots of the whole project (its text files and its silinx.json),
// to go back to when something went wrong. Each one: its number, time, author, name (a version saved by hand: Save
// Version…), what made it (REASONS: a save, before a risky command, a restore) and its files, content-addressed: a
// text is kept once, by its SHA-256, however many versions hold it. Kept by a backend, the server's (a hidden folder of
// the project: server/versions.js) or the browser's (IndexedDB: web/js/versions-local.js):
//   backend: { readIndex(name) -> index | null (none) | anything else (damaged: its text when it is no JSON),
//              writeIndex(name, index), getText(name, hash) -> text | null, putText(name, hash, text),
//              dropText(name, hash), forget(name),
//              and, to rebuild a damaged index (#5908): listEntries(name) -> [entry] (each version's own object, written
//              before the index), putEntry(name, entry), dropEntry(name, id), setAside(name) -> where the damaged index
//              was put; optionally commit(name, { texts, entries, index, dropTexts, dropEntries }) (one transaction) }
//   index:   { version: 1, next (the next version's number), versions: [entry] (oldest first), sizes: { hash: bytes } }
//   entry:   { id, at (ISO), reason, label, author, of (a restore's version), json (silinx.json's hash), files ({ path:
//              hash }), changed: { added, changed, removed } (paths, against the version before), editor (true: saved at
//              a shared project's editor's request, #6933) }
// A project here is { json, files: { path: text }, bytes?: { path: Uint8Array }, left?: [path] } (#9292): a file whose
// text would not give its bytes back (a picture, a source in Latin-1: core/file-bytes.js) goes in `bytes`, kept as its
// bytes (getBytes(name, hash), else getText's; putText given them), in the entry's own `bytes` ({ path: hash }, {} when
// there are none: an entry of before has no `bytes`, its files of that kind not known); one too large to keep, or that
// could not be read whole, is named in `left`. A restore never writes nor removes a file that either side did not hold.
// Bounded (VERSION_LIMITS): the named versions kept; the others all for an hour, then one an hour for a day, one a day
// for a month, none older; at most `max` versions and `bytes` of texts, the oldest ones an editor asked for dropped first
// (named or not, #6933: an editor's never keep the store past its limits), then the oldest unnamed ones; the latest
// always kept. A save (`reason` save) is made at most once every `saveGap`, and none when nothing changed. Versions are
// not commits: local, automatic and cheap (a git commit is a deliberate one, pushed). The index is checked when read
// (#5908): an entry that cannot be read is left out, the others kept; a damaged index (not JSON, not an index) is set
// aside, never overwritten, and rebuilt from the versions' own objects and the entries that survive, said (`warning`);
// a version's number is never given again. Its changes are one at a time across processes too (`lock`: the local
// server's project lock, the browser's Web Locks). Isomorphic.
//   versionStore(backend) -> { save, list, read, forget, rename }
//   restorePlan(target, now, { path }) -> { write, remove, json }     what a restore writes (the project's own id, name,
//                                                                     origin and trust kept)
//   await restoreVersion(storage, versions, name, id, { path, author }) -> { written, removed, changes, json, version,
//                                                                     before }
//   autoVersions(save, { quiet }) -> changed(name)                    a save once the project is quiet
//   versionChanges(target, now) -> { files: [{ path, state }], json }    what differs between a version and now (#5741)
//   fileVersions(entries, path) -> [{ id, state }]                   the versions that changed one file (#6529)

import { isBytes, sameBytes, textOfBytes } from './file-bytes.js';
import { foldName, otherSpelling } from './fold-name.js';
import { respellFiles } from './case-renames.js';

// (file, binary: the largest file that is not text, and all of a version's, #9292: a few large ones would push the other
// versions out of `bytes`)
export const VERSION_LIMITS = Object.freeze({ max: 200, bytes: 64 << 20, file: 8 << 20, binary: 16 << 20, all: 3600e3, hourly: 86400e3, daily: 30 * 86400e3, saveGap: 10 * 60e3 });
/** What made a version, as the History says it. */
export const REASONS = Object.freeze({
  save: 'saved on its own', manual: 'saved by hand', 'before-merge': 'before Merge Contribution', 'before-remove': 'before Remove from Project',
  'before-delete': 'before Delete', 'before-convert': 'before a conversion', 'before-import': 'before an import',
  'before-git': 'before a git pull or merge', 'before-mode': 'before Change Mode', 'before-change': 'before Change… a device', 'before-function': 'before a function moved to the PL or back', 'before-migrate': 'before a document\'s new format', 'before-restore': 'before a restore', restore: 'restored',
  'before-regenerate': 'before an HDL file changed outside Silinx was made again from its drawing',
  'before-rename': 'before a signal renamed in the HDL sources and constraints',
  'before-bench': 'before a drawing moved to the bench, its HDL file changed outside Silinx removed',
});
const LABEL_MAX = 80, AUTHOR_MAX = 40;
// (silinx.json's fields that are the project's own: never taken from a version, #5740)
const OWN = ['id', 'origin', 'trusted', 'madeBy', 'name'];

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const encoded = data => (isBytes(data) ? data : new TextEncoder().encode(data));
const sha256 = async data => hex(await globalThis.crypto.subtle.digest('SHA-256', encoded(data)));
const bytesOf = data => encoded(data).length;
// a version's entry: its files, text or not ({ path: hash }), and every hash it holds
const allOf = v => ({ ...v?.files, ...v?.bytes });
const hashesOf = v => [v.json, ...Object.values(allOf(v))];
// a project's file on one side: its text, its bytes, or undefined
const contentOf = (side, p) => (Object.hasOwn(side.files, p) ? side.files[p] : side.bytes && Object.hasOwn(side.bytes, p) ? side.bytes[p] : undefined);
const sameContent = (a, b) => a === b || (isBytes(a) && isBytes(b) && sameBytes(a, b));
export const isHash = h => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);
const jsonText = json => { const { fileTree, ...pj } = json || {}; return `${JSON.stringify(pj, null, 2)}\n`; };   // eslint-disable-line no-unused-vars
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// a version's entry as read back (from a folder anyone may have changed): its shape checked
const plainObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const entryOk = v => plainObj(v) && typeof v.id === 'string' && /^[1-9]\d{0,8}$/.test(v.id) && isHash(v.json) && plainObj(v.files)
  && Object.values(v.files).every(isHash) && (v.bytes === undefined || (plainObj(v.bytes) && Object.values(v.bytes).every(isHash)))
  && (v.left === undefined || (Array.isArray(v.left) && v.left.every(p => typeof p === 'string'))) && !Number.isNaN(Date.parse(v.at)) && Object.hasOwn(REASONS, v.reason);
const byId = (a, b) => +a.id - +b.id;

/** An index as read back (`raw`: the backend's, null when there is none) with the versions' own objects (`objects`),
 *  checked (#5908): { index, damaged (why the index as a whole could not be read: set it aside), dropped (the ids of
 *  the entries left out), rebuilt (the versions taken from their objects), unrecorded (the versions with no object of
 *  their own yet: an index of before #5908's, written on its next change) }. Never loses a version that one of them
 *  holds whole; the next number is past every one seen (the damaged text's too), never given again. */
export function checkIndex(raw, objects = []) {
  const shape = plainObj(raw) && raw.version === 1 && Array.isArray(raw.versions);
  const damaged = raw == null ? null : !plainObj(raw) ? 'not JSON' : !shape ? 'not a versions\' index' : null;
  const listed = shape ? raw.versions : plainObj(raw) && Array.isArray(raw.versions) ? raw.versions : [];
  const good = new Map(), dropped = [];
  for (const v of listed) if (entryOk(v) && !good.has(v.id)) good.set(v.id, v); else dropped.push(plainObj(v) && typeof v.id === 'string' ? v.id.slice(0, 12) : '?');
  const rebuilt = [];
  for (const v of objects) if (entryOk(v) && !good.has(v.id)) { good.set(v.id, v); rebuilt.push(v.id); }
  // (the numbers seen: the entries', the objects', the damaged text's ids, its next)
  const seen = [...good.keys()].map(Number);
  if (typeof raw === 'string') for (const m of raw.matchAll(/"id"\s*:\s*"(\d{1,9})"/g)) seen.push(+m[1]);
  if (plainObj(raw) && Number.isInteger(raw.next)) seen.push(raw.next - 1);
  const versions = [...good.values()].sort(byId);
  const sizes = {};
  if (plainObj(raw?.sizes)) for (const [h, n] of Object.entries(raw.sizes)) if (isHash(h) && Number.isFinite(n) && n >= 0) sizes[h] = n;
  const recorded = new Set(objects.filter(entryOk).map(v => v.id));
  return { index: { version: 1, next: Math.max(0, ...seen) + 1, versions, sizes }, damaged, dropped: dropped.filter(id => !rebuilt.includes(id)), rebuilt,
    unrecorded: versions.filter(v => !recorded.has(v.id)) };
}

/** What a checked index's repairs say (#5908: the History's console, the MCP's version tools), or null. */
export function indexWarning(name, { damaged, dropped, rebuilt }, aside = null) {
  if (!damaged && !dropped.length && !rebuilt.length) return null;
  const kept = `${rebuilt.length} version(s) taken from their own records`;
  if (damaged) return `the versions' index of '${name}' was damaged (${damaged}): ${aside ? `set aside as ${aside} and ` : ''}rebuilt, ${kept}; no version that could be read is lost`;
  const parts = [];
  if (dropped.length) parts.push(`${dropped.length} entry(ies) that could not be read left out (${dropped.join(', ')})`);
  if (rebuilt.length) parts.push(`${kept}`);
  return `the versions' index of '${name}' was repaired: ${parts.join('; ')}; the others kept`;
}

// the paths a version changed against the one before
function changesOf(prev, files) {
  const was = allOf(prev);
  return {
    added: Object.keys(files).filter(p => !Object.hasOwn(was, p)).sort(),
    changed: Object.keys(files).filter(p => Object.hasOwn(was, p) && was[p] !== files[p]).sort(),
    removed: Object.keys(was).filter(p => !Object.hasOwn(files, p)).sort(),
  };
}

/** The versions kept (oldest first) by the limits at `now`: { keep, drop } (entries). */
export function pruneVersions(versions, limits = VERSION_LIMITS, now = Date.now(), sizes = {}) {
  const latest = versions.at(-1);
  const keep = new Set();
  const seen = new Set();
  for (const v of [...versions].reverse()) {
    const age = now - Date.parse(v.at);
    if (v === latest || v.label || age < limits.all) { keep.add(v); continue; }
    const bucket = age < limits.hourly ? `h${Math.floor(Date.parse(v.at) / 3600e3)}` : age < limits.daily ? `d${Math.floor(Date.parse(v.at) / 86400e3)}` : null;
    if (bucket && !seen.has(bucket)) { seen.add(bucket); keep.add(v); }
  }
  let kept = versions.filter(v => keep.has(v));
  const bytes = list => { const hs = new Set(list.flatMap(hashesOf)); let n = 0; for (const h of hs) n += sizes[h] || 0; return n; };
  // (over the count or the bytes: the oldest an editor asked for dropped first (#6933), then the oldest unnamed ones,
  // never the latest)
  while (kept.length > limits.max || bytes(kept) > limits.bytes) {
    let i = kept.findIndex(v => v.editor === true && v !== latest);
    if (i < 0) i = kept.findIndex(v => !v.label && v !== latest);
    if (i < 0) break;
    kept.splice(i, 1);
  }
  return { keep: kept, drop: versions.filter(v => !kept.includes(v)) };
}

/** A project's versions on a backend. */
export function versionStore(backend, { limits = VERSION_LIMITS, lock = null } = {}) {
  const chains = new Map();   // (one change of a project's versions at a time: this process's, or every process's by `lock`)
  const serial = lock || ((name, fn) => { const r = (chains.get(name) || Promise.resolve()).then(fn, fn); chains.set(name, r.catch(() => {})); return r; });
  const check = async name => checkIndex(await backend.readIndex(name), backend.listEntries ? await backend.listEntries(name) : []);
  const index = async name => (await check(name)).index;
  // (to change it: a damaged index set aside first, never written over; what was repaired said once, by the change)
  const indexForWrite = async name => {
    const c = await check(name);
    const aside = (c.damaged || c.dropped.length) && backend.setAside ? await backend.setAside(name) : null;
    return { ix: c.index, warning: indexWarning(name, c, aside), unrecorded: backend.putEntry ? c.unrecorded : [] };
  };
  // (the texts, the version's own object, then the index, then what was dropped: one transaction where the backend has it)
  const commit = async (name, ops) => {
    if (backend.commit) return backend.commit(name, ops);
    for (const [h, t] of ops.texts) await backend.putText(name, h, t);
    for (const e of ops.entries) await backend.putEntry?.(name, e);
    await backend.writeIndex(name, ops.index);
    for (const id of ops.dropEntries) await backend.dropEntry?.(name, id);
    for (const h of ops.dropTexts) await backend.dropText(name, h);
  };
  const row = v => ({ id: v.id, at: v.at, reason: v.reason, label: v.label || '', author: v.author || '', ...(v.of ? { of: v.of } : {}), files: Object.keys(allOf(v)).length, changed: v.changed, ...(v.left?.length ? { left: v.left } : {}) });

  // a project as a version keeps it: its files that are not text, the smallest first, within `limits`, the others in `left`
  const held = ({ bytes = {}, left = [], ...project }) => {
    const kept = {}, out = [...left];
    let total = 0;
    for (const [p, b] of Object.entries(bytes).sort(([p, a], [q, b]) => a.length - b.length || (p < q ? -1 : 1))) {
      if (b.length > (limits.file ?? VERSION_LIMITS.file) || total + b.length > (limits.binary ?? VERSION_LIMITS.binary)) { out.push(p); continue; }
      kept[p] = b; total += b.length;
    }
    return { ...project, bytes: kept, left: [...new Set(out)].sort() };
  };

  /** A version of `project` ({ json, files, bytes?, left? }): { version (its row), saved } (saved false: the latest one
   *  holds it already, or a save made too soon after the last version). editor: saved at a shared project's editor's
   *  request (#6933: dropped first when over the limits). */
  function save(name, project, { reason = 'manual', label = '', author = '', of = null, editor = false, at = Date.now() } = {}) {
    if (!Object.hasOwn(REASONS, reason)) throw fail(`reason: one of ${Object.keys(REASONS).join(', ')}`);
    return serial(name, async () => {
      const { ix, warning, unrecorded } = await indexForWrite(name);
      // (no version saved: a repaired index, the versions' objects not written yet, written all the same)
      const said = async r => {
        if (!r.saved && (warning || unrecorded.length)) await commit(name, { texts: [], entries: unrecorded, index: ix, dropEntries: [], dropTexts: [] });
        return warning ? { ...r, warning } : r;
      };
      const latest = ix.versions.at(-1);
      const name1 = clean(label, LABEL_MAX);
      if (reason === 'save' && latest && at - Date.parse(latest.at) < limits.saveGap) return said({ version: row(latest), saved: false });
      const texts = new Map([[await sha256(jsonText(project.json)), jsonText(project.json)]]);
      const json = [...texts.keys()][0];
      const files = {};
      for (const p of Object.keys(project.files).sort()) { const t = String(project.files[p]); const h = await sha256(t); files[p] = h; texts.set(h, t); }
      const of1 = held(project), left = of1.left, bytes = {};
      for (const p of Object.keys(of1.bytes).sort()) { const h = await sha256(of1.bytes[p]); bytes[p] = h; if (!texts.has(h)) texts.set(h, of1.bytes[p]); }
      const same = latest && latest.json === json && JSON.stringify([latest.files, latest.bytes ?? {}, latest.left ?? []]) === JSON.stringify([files, bytes, left]);
      if (same && !name1 && reason !== 'restore') return said({ version: row(latest), saved: false });
      const known = new Set(ix.versions.flatMap(hashesOf));
      const put = [];
      for (const [h, t] of texts) if (!known.has(h)) { put.push([h, t]); ix.sizes[h] = bytesOf(t); }
      const entry = { id: String(ix.next++), at: new Date(at).toISOString(), reason, label: name1, author: clean(author, AUTHOR_MAX), ...(of ? { of: String(of) } : {}), json, files, bytes, ...(left.length ? { left } : {}), changed: changesOf(latest, { ...files, ...bytes }), ...(editor === true ? { editor: true } : {}) };
      ix.versions.push(entry);
      const { keep, drop } = pruneVersions(ix.versions, limits, at, ix.sizes);
      const used = new Set(keep.flatMap(hashesOf));
      // (only the texts the index knew the size of: those a damaged index's versions held are kept, never swept)
      const gone = Object.keys(ix.sizes).filter(h => !used.has(h));
      ix.versions = keep;
      for (const h of gone) delete ix.sizes[h];
      const kept = new Set(keep.map(v => v.id));
      await commit(name, { texts: put, entries: [...unrecorded.filter(v => kept.has(v.id)), entry], index: ix, dropEntries: drop.map(v => v.id), dropTexts: gone });
      return said({ version: row(entry), saved: true });
    });
  }
  return {
    save, held,
    /** The versions, newest first (their rows: no texts); with `path`, those that changed that file (#6529), each row's
     *  `state` what the version did to it (added, changed, removed). */
    async list(name, { path = null } = {}) {
      const vs = (await index(name)).versions;
      if (path === null) return vs.map(row).reverse();
      const byId = new Map(vs.map(v => [v.id, v]));
      return fileVersions(vs, path).map(({ id, state }) => ({ ...row(byId.get(id)), state })).reverse();
    },
    /** What a repair of the index would say (#5908: the History and list_versions say it), or null: read only. */
    warning: async name => indexWarning(name, await check(name)),
    /** A version's project: { version (its row), json, files, bytes? (none: an entry of before, #9292), left? }; an Error (404) for one not kept. */
    async read(name, id) {
      const v = (await index(name)).versions.find(x => x.id === String(id));
      if (!v) throw fail(`no version ${id} of '${name}' (versions list: the versions kept)`, 404);
      const some = t => { if (typeof t !== 'string' && !isBytes(t)) throw fail(`version ${id} of '${name}': its texts are missing`, 500); return t; };
      const text = async h => { const t = some(await backend.getText(name, h)); return isBytes(t) ? textOfBytes(t) : t; };
      const raw = async h => encoded(some(await (backend.getBytes ?? backend.getText)(name, h)));
      const files = {};
      for (const [p, h] of Object.entries(v.files)) files[p] = await text(h);
      const bytes = v.bytes && {};
      for (const [p, h] of Object.entries(v.bytes ?? {})) bytes[p] = await raw(h);
      return { version: row(v), json: JSON.parse(await text(v.json)), files, ...(bytes ? { bytes } : {}), ...(v.left?.length ? { left: v.left } : {}) };
    },
    forget: name => serial(name, () => backend.forget(name)),
    /** The versions given to the project's new name (a backend that has it: the browser edition's), after a change of them
     *  under way. */
    rename: (from, to) => serial(from, async () => backend.rename(from, to)),
  };
}

/** A version read, as the page and the routes take it: its files that are not text by their paths only (`binary`). */
export const versionView = ({ bytes = {}, ...v }) => ({ ...v, ...(Object.keys(bytes).length ? { binary: Object.keys(bytes).sort() } : {}) });

// whether a file is one that `target` or `now` does not hold (#9292): too large, not read whole, or, in a version of before
// #9292, not text, or listed by its silinx.json and not among its files (left out without a word)
function unheld(target, now) {
  const left = new Set([...(target.left ?? []), ...(now.left ?? [])].map(foldName));
  const listed = target.bytes ? [] : (target.json?.files ?? []).map(f => f?.path).filter(p => typeof p === 'string');
  for (const p of [...listed, ...(target.bytes ? [] : Object.keys(now.bytes ?? {}))]) if (contentOf(target, p) === undefined && !otherSpelling(p, Object.keys(target.files))) left.add(foldName(p));
  return p => left.has(foldName(p));
}

/** What restoring `target` ({ json, files, bytes?, left? }) writes into the project `now` (the same): { write ({ path:
 *  text or bytes }), remove ([path]: the project's files the version has not), json (silinx.json, null: as it is), left?
 *  ([path]: the files that one of the two does not hold, #9292: neither written nor removed) }; with `path`, that file only (and its entry in silinx.json's files). silinx.json's own fields (OWN) are the
 *  project's, never the version's (a restore never trusts a project again). */
export function restorePlan(target, now, { path = null } = {}) {
  const write = {}, remove = [], left = [], out = unheld(target, now), mine = Object.keys(allOf(now));
  const { fileTree, ...base } = now.json;   // eslint-disable-line no-unused-vars
  const own = json => { const out = { ...json }; for (const k of OWN) { if (now.json[k] !== undefined) out[k] = now.json[k]; else delete out[k]; } return out; };
  let json;
  if (path === null) {
    for (const p of Object.keys(allOf(target))) if (out(p)) left.push(p); else if (!sameContent(contentOf(now, p), contentOf(target, p))) write[p] = contentOf(target, p);
    for (const p of mine) if (contentOf(target, p) === undefined) (out(p) ? left : remove).push(p);
    left.push(...(now.left ?? []), ...(target.left ?? []));
    json = own(target.json);
    // (a file left where it is: its entry in silinx.json's files too)
    const kept = (base.files ?? []).filter(f => out(f?.path ?? '') && contentOf(target, f.path) === undefined && !(json.files ?? []).some(x => x?.path === f.path));
    if (kept.length) json.files = [...(json.files ?? []), ...kept];
  } else {
    if (out(path)) throw fail(`'${path}' is not restored: ${(now.left ?? []).some(p => foldName(p) === foldName(path)) ? 'the file there now is too large for a version to keep, and would be lost' : 'the version does not hold it'}`, 409);
    const had = contentOf(target, path) !== undefined, has = contentOf(now, path) !== undefined;
    if (!had && !has) throw fail(`'${path}' is in neither the version nor the project`, 404);
    if (had && !sameContent(contentOf(now, path), contentOf(target, path))) write[path] = contentOf(target, path);
    if (!had) remove.push(path);
    // (the project has it in another case, a name the version has not: that file, renamed back, #9290)
    const twin = had ? otherSpelling(path, mine) : null, respelt = twin && contentOf(target, twin) === undefined ? twin : null;
    if (respelt) remove.push(respelt);
    // (its entry in silinx.json's files: the version's, in its place, added, or taken out)
    const cur = (base.files || []).filter(f => !respelt || f?.path !== respelt), entry = (target.json.files || []).find(f => f?.path === path);
    const files = !entry ? cur.filter(f => f?.path !== path) : cur.some(f => f?.path === path) ? cur.map(f => (f?.path === path ? entry : f)) : [...cur, entry];
    json = { ...base, files };
  }
  return { write, remove: remove.sort(), json: JSON.stringify(json) === JSON.stringify(base) ? null : json, ...(left.length ? { left: [...new Set(left)].sort() } : {}) };
}

// whether two reads of a project hold the same (#9324)
const sameProject = (a, b) => {
  const x = allOf(a), y = allOf(b), names = Object.keys(x);
  return names.length === Object.keys(y).length && names.every(p => Object.hasOwn(y, p) && sameContent(x[p], y[p])) && jsonText(a.json) === jsonText(b.json);
};
const TRIES = 5;

/** A version restored (the whole project, or one file: `path`) on a storage (core/merge-apply.js's: read, write, remove, rename,
 *  saveJson, regenerate, locked?): the project as it was kept first (a version 'before-restore', so that a restore can
 *  be undone), then written, the drawings' HDL made again, and kept as a version of its own ('restore', `of` the
 *  version). { written, removed, left? (the files kept as they are: one side does not hold them, #9292), json (silinx.json written), version (the new one's row), before (the one before's row)
 *  }; nothing written when the project is the version already. The project read, kept and written under its lock (#9324):
 *  another writer's write comes before, and is in the version kept, or after, and stays; on a storage with no lock (the
 *  browser's), read again before it is written, and begun again when it changed. */
export function restoreVersion(storage, versions, name, id, opts = {}) {
  const run = () => restoreLocked(storage, versions, name, id, opts);
  return storage.locked ? storage.locked(name, run) : run();
}
async function restoreLocked(storage, versions, name, id, { path = null, author = '' }) {
  const target = await versions.read(name, id);
  const read = async () => versions.held(await storage.read(name));   // (what the version before it will hold: nothing else written over, #9292)
  let now = await read(), plan, before;
  for (let k = 1; ; k++) {
    plan = restorePlan(target, now, { path });
    if (!Object.keys(plan.write).length && !plan.remove.length && !plan.json) break;
    before = (await versions.save(name, now, { reason: 'before-restore', author })).version;
    if (storage.locked) break;
    const again = await read();
    if (sameProject(now, again)) break;
    if (k === TRIES) throw fail(`project '${name}': not restored: it is being changed by another window or tool; restore again once it is done`, 409);
    now = again;
  }
  const left = plan.left ? { left: plan.left } : {};
  if (!Object.keys(plan.write).length && !plan.remove.length && !plan.json) return { written: [], removed: [], changes: [], json: false, version: null, before: null, ...left };
  // (a file whose name's case alone changed since: renamed back, #9290)
  const done = await respellFiles(storage, name, { paths: Object.keys(allOf(now)), write: plan.write, remove: plan.remove });
  for (const p of done.remove) await storage.remove(name, p);
  for (const [p, t] of Object.entries(done.write)) await storage.write(name, p, t);
  if (plan.json) await storage.saveJson(name, plan.json);
  const { DRAWING_RE } = await import('./drawing-merge.js');
  // (every file the restore touched, as a page reads them again, #9255: a file renamed, silinx.json, a drawing's HDL made
  // again among them, which `written` and `removed` do not say)
  const touched = new Map([...done.moves.map(m => [m.from, 'deleted']), ...done.remove.map(p => [p, 'deleted']), ...done.moves.map(m => [m.to, 'changed']), ...Object.keys(done.write).map(p => [p, 'changed']), ...(plan.json ? [['silinx.json', 'changed']] : [])]);
  for (const p of Object.keys(done.write)) {
    const made = DRAWING_RE.test(p) ? await storage.regenerate?.(name, p) : null;
    if (made?.removed) touched.set(made.removed, 'deleted');
    if (made?.written) touched.set(made.written, 'changed');
  }
  const after = (await versions.save(name, await storage.read(name), { reason: 'restore', author, of: id })).version;
  return { written: Object.keys(done.write).sort(), removed: done.remove, changes: [...touched].map(([path, kind]) => ({ path, kind })), json: !!plan.json, version: after, before, ...left };
}

/** A version saved once a project is quiet (`quiet` ms with no change; save(name) makes it, its `saveGap` the most
 *  often): changed(name) after each change. One refused because the project kept changing while it was read (#9931) is
 *  tried again, twice as long after each time, an hour at most, with nothing said; any other error, at the next change. */
export function autoVersions(save, { quiet = 20e3 } = {}) {
  const timers = new Map();
  let stopped = false;
  const later = (name, wait) => {
    clearTimeout(timers.get(name));
    const t = setTimeout(() => {
      timers.delete(name);
      Promise.resolve().then(() => save(name)).catch(e => { if (e?.unsettled && !stopped && !timers.has(name)) later(name, Math.min(wait * 2, 3600e3)); });
    }, wait);
    t.unref?.();
    timers.set(name, t);
  };
  const changed = name => { stopped = false; later(name, quiet); };
  changed.cancel = () => { stopped = true; for (const t of timers.values()) clearTimeout(t); timers.clear(); };
  return changed;
}

/** What differs between a version (`target`: { json, files, bytes?, left? }) and the project now (`now`): { files: [{ path,
 *  state, binary? (true: not a text) }] (by path: 'changed', 'removed' since the version, 'added' since; none that one of
 *  the two does not hold, #9292), json (silinx.json differs, its own fields aside) }. */
export function versionChanges(target, now) {
  const files = [], out = unheld(target, now);
  for (const p of new Set([...Object.keys(allOf(target)), ...Object.keys(allOf(now))])) {
    const was = contentOf(target, p), is = contentOf(now, p);
    if (out(p) || sameContent(was, is)) continue;
    files.push({ path: p, state: is === undefined ? 'removed' : was === undefined ? 'added' : 'changed', ...(isBytes(was) || isBytes(is) ? { binary: true } : {}) });
  }
  return { files: files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)), json: !!restorePlan(target, now).json };
}

/** The versions (`entries`, oldest first) that changed the file `path` (#6529: a source's Versions… on its Design row,
 *  the MCP's versions list with path), oldest first: [{ id, state }] (state: 'added', 'changed' or 'removed', against the
 *  version kept before it). By the versions' own hashes, not their `changed` lists, which name versions since thinned
 *  out: the first version kept that holds the file counts as adding it. */
export function fileVersions(entries, path) {
  const out = [];
  let was;   // (its hash in the version before: undefined, none kept yet; null, not in it)
  for (const v of entries) {
    const all = allOf(v), is = Object.hasOwn(all, path) ? all[path] : null;
    if (is !== null && (was === undefined || was === null)) out.push({ id: v.id, state: 'added' });
    else if (is !== null && is !== was) out.push({ id: v.id, state: 'changed' });
    else if (is === null && was) out.push({ id: v.id, state: 'removed' });
    was = is;
  }
  return out;
}

/** A version's line, as the History and the MCP say it: "12  2026-11-26 17:40  Ana  saved by hand: before the lab". */
export function versionLine(v) {
  const what = v.reason === 'restore' ? `restored version ${v.of}` : REASONS[v.reason];
  const c = v.changed ? [['+', v.changed.added], ['~', v.changed.changed], ['-', v.changed.removed]].filter(([, l]) => l?.length).map(([s, l]) => `${s}${l.length}`).join(' ') : '';
  return `${v.id}  ${v.at.slice(0, 16).replace('T', ' ')}${v.author ? `  ${v.author}` : ''}  ${what}${v.label ? `: ${v.label}` : ''}${c ? `  (${c})` : ''}${v.left?.length ? `  (not kept: ${v.left.join(', ')})` : ''}`;
}

/** What saving or restoring a version says of the files it does not hold (#9292), or null: `did` 'saved' or 'restored'. */
export function leftWarning({ id, left }, did = 'saved') {
  if (!left?.length) return null;
  return did === 'saved' ? `version ${id} does not keep ${left.join(', ')} (too large): a restore of it changes nothing there` : `not restored, left as in the project now: ${left.join(', ')} (not kept in version ${id}, or too large to keep before the restore)`;
}

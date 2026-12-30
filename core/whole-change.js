// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A command of several writes made as one change (#11544: Rename Module's, core/rename-module.js; #11608, #11619: a module's
// moves and copies between the project's places, core/library-moves.js, core/module-moves.js; #11672: Implement in…,
// core/implement-in-apply.js, and Remove with local copies, core/remove-copied.js; #11711: Convert to Schematic, core/hdl-to-sch.js; #11712: a device's rename, core/device-rename.js): worked out first on a copy
// of the project in memory, then written at once by the project's place (the local server, server/change-note.js; the browser
// edition, web/js/project-store.js), which notes it before its first step and removes the note after its last. A stop in
// between (the server's, the browser's) leaves the note, and the change is finished, or taken back, the next time the
// project opens. The page asks for it in one request: a tab closed meanwhile stops nothing.
//   A change: { op: 'module', from, to } (a module's rename) or { op: 'move', from, to } (the module `from` moved to the
//     place `to`, core/module-places.js, a device's id, 'bench' or 'lib'; with no file moved, copied there, named <from>_<to>) or { op: 'implement',
//     from, to } (a chip of the module `from` on the bench implemented in the device `to`) or { op: 'remove', from, to: 'lib' } (the
//     Library modules `from`, 'a, b', removed, a local copy at each place that used them) or { op: 'convert', from, to } (the module `from` made the
//     schematic `to`, its path) or { op: 'device', from, to } (the devices `from`, 'a, b', named `to`, 'c, d') or { op: 'file', from, to } (a file's
//     rename, core/file-rename.js: that file alone moved, no other made nor removed) or { op: 'folder', from, to } (that folder
//     alone moved, neither place in the other) or { op: 'off', from, to: 'bench' } (the devices
//     from deleted from the bench; drops: their folders put in the trash, last) or { op: 'copy', from, to } (the devices from, as many as to,
//     copied: files made in the folders of to) or { op: 'change', from, to } (the device `from` made another
//     board or chip, core/device-change-apply.js, named `to` now, its own name or its new board's), with
//     { folders: [[from, to]], moves: [[from, to]], writes: [{ path, was, text }], removes: [{ path, was }], left: [{ path, lang, role }], aside: [path],
//     roles: { path: role }, settings: { key: { was, now } } }: the files moved, then the texts written at their new paths (`was`: before it, null:
//     a new file), the files removed, the sources out of the project's list with their files kept, the other files put out of the project (its `excluded`), the new sources' roles that are not their paths' own, and the description's fields
//     set besides what the moves do to it. `folders`: the devices' folders moved, whole, before all the rest, whose paths are the ones after it. Isomorphic.
import { allOrNothing } from './take-back.js';
import { BENCH_PATH } from './bench-doc.js';
import { changeFinished, changeTakenBack, changeUnsettled } from './change-note.js';
import { declares, deleteEntries, registerWritten, renameEntries } from './project-entries.js';
import { hdlLangOf, isConstraintsFile } from './file-kinds.js';
import { normalizePath } from './import-gate.js';
import { foldsToProjectFile } from './fold-name.js';
import { placeOfFile } from './module-places.js';
import { sourcesOf } from './project-read.js';
import { withoutMark } from './file-bytes.js';
import { textTag } from './text-tag.js';
import { renameModuleInCircuit, renameModuleInSchematic, renameModuleInSource } from './rename.js';

// a path once the folders `folders` are moved, and one of after as it was before
const under = (p, dir) => p.startsWith(`${dir}/`);
const folded = (folders, p) => folders.reduce((g, [a, b]) => (under(g, a) ? b + g.slice(a.length) : g), p);
const unfolded = (folders, p) => folders.reduceRight((g, [a, b]) => (under(g, b) ? a + g.slice(b.length) : g), p);
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x));
// (a description's own copy, its symbols, what is read with it, kept)
const copyOf = pj => Object.assign(structuredClone(pj), Object.fromEntries(Object.getOwnPropertySymbols(pj).map(s => [s, pj[s]])));
/** The most a change noted holds, in characters of its JSON: a larger one is made step by step, not noted (a request's limit). */
const MOST = 8_000_000;
const fitsNote = change => !!readChange(change) && JSON.stringify(change).length <= MOST;

/** `fn(store)` run on a copy in memory of the project `name` of the store `P`, nothing of it written: { result, change }. */
export async function plannedChange(P, name, what, fn) {
  const { fileTree, ...first } = await P.readProject(name);   // eslint-disable-line no-unused-vars
  // auto: the description as the moves and the writes alone leave it; now: with what fn sets in it
  const auto = copyOf(first), now = copyOf(first), tree = new Map((await P.fileTree(name)).map(f => [f, f])), texts = new Map(), gone = [], moves = [], folders = [], drops = [];
  let sources = null;
  const both = fn_ => { fn_(auto); fn_(now); };
  // (each file's text as it was first read, what the change is worked out from: one changed meanwhile is found by applyChange)
  const seen = new Map();
  const had = async path => { if (!seen.has(path)) { const t = await P.readFile(name, path); if (!seen.has(path)) seen.set(path, t); } return seen.get(path); };
  const read = async path => (texts.has(path) ? texts.get(path) : tree.get(path) ? had(tree.get(path)) : Promise.reject(Object.assign(new Error(`file '${path}' not found`), { status: 404 })));
  const store = {
    ...P,
    commitChange: undefined,   // (a command inside this one is part of it)
    readProject: async () => ({ ...copyOf(now), fileTree: [...tree.keys()].sort() }),
    fileTree: async () => [...tree.keys()].sort(),
    // (the sources read at once the first time, not a request each)
    readSources: async () => {
      sources ??= P.readSources(name).then(l => { for (const f of l) if (!f.missing && !seen.has(f.path)) seen.set(f.path, f.text); });
      await sources;
      return sourcesOf(now.files ?? [], f => read(f));
    },
    readFile: (n, path) => read(path),
    readFileBytes: async (n, path) => (texts.has(path) || !tree.get(path) ? null : P.readFileBytes?.(name, tree.get(path)) ?? null),
    writeFile: async (n, path, text) => { if (!tree.has(path)) tree.set(path, null); texts.set(path, text); both(pj => registerWritten(pj, path)); return { ok: true }; },
    renameFile: async (n, from, to) => {
      const go = (a, b) => { tree.set(b, tree.get(a)); tree.delete(a); if (texts.has(a)) { texts.set(b, texts.get(a)); texts.delete(a); } };
      const inside = tree.has(from) ? [] : [...tree.keys()].filter(f => under(f, from));
      if (inside.length) {
        if (from.toLowerCase() !== to.toLowerCase() && [...tree.keys()].some(f => under(f.toLowerCase(), to.toLowerCase()))) throw Object.assign(new Error(`'${to}' already exists`), { status: 409 });
        for (const f of inside) go(f, to + f.slice(from.length));
        folders.push([from, to]);
      } else if (tree.has(from)) go(from, to); else throw Object.assign(new Error(`file '${from}' not found`), { status: 404 });
      both(pj => renameEntries(pj, from, to));
      return { ok: true };
    },
    deleteFile: async (n, path) => {
      const inside = tree.has(path) ? [] : [...tree.keys()].filter(f => under(f, path));
      if (inside.length) { drops.push(path); for (const f of inside) { tree.delete(f); texts.delete(f); } both(pj => deleteEntries(pj, path)); return { ok: true }; }
      if (tree.get(path)) gone.push(tree.get(path));
      tree.delete(path); texts.delete(path); both(pj => deleteEntries(pj, path)); return { ok: true };
    },
    updateProject: async (n, change) => { const next = await change(copyOf(now)) ?? now; if (next !== now) { for (const k of Object.keys(now)) delete now[k]; Object.assign(now, next); } return copyOf(now); },
  };
  const result = await fn(store), writes = [], removes = [];
  for (const [path, was] of tree) if (was && folded(folders, was) !== path) moves.push([folded(folders, was), path]);
  for (const [path, text] of texts) {
    const was = tree.get(path) ? await had(tree.get(path)) : null;
    if (was !== text) writes.push({ path, was, text });
  }
  for (const path of gone) removes.push({ path: folded(folders, path), was: await had(path) });
  // (the sources taken out of the project's list, their files kept: said apart, not the whole list, which another program may add to)
  const listed = new Set((now.files ?? []).map(f => f.path)), left = (auto.files ?? []).filter(f => tree.has(f.path) && !listed.has(f.path));
  if (left.length) auto.files = auto.files.filter(f => !left.includes(f));
  const out = new Set(auto.excluded ?? []), aside = (now.excluded ?? []).filter(f => !out.has(f) && tree.has(f));
  if (aside.length) auto.excluded = [...(auto.excluded ?? []), ...aside];
  for (const pj of [auto, now]) if (!pj.excluded?.length) delete pj.excluded;   // (none, said either way)
  // (a new source's role other than its path's: a simulation's module converted, its files the simulation's too)
  const roles = {};
  for (const f of now.files ?? []) { const a = auto.files?.find(x => x.path === f.path); if (a && a.role !== f.role && tree.get(f.path) === null) a.role = roles[f.path] = f.role; }
  const settings = {};
  for (const k of new Set([...Object.keys(auto), ...Object.keys(now)])) if (k !== 'fileTree' && canon(auto[k]) !== canon(now[k])) settings[k] = { was: auto[k], now: now[k] };
  return { result, change: { ...what, ...(folders.length ? { folders } : {}), moves, writes, removes, ...(drops.length ? { drops } : {}), left, aside, roles, settings } };
}

/** `fn(store)` run as one change of the project `name` of the store `P`, which has `commitChange`: worked out first, then noted
 *  and written at once; one too large for a note step by step. `what(result)`: the change's { op, from, to }, null: one not noted. `made`: given what was written (applyChange's). -> fn's result. */
export async function asOneChange(P, name, what, fn, made = () => {}) {
  const { result, change: c } = await plannedChange(P, name, {}, fn), said = what(result), change = { ...said, ...c };
  if (![change.folders ?? [], change.drops ?? [], change.moves, change.writes, change.removes, change.left, change.aside, Object.keys(change.roles), Object.keys(change.settings)].some(l => l.length)) return result;
  made(await (said && fitsNote(change) ? P.commitChange(name, change) : applyChange(P, name, change)));
  return result;
}

// a path a change may name: the project's, none hidden, not its description nor a run's outputs
const ownPath = p => normalizePath(p).path === p && !foldsToProjectFile(p);
const list = (v, ok) => Array.isArray(v) && v.every(ok);
const isText = v => typeof v === 'string';
// the description's fields a command's change may set, with what each may hold: Rename Module's (any other is the moves' own)
const isName = v => v === undefined || v === null || isText(v);
const FIELDS = new Map([['top', isName], ['simTop', isName], ['constraints', isName], ['board', isName], ['preferredLanguage', isName], ['vhdlStandard', isName], ['sourceLanguage', v => v === undefined || (!!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([p, l]) => ownPath(p) && isText(l)))], ['verilogStandard', isName], ['stimuli', v => v === undefined || (!!v && typeof v === 'object' && !Array.isArray(v))], ['system', v => v === undefined || (!!v && typeof v === 'object' && !Array.isArray(v))],
  // (a lone FPGA's change, #11713: its toolchain, its device, its list's order, a source before the one that uses it)
  ['synthTool', isName], ['device', v => v === undefined || (!!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(isName))], ['files', v => list(v, isEntry)]]);
const sameFiles = (a, b) => canon(a.map(canon).sort()) === canon(b.map(canon).sort());
// a place's id (core/module-places.js), and a source's entry in the project's list (core/project-entries.js fileEntry), no other field
const isPlace = v => isText(v) && !v.includes('/') && ownPath(v);
const isEntry = f => !!f && typeof f === 'object' && ownPath(f.path) && !!hdlLangOf(f.path) && Object.keys(f).every(k => k === 'path' || (k === 'lang' && ['vhdl', 'verilog'].includes(f.lang)) || (k === 'role' && ['design', 'sim'].includes(f.role)));
const MOST_LEFT = 1000;
// the devices a change renames, [[from, to]], or null; the folders it moves: theirs alone, each name once (one given another's name of before: which
// of the two a folder is could not be told after a stop, the change not noted), in a change that moves and removes no file besides
const renamesOf = c => { const [a, b] = [c.from, c.to].map(x => (isText(x) ? x.split(', ') : [])); return a.length === b.length && [...a, ...b].every(isPlace) ? a.map((x, i) => [x, b[i]]) : null; };
const namedOnce = c => { const l = (renamesOf(c) ?? []).flatMap(m => [...new Set(m.map(x => x.toLowerCase()))]); return new Set(l).size === l.length; };
// a folder's rename, not a device's: that folder alone moved, neither place in the other, the files that name its files written
const isFolderRename = c => c.folders?.length === 1 && c.folders[0][0] === c.from && c.folders[0][1] === c.to && !under(c.from, c.to) && !under(c.to, c.from)
  && !c.moves?.length && !c.removes?.length && !c.left?.length && !c.aside?.length && list(c.writes, w => isText(w?.was));
const areFolders = c => c.folders === undefined || (list(c.folders, m => list(m, ownPath) && m.length === 2)
  && (!c.folders.length || (c.op === 'folder' && isFolderRename(c)) || (['device', 'change'].includes(c.op) && namedOnce(c) && !c.moves?.length && (c.op === 'change' || !c.removes?.length) && !c.left?.length && !c.aside?.length && c.folders.every(([a, b]) => renamesOf(c)?.some(([x, y]) => x.toLowerCase() === a.toLowerCase() && y === b)))));
// a device's change: of one device, its folder whole or not moved, its board (a lone processor board's, the project's) a name
const isDeviceChange = c => renamesOf(c)?.length === 1 && !c.moves?.length && !c.left?.length && !c.aside?.length;
// a file's rename: that file alone moved, the files that name it written
const isFileRename = c => c.moves?.length === 1 && c.moves[0][0] === c.from && c.moves[0][1] === c.to && !c.removes?.length && !c.left?.length && !c.aside?.length && list(c.writes, w => isText(w?.was));
// a device's copy: files made in the new devices' folders alone, nothing moved, removed nor taken from the project
const isDeviceCopy = c => !!renamesOf(c)?.length && !c.folders?.length && !c.moves?.length && !c.removes?.length
  && list(c.writes, w => isText(w?.was) || renamesOf(c).some(([, b]) => under(w?.path ?? '', b))) && list([...c.left ?? [], ...(c.aside ?? []).map(path => ({ path }))], f => renamesOf(c).some(([, b]) => under(f?.path ?? '', b)));
// devices deleted from the bench: files written over and sources out of the project alone, the folders it trashes theirs
const isDeviceDeletion = c => { const l = isText(c.from) ? c.from.split(', ') : []; return l.every(isPlace) && c.to === 'bench' && !c.folders?.length && !c.moves?.length && !c.removes?.length && list(c.writes, w => isText(w?.was))
  && list(c.drops ?? [], d => isPlace(d) && l.some(n => n.toLowerCase() === d.toLowerCase())); };
// the roles of the sources the change makes: of its own new files alone
const areRoles = (r, writes) => r === undefined || (!!r && typeof r === 'object' && !Array.isArray(r) && Object.entries(r).every(([p, role]) => ['design', 'sim'].includes(role) && writes.some(w => w.path === p && w.was === null)));
/** The change `c`, from a request or a note, or null when it is none. */
export function readChange(c) {
  if (c?.op === 'library' && c.to === 'lib') c = { ...c, op: 'move' };   // (Move to Library's note as #11608 first wrote it)
  const ok = c && (c.op === 'module' || (c.op === 'convert' && ownPath(c.to)) || (c.op === 'device' && renamesOf(c)) || (c.op === 'file' && isFileRename(c)) || (c.op === 'folder' && isFolderRename(c)) || (c.op === 'change' && isDeviceChange(c)) || (c.op === 'copy' && isDeviceCopy(c)) || (c.op === 'off' && isDeviceDeletion(c)) || (['move', 'implement', 'remove'].includes(c.op) && isPlace(c.to))) && isText(c.from) && isText(c.to) && c.from && c.to && areFolders(c) && (c.op === 'off' || !c.drops?.length)
    && list(c.moves, m => list(m, ownPath) && m.length === 2) && list(c.writes, w => w && ownPath(w.path) && isText(w.text) && (w.was === null || isText(w.was)))
    && list(c.removes, r => r && ownPath(r.path) && isText(r.was)) && (c.left === undefined || (list(c.left, isEntry) && c.left.length <= MOST_LEFT)) && (c.aside === undefined || (list(c.aside, ownPath) && c.aside.length <= MOST_LEFT)) && areRoles(c.roles, c.writes) && c.settings && typeof c.settings === 'object' && !Array.isArray(c.settings)
    && Object.entries(c.settings).every(([k, s]) => s && typeof s === 'object' && FIELDS.get(k)?.(s.was) && FIELDS.get(k)(s.now) && (k !== 'files' || sameFiles(s.was, s.now)));
  if (!ok) return null;
  const { op, from, to, folders = [], drops = [], moves, writes, removes, left = [], aside = [], roles = {}, settings } = c;
  return { op, from, to, ...(folders.length ? { folders } : {}), moves, writes, removes, ...(drops.length ? { drops } : {}), left, aside, roles, settings };
}

const setIn = (pj, settings, side) => { for (const [k, s] of Object.entries(settings)) if (canon(pj[k]) === canon(s[side === 'now' ? 'was' : 'now'])) { if (s[side] === undefined) delete pj[k]; else pj[k] = s[side]; } return pj; };
// the sources that the change takes out of the project's list, the files it puts out of the project, and its new sources' roles
const leave = (pj, { left, aside, roles }) => {
  for (const f of pj.files ?? []) if (Object.hasOwn(roles, f.path)) f.role = roles[f.path];
  if (left.length) pj.files = (pj.files ?? []).filter(f => !left.some(l => l.path === f.path));
  if (aside.length) pj.excluded = [...new Set([...(pj.excluded ?? []), ...aside])];
  return pj;
};
const reader = (P, name) => async path => { const t = await P.readFile(name, path).catch(() => null); return t === null ? null : withoutMark(t); };
const sameText = (a, b) => (a === null || b === null ? a === b : withoutMark(a) === withoutMark(b));

/** The change `c` made in the project `name` of the store `P`, all of it or nothing; refused when a file is not as it was
 *  worked out from: another program's change is never written over. -> { tags: { path: its text's }, trashed: [path] } of what it
 *  wrote, and of what it deleted, where it is in the workspace's trash. */
export async function applyChange(P, name, c) {
  const read = reader(P, name), tree = await P.fileTree(name), before = new Map(c.moves.map(([a, b]) => [b, a])), folders = c.folders ?? [];
  for (const f of [...c.writes.map(w => ({ path: before.get(w.path) ?? w.path, was: w.was })), ...c.removes].map(x => ({ ...x, path: unfolded(folders, x.path) }))) {
    if (!sameText(tree.includes(f.path) ? await read(f.path) : null, f.was)) throw Object.assign(new Error(`'${f.path}' was changed meanwhile (by another window, tab or tool): nothing was ${['module', 'device', 'file', 'folder'].includes(c.op) ? 'renamed' : c.op === 'change' ? 'changed' : c.op === 'implement' ? 'implemented' : c.op === 'remove' ? 'removed' : c.op === 'convert' ? 'converted' : c.op === 'off' ? 'deleted' : c.moves.length ? 'moved' : 'copied'}; try again`), { status: 409 });
  }
  const bench = tree.includes(BENCH_PATH) ? await read(BENCH_PATH) : null, trashed = [];
  // (a rename refused: which, with why; one file's or one folder's own, core/file-rename.js, in the store's words alone, nothing written)
  const refusedMove = (e, which) => (['file', 'folder'].includes(c.op) ? e : Object.assign(new Error(`could not rename ${which()}: ${e.message}`), { status: e.status }));
  await allOrNothing(P, name, async W => {
    try { for (const [a, b] of folders) await W.renameFile(name, a, b); } catch (e) { throw refusedMove(e, () => folders.map(([a, b]) => `${a}/ → ${b}/`).join(', ')); }
    try { for (const [a, b] of c.moves) await W.renameFile(name, a, b); } catch (e) { throw refusedMove(e, () => c.moves.map(([a, b]) => `${a} → ${b}`).join(', ')); }
    for (const r of c.removes) await W.deleteFile(name, r.path, { trash: true }).then(x => { if (x?.trashed) trashed.push(x.trashed); });
    for (const w of c.writes) await W.writeFile(name, w.path, w.text);
    if (c.left.length || c.aside.length || Object.keys(c.roles).length || Object.keys(c.settings).length) await W.updateProject(name, pj => setIn(leave(pj, c), c.settings, 'now'));
    // (a folder last, once nothing else is left to do: a stop before it leaves it whole, never to be taken back out of the trash, #11717)
    for (const d of c.drops ?? []) await W.deleteFile(name, d, { trash: true }).then(x => { if (x?.trashed) trashed.push(x.trashed); });
  });
  const tags = {};
  for (const w of c.writes) tags[w.path] = textTag(await read(w.path));
  if (bench !== null) { const now = await read(BENCH_PATH); if (now !== null && now !== bench) tags[BENCH_PATH] = textTag(now); }
  return { tags, trashed };
}

// whether a file's text has the module by its name of before (`old`) and by its new one (`now`)
function names(path, text, { from, to }) {
  const lang = hdlLangOf(path);
  if (lang) return { old: renameModuleInSource(text, lang, from, to) !== text, now: renameModuleInSource(text, lang, to, from) !== text };
  const has = (a, b) => {
    let d;
    try { d = JSON.parse(text); } catch { return false; }
    if (!d || typeof d !== 'object') return false;
    const was = JSON.stringify(d), eq = x => String(x ?? '').toLowerCase() === a.toLowerCase();
    try { if (Array.isArray(d.parts)) renameModuleInCircuit(d, a, b); else renameModuleInSchematic(d, a, b, { linked: true }); } catch { return false; }
    for (const k of ['name', 'module']) if (eq(d[k])) d[k] = b;
    return JSON.stringify(d) !== was;
  };
  return { old: has(from, to), now: has(to, from) };
}
// Implement in…'s bench and constraints file, which name no path of the module: the bench by the chip that leaves it, the
// constraints by the lines they get
function implementedSide(w, text) {
  if (w.path === BENCH_PATH) {
    const parts = t => { try { return JSON.parse(t)?.parts ?? []; } catch { return []; } }, then = new Set(parts(w.text).map(p => p.id));
    const chips = parts(w.was).filter(p => !then.has(p.id));
    return parts(text).some(p => chips.some(x => x.id === p.id && x.type === p.type)) ? 'old' : 'now';
  }
  const lines = t => (t ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean), was = new Set(lines(w.was)), has = new Set(lines(text));
  return lines(w.text).every(l => was.has(l) || has.has(l)) ? 'now' : 'old';
}
// Convert to Schematic's files: the schematic, never written over, has it taken back, as an HDL file that still has the module as it was
// written; one generated from the schematic, or that has the module no more, has it finished
function convertedSide(w, text, c) {
  if (w.path === c.to) return 'old';
  if (w.was === null) return null;
  if (declares(w.text, c.from)) return text.includes(c.to.split('/').pop()) ? 'now' : 'old';
  // (an architecture's file, which declares no module: by the module's name)
  const has = t => declares(t, c.from) || (!declares(w.was, c.from) && names(w.path, t, { from: c.from, to: `${c.from}_` }).old);
  return has(text) ? 'old' : 'now';
}
// A device's rename or change, or a file's rename: by what the change says otherwise in the file, each text with its field's name (a label, a
// path of its folder); a file that is no JSON, a constraints file or a source, by its lines
function renamedSide(w, text) {
  const lines = !/\.json$/i.test(w.path), said = t => {
    if (lines) return new Set((t ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean));
    const out = new Set(), walk = (v, k) => { if (isText(v)) out.add(`${k}=${v}`); else if (v && typeof v === 'object') for (const [n, x] of Object.entries(v)) { if (!Array.isArray(v)) out.add(n); walk(x, Array.isArray(v) ? k : n); } };
    try { walk(JSON.parse(t ?? ''), ''); } catch { return null; }
    return out;
  };
  const [was, then, at] = [w.was, w.text, text].map(said);
  if (!was || !then || !at) return null;
  if ([...was].some(x => !then.has(x) && at.has(x))) return 'old';
  return [...then].some(x => !was.has(x) && at.has(x)) ? 'now' : null;
}
// the names of the bench's parts, or null: no bench that reads
const benchNames = text => { try { return (JSON.parse(text)?.parts ?? []).map(p => String(p.label || p.id)); } catch { return null; } };
// A device's copy: the bench by whether it has every new device; a file of a copy that another program wrote since is kept as it is
function copiedSide(w, text, c) {
  if (w.path !== BENCH_PATH) return null;
  const has = benchNames(text);
  return has && (c.to.split(', ').every(n => has.includes(n)) ? 'now' : 'old');
}
// a file as it was, but for the paths of the folders, or of the file, moved: the bench, which has its device's written as they move
const movedOnly = (c, was, text) => {
  const file = c.op === 'file' ? new Map(c.moves) : new Map(), at = t => { try { return canon(JSON.parse(t, (k, v) => (isText(v) ? file.get(v) ?? folded(c.folders ?? [], v) : v))); } catch { return null; } };
  return !!(c.folders?.length || file.size) && at(text) !== null && at(text) === at(was ?? '');
};
// which side a file that another program changed since is on: 'old', 'now', or null (it names the module on neither). A text
// of the change may keep the old name, another device's module of that name: told by the new one then
function sideOf(w, text, c) {
  if (c.op === 'convert') return convertedSide(w, text, c);
  if (c.op === 'copy') return copiedSide(w, text, c);
  if (c.op === 'off') return w.path !== BENCH_PATH ? null : benchNames(text)?.some(n => c.from.split(', ').includes(n)) ? 'old' : 'now';
  if (['device', 'file', 'folder', 'change'].includes(c.op)) return renamedSide(w, text);
  if (c.op === 'implement' && (w.path === BENCH_PATH || isConstraintsFile(w.path))) return implementedSide(w, text);
  if (c.op === 'implement' || (c.op === 'move' && c.moves.length)) {
    // (a module moved keeps its name: told by the files' paths the text has, a drawing's link to its HDL file, the one it had
    // or the one it gets)
    const has = (t, p) => (t ?? '').includes(JSON.stringify(p));
    const had = [...c.moves.map(m => m[0]), ...c.removes.map(r => r.path)], gets = [...c.moves.map(m => m[1]), ...c.writes.filter(x => x.was === null).map(x => x.path)];
    if (had.some(p => has(text, p) && !has(w.text, p))) return 'old';
    if (gets.some(p => has(w.text, p) && !has(w.was, p) && !has(text, p))) return 'old';
    return gets.some(p => has(text, p) && !has(w.was, p)) ? 'now' : null;
  }
  if (c.op === 'remove') {
    // (its uses in a device's files and on the bench renamed to that place's copy, the change's new files)
    const place = w.path === BENCH_PATH ? null : placeOfFile(w.path), sides = [];
    for (const from of c.from.split(', ')) for (const f of c.writes.filter(x => x.was === null && (place === null || placeOfFile(x.path) === place))) {
      const to = f.path.split('/').pop().replace(/\..*$/, '');
      if (to.toLowerCase().startsWith(`${from}_`.toLowerCase())) sides.push(sideOf(w, text, { op: 'module', from, to }));
    }
    return sides.find(s => s === 'old') ?? sides.find(Boolean) ?? null;
  }
  if (c.op === 'move') c = { ...c, to: `${c.from}_${c.to}` };   // (copied: its instances there renamed to its copy's name)
  const at = names(w.path, text, c), was = w.was === null ? { old: false, now: false } : names(w.path, w.was, c), then = names(w.path, w.text, c);
  if (at.old && !then.old) return 'old';
  if (at.now && !was.now) return 'now';
  return at.old && then.now && !at.now ? 'old' : null;
}

// where the change stands in the project: its moves, writes and removes still to do and done, and the files another program
// changed since, with the side each is on
async function standing(P, name, c) {
  const read = reader(P, name), tree = new Set(await P.fileTree(name)), before = new Map(c.moves.map(([a, b]) => [b, a]));
  const s = { at: new Map(), folders: { todo: [], done: [] }, drops: (c.drops ?? []).filter(d => [...tree].some(f => under(f, d))), left: c.left.filter(f => tree.has(f.path)), moves: { todo: [], done: [], copied: [] }, writes: { todo: [], done: [] }, removes: { todo: [], done: [] }, old: [], now: [], both: [] };
  for (const m of c.moves) {
    const [a, b] = m.map(p => tree.has(p));
    if (a && b) { if (sameText(await read(m[0]), await read(m[1]))) s.moves.copied.push(m); else s.both.push(...m); } else if (a) s.moves.todo.push(m); else if (b) s.moves.done.push(m);
  }
  for (const [a, b] of c.folders ?? []) {
    const [from, to] = [a, b].map(d => [...tree].filter(f => under(f, d)));
    if (!from.length) { if (to.length) s.folders.done.push([a, b]); continue; }
    if (!to.length) { s.folders.todo.push([a, b]); continue; }
    // (in both: a store that copies its files one by one, then removes them, or a file another program wrote in the old one)
    for (const f of from) {
      const g = b + f.slice(a.length);
      if (!tree.has(g)) s.moves.todo.push([f, g]); else if (sameText(await read(f), await read(g))) s.moves.copied.push([f, g]); else s.both.push(f, g);
    }
    for (const g of to) if (!tree.has(a + g.slice(b.length))) s.moves.done.push([a + g.slice(b.length), g]);
  }
  for (const w of c.writes) {
    const a = before.get(w.path) ?? unfolded(c.folders ?? [], w.path), at = tree.has(w.path) ? w.path : tree.has(a) ? a : null, text = at && await read(at);
    if (at) s.at.set(w.path, at);
    if (text === null && w.was !== null) continue;   // (removed by another program: nothing of it to change)
    if (sameText(text, w.text)) s.writes.done.push(w); else if (sameText(text, w.was) || movedOnly(c, w.was, text)) s.writes.todo.push(w); else { const side = sideOf(w, text, c); if (side) s[side].push(at); }
  }
  // (a module removed, or an architecture's file of one converted, changed since: it stays, the change taken back)
  for (const r of c.removes) {
    const at = [r.path, unfolded(c.folders ?? [], r.path)].find(p => tree.has(p));   // (its folder not moved yet: where it was)
    if (!at) s.removes.done.push(r); else if (sameText(await read(at), r.was)) s.removes.todo.push(r); else if (['remove', 'convert'].includes(c.op)) s.old.push(at);
  }
  return s;
}
// the description as it names the files once they are at `side`, one entry each, and its fields
const described = (c, s, side) => pj => {
  for (const [a, b] of side === 'now' ? c.folders ?? [] : [...c.folders ?? []].reverse()) { if (side === 'now') renameEntries(pj, a, b); else renameEntries(pj, b, a); }
  for (const [a, b] of [...s.moves.todo, ...s.moves.done, ...s.moves.copied]) { if (side === 'now') renameEntries(pj, a, b); else renameEntries(pj, b, a); }
  if (side === 'now') {
    for (const r of [...s.removes.todo, ...s.removes.done]) deleteEntries(pj, r.path);   // (deleted, the description not yet written: #11619)
    for (const d of c.drops ?? []) deleteEntries(pj, d);
    for (const w of c.writes) if (w.was === null) registerWritten(pj, w.path);
  } else for (const r of c.removes) registerWritten(pj, r.path);
  pj.files = (pj.files ?? []).filter((f, i, all) => all.findIndex(x => x.path === f.path) === i);
  if (side === 'now') leave(pj, c); else {
    pj.files.push(...s.left.filter(l => !pj.files.some(f => f.path === l.path)));
    if (c.aside.length) pj.excluded = (pj.excluded ?? []).filter(f => !c.aside.includes(f));
  }
  return setIn(pj, c.settings, side);
};
async function saveDescribed(W, name, change) {
  const { fileTree, ...pj } = await W.readProject(name), was = canon(pj);   // eslint-disable-line no-unused-vars
  if (canon(change(copyOf(pj))) === was) return false;
  await W.updateProject(name, now => change(now));
  return true;
}
// the settings that a lone device leaves to its project once the bench holds another (core/device-settings.js leftSettings): the store writes them
// right after the bench, so that a stop between the two leaves the bench written and the project without them (#11716)
async function leftByBench(pj, s) {
  const w = s.writes.done.find(x => x.path === BENCH_PATH && x.was !== null);
  if (!w) return pj;
  const [{ leftSettings, projectWithBench }, { ON_BENCH }] = await Promise.all([import('./device-settings.js'), import('./project-devices.js')]);
  const { [ON_BENCH]: _, ...was } = copyOf(pj), left = leftSettings(w.was, w.text, projectWithBench(was, w.was));   // (as it was read with the bench before)
  for (const [k, v] of Object.entries(left ?? {})) if (v !== undefined && pj[k] === undefined) pj[k] = v;
  return pj;
}
const finish = (P, name, c, s) => allOrNothing(P, name, async W => {
  for (const [a, b] of s.folders.todo) await W.renameFile(name, a, b);
  for (const [, b] of s.moves.copied) await W.deleteFile(name, b, { trash: true });   // (a store that copies, then removes: stopped between)
  for (const [a, b] of [...s.moves.copied, ...s.moves.todo]) await W.renameFile(name, a, b);
  for (const r of s.removes.todo) await W.deleteFile(name, r.path, { trash: true });
  for (const w of s.writes.todo) await W.writeFile(name, w.path, w.text);
  const { fileTree, ...now } = await W.readProject(name), left = await leftByBench(now, s), change = described(c, s, 'now');   // eslint-disable-line no-unused-vars
  const did = await saveDescribed(W, name, pj => { for (const k of Object.keys(left)) if (pj[k] === undefined) pj[k] = left[k]; return change(pj); });
  for (const d of s.drops) await W.deleteFile(name, d, { trash: true });
  return did || [s.drops, s.folders.todo, s.moves.copied, s.moves.todo, s.removes.todo, s.writes.todo].some(l => l.length);
});
const takeBack = (P, name, c, s) => allOrNothing(P, name, async W => {
  for (const w of s.writes.done) if (w.was === null) await W.deleteFile(name, w.path, { trash: true }); else await W.writeFile(name, s.at.get(w.path), w.was);
  for (const r of s.removes.done) await W.writeFile(name, r.path, r.was);
  for (const [, b] of s.moves.copied) await W.deleteFile(name, b, { trash: true });
  for (const [a, b] of s.moves.done) await W.renameFile(name, b, a, { checkName: false });
  for (const [a, b] of [...s.folders.done].reverse()) await W.renameFile(name, b, a, { checkName: false });
  await saveDescribed(W, name, described(c, s, 'was'));
});

/** The change `c` that a stop left halfway in the project `name` finished; taken back when a file that another program
 *  changed since names the module as before, or when a step fails; neither when files changed so are on both sides. No such
 *  file is written. -> { line: what is said of it, null: nothing was left to do, keep: whether its note stays }. */
export async function settleWhole(P, name, c) {
  const s = await standing(P, name, c), changed = l => `${l.join(', ')} changed since by another program`;
  let why = null;
  if (s.both.length || (s.old.length && (s.now.length || s.drops.length < (c.drops ?? []).length))) return { line: changeUnsettled(name, c, changed([...new Set([...s.both, ...s.old, ...s.now])])), keep: false };
  if (!s.old.length) {
    try { return { line: await finish(P, name, c, s) ? changeFinished(name, c) : null, keep: false }; } catch (e) { why = e.message.split('\n')[0]; }
    if (s.now.length) return { line: changeUnsettled(name, c, why), keep: true };
  } else why = changed(s.old);
  try { await takeBack(P, name, c, await standing(P, name, c)); } catch (e) { return { line: changeUnsettled(name, c, e.message.split('\n')[0]), keep: true }; }
  return { line: changeTakenBack(name, c, why), keep: false };
}

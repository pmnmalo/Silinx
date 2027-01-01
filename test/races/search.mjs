// The random search of live sharing's races: a sequence made from a seed, played by its people in a world of its own
// (test/races/world.mjs), then looked at once everything has settled: the same project everywhere, no change lost unsaid, nothing
// broken, no question with no cause. Each change typed carries a mark of its own, a character (a text's) or a name (a drawing's object)
// found nowhere else, so that the marks at the end say what became of each change.
//   sequence(seed, opts) -> its actions      play(seed, actions, opts) -> { faults, … }      shrink(seed, actions, opts, same)
import { memStorage } from '../fixtures/mem-storage.js';
import { clock, later, rng, real } from './env.mjs';
import { World, PROJECT } from './world.mjs';
import { KINDS } from './kinds.mjs';
import { DRAW, fixture } from './drawings.mjs';
import { docFile, docProject, sharedPath } from '../../core/collab-doc.js';
import { drawingModel, sameDrawing, sameModel, drawingKind, drawingText } from '../../core/collab-model.js';
import { syncDrawing } from '../../core/drawing-sync.js';
import { renamePath } from '../../core/file-rename.js';

// ------------------------------------------------------------------ the marks
const MARK = /[\u4e00-\u9fff]|[\u{1f300}-\u{1f3ff}]|M\d+Z/gu;
/** The marks in a text, each as often as it is there. */
export const marksOf = text => String(text ?? '').match(MARK) ?? [];
const markOf = (n, r) => (r() < 0.12 && n < 200 ? String.fromCodePoint(0x1f300 + n) : String.fromCharCode(0x4e00 + n));

// ------------------------------------------------------------------ a sequence
const pick = (r, l) => l[Math.floor(r() * l.length)];
const weighted = (r, w) => { let x = r() * Object.values(w).reduce((a, b) => a + b, 0); for (const [k, v] of Object.entries(w)) { x -= v; if (x < 0) return k; } return Object.keys(w)[0]; };
/** What a search tries, by name: how often each action comes (none: 0). */
export const MIXES = {
  texts: { type: 30, erase: 6, replace: 6, paste: 1, undo: 5, redo: 2, save: 3 },
  drawings: { draw: 30, undo: 6, redo: 2, save: 2, type: 4 },
  programs: { type: 20, draw: 6, program: 14, save: 4, undo: 2 },
  files: { type: 16, draw: 6, rename: 6, remove: 3, create: 4, undo: 2, setting: 3 },
  network: { type: 18, draw: 6, offline: 6, reload: 3, undo: 3, rename: 1 },
  // (what an editor changed written by the owner's save, by a page loaded again, under another name: the project untrusted)
  trust: { type: 14, draw: 8, erase: 3, rename: 6, reload: 8, save: 4, create: 1 },
  // (another program writes while a page is being loaded again: what is on the disk since then is no older text, #12008)
  away: { type: 16, draw: 6, program: 14, reload: 9, save: 3 },
  server: { type: 18, draw: 10, down: 5, rename: 2, save: 3 },
  roles: { type: 40, erase: 4, draw: 4, undo: 2, role: 9 },
  everything: { type: 20, draw: 10, erase: 3, replace: 3, paste: 0.5, undo: 4, redo: 1, save: 2, program: 5, rename: 3, remove: 1.5, create: 2, setting: 2, offline: 3, reload: 1.5, role: 1, close: 1 },
};
/** The people of a seed's sequence and what they do: [{ id, t (ms from the start), who, op }]. */
export function sequence(seed, { mix = 'everything', n = null } = {}) {
  const r = rng(`${seed}/sequence`), w = MIXES[mix];
  const people = ['Ana', 'Rui', ...(r() < 0.5 ? ['Eva'] : [])];
  const count = n ?? 3 + Math.floor(r() * 10), actions = [];
  let t = 0;
  for (let id = 1; id <= count; id++) {
    // (most at the same moment as the one before, some a while later)
    t += r() < 0.7 ? r() * 150 : r() < 0.8 ? 300 + r() * 1500 : 2000 + r() * 6000;
    const op = weighted(r, w);
    actions.push({ id, t: Math.round(t), who: op === 'program' ? 'Git' : op === 'role' ? 'Ana' : pick(r, people), op });
  }
  return actions;
}

// ------------------------------------------------------------------ playing it
const code = t => String(t).replace(/--.*/g, '').replace(/\s+/g, ' ');

export class Run {
  constructor(seed, actions, opts) {
    this.seed = seed; this.actions = actions; this.opts = opts;
    this.marks = new Map();   // mark -> { by, path, t, gone: why it may be missing, action }
    this.next = 0; this.people = new Map(); this.done = []; this.overlaps = 0; this.edits = [];
    this.setup = rng(`${seed}/setup`);
  }
  mark(r, by, path, id) { const m = markOf(this.next++, r); this.marks.set(m, { by, path, t: Math.round(clock()), id }); return m; }
  name(by, path, id, set) { const m = `M${this.next++}Z`; this.marks.set(m, { by, path, t: Math.round(clock()), id, set: !!set }); return m; }
  /** What `fn` takes off the text `get()` shows: the marks gone from it are taken off by `by`. */
  watch(by, get, fn, why) {
    const before = marksOf(get());
    fn();
    const after = new Set(marksOf(get())), gone = before.filter(m => !after.has(m));
    for (const m of gone) { const k = this.marks.get(m); if (k) k.gone ??= `${why} by ${by}`; }
    return gone;
  }
  // (two edits of one file, neither one seen by the other's author when made: a real overlap)
  edited(by, path, mark, seen) {
    for (const e of this.edits) if (e.path === path && e.by !== by && !seen.has(e.mark) && !e.over) this.overlaps++;
    this.edits.push({ by, path, mark });
  }

  async start() {
    const { opts } = this, { files, json, kinds } = await fixture(this.setup, opts);
    this.base = files;
    const w = this.world = new World(this.seed, files, { json });
    w.kinds = KINDS;
    this.kinds = kinds;
    await w.open();
    const names = new Set(this.actions.map(a => a.who));
    await this.join('Ana', 'owner');
    for (const n of ['Rui', 'Eva']) if (names.has(n) || n === 'Rui') await this.join(n, 'editor');
    if (this.setup() < 0.3) await this.join('Lia', 'viewer');
    // (what each has open at the start: the files the sequence is about, mostly)
    const all = Object.keys(files).filter(f => !this.generated(f)), hot = [pick(this.setup, all.filter(f => !drawingKind(f))), ...(kinds.length ? [pick(this.setup, all.filter(f => drawingKind(f)))] : [])];
    this.hot = hot;
    await Promise.all([...this.people.values()].map(async p => { for (const f of hot) if (this.setup() < 0.8) await this.settled(p.page.open(f)); }));
    await this.go(null, 3000);
    this.t0 = clock();
  }
  generated(path) { return !!this.base && Object.keys(this.base).some(f => drawingKind(f) && JSON.parse(this.base[f]).generatedFile === path); }
  /** `fn` asked, the world let on until it ends (`ms` at most). */
  async go(fn, ms = 30000, what = '') {
    let done = !fn, err = null, out;
    fn?.().then(x => { out = x; done = true; }, e => { err = e; done = true; });
    const limit = clock() + ms;
    if (!fn) await this.world.until(limit);
    else for (await new Promise(r => real.setImmediate(r)); !done && clock() < limit;) await this.world.until(clock() + 100);
    if (err) throw err;
    if (!done) throw new Error(`not done in ${ms} ms: ${what}`);
    return out;
  }
  async settled(p) { return this.go(() => p); }
  async join(name, role, { storage, session, resumed = false } = {}) {
    const w = this.world, href = role === 'owner' ? 'http://ana.test/' : (role === 'editor' ? this.links.edit : this.links.view).replace('ana.test', `${name.toLowerCase()}.test`);
    const page = w.page(name, { href: resumed ? href.replace(/#.*/, '') : href, role, storage, session });
    const was = this.people.get(name), person = was ?? { name, said: [] };
    page.window.addEventListener('reload-asked', () => { this._reload(null, () => 0.5, person, () => {}).catch(() => {}); }, { once: true });   // (by itself, #12003)
    page.said = person.said; Object.assign(person, { page, role }); this.people.set(name, person);
    if (role === 'owner') Object.assign(page.api, w.api(page));
    const run = resumed ? (fn => fn()) : (fn => this.go(fn, 60000, `${name} joins`));
    await page.load();
    const { 'collab-share': share, 'collab-follow': follow, 'collab-resume': resume } = page.m;
    const rec = resumed ? resume.takeRecord() : null;
    if (role === 'owner') {
      await run(() => page.openProject(PROJECT));
      // (its drawings' HDL checked as the project opens, web/js/drawing-check.js: a page gone between a drawing's write and its HDL's)
      if (resumed) for (const d of page.m['state-files'].filesState.fileTree.filter(x => /\.fsm\.json$/.test(x))) await page.m.drawings.syncDrawingHdl(d).catch(() => {});
      if (rec) await share.resumeSharing(rec); else { await run(() => share.startSharing(name)); this.links = { edit: share.editorsLink(), view: share.sharedLink() }; }
    } else {
      const pj = await run(() => (rec ? follow.resumeFollowing(rec) : follow.startFollowing()));
      if (page.gone) return person;
      if (!pj) { if (!resumed) throw new Error(`${name} did not join`); person.out = true; return person; }
      await run(() => page.openProject(pj));
      await run(() => follow.openFollowedTop());
    }
    if (!page.gone) person.ready = true;
    return person;
  }

  async play() {
    await this.start();
    for (const a of this.actions) later(this.t0 + a.t - clock(), () => this.act(a));
    const last = Math.max(0, ...this.actions.map(a => a.t));
    await this.world.until(this.t0 + last + 200);
    this.ending = true;
    // (all are back, everything saved, every question answered: a while after nothing more comes)
    await this.world.until(Math.max(clock(), this.world.back ?? 0) + (this.opts.settle ?? 75000));
    for (const p of this.people.values()) p.page.failing = 0;
    await this.world.until(clock() + 5000);
  }
  act(a) {
    const r = rng(`${this.seed}/action/${a.id}`), p = this.people.get(a.who);
    const note = text => { this.done.push(`${String(a.id).padStart(3)} ${(a.t / 1000).toFixed(2)}s ${a.who}: ${text}`); };
    if (a.who === 'Git') return this.program(a, r, note);
    if (!p?.ready || p.page.gone) return note(`${a.op}: not there`);
    return this[`_${a.op}`](a, r, p, note);
  }

  // ---------------------------------------------------------------- what a person does
  file(r, p, want) {
    const tree = p.page.m['state-files'].filesState.fileTree.filter(f => want(f));
    const hot = this.hot.filter(f => tree.includes(f));
    return hot.length && r() < 0.8 ? pick(r, hot) : tree.length ? pick(r, tree) : null;
  }
  isText = f => sharedPath(f) && !drawingKind(f) && !this.generatedNow(f);
  generatedNow(f) { return [...this.people.values()].some(p => p.page.m?.['state-design'].designState.hdlToSch?.[f]) || this.generated(f); }
  async editorOn(p, path) {
    let d = p.page.docs().find(x => x.path === path);
    if (!d) { await p.page.open(path); d = p.page.docs().find(x => x.path === path); }
    return d ?? null;
  }
  // (typed on the line all are at, on the ones beside it, or anywhere)
  place(r, text) {
    const lines = text.split('\n'), hot = lines.findIndex(l => l.includes('here'));
    const k = r() < 0.55 && hot >= 0 ? hot : r() < 0.6 && hot >= 0 ? Math.min(lines.length - 1, Math.max(0, hot + (r() < 0.5 ? -1 : 1))) : Math.floor(r() * lines.length);
    let at = 0;
    for (let i = 0; i < k; i++) at += lines[i].length + 1;
    const col = r() < 0.3 ? 0 : r() < 0.5 ? lines[k].length : Math.floor(r() * (lines[k].length + 1));
    at += col;
    return /[\uDC00-\uDFFF]/.test(text[at] ?? '') ? at + 1 : at;
  }
  async text(a, r, p, note, fn) {
    const path = this.file(r, p, this.isText);
    if (!path) return note(`${a.op}: no text file`);
    const d = await this.editorOn(p, path);
    if (!d?.editor || d.closed || d.editor.readOnly()) return note(`${a.op} ${path}: not to be edited`);
    p.page.m.documents.activateDoc(d);
    return fn(d, path);
  }
  typed(p, d, path, from, to, insert, note, why = 'replaced', event) {
    const seen = new Set(marksOf(d.editor.getValue()));
    this.watch(p.name, () => d.editor.getValue(), () => d.editor.type(from, to, insert, event), why);
    for (const m of marksOf(insert)) { const k = this.marks.get(m); if (k && k.t === Math.round(clock())) this.edited(p.name, path, m, seen); }
  }
  _type(a, r, p, note) {
    return this.text(a, r, p, note, (d, path) => {
      const n = 1 + Math.floor(r() * 4), at = this.place(r, d.editor.getValue()), nl = r() < 0.3;
      let k = 0, said = '';
      const key = () => {
        if (d.closed || p.page.gone || d.editor.readOnly()) return;
        const from = k ? d.editor.view.state.selection.main.head : at, m = this.mark(r, p.name, path, a.id);
        said += m;
        this.typed(p, d, path, from, from, m + (nl && k === n - 1 ? '\n' : ''), note);
        if (++k < n) later(30 + r() * 170, key);
        else note(`types ${JSON.stringify(said)}${nl ? ' and Enter' : ''} at ${at} in ${path}`);
      };
      key();
    });
  }
  span(r, text) { const from = this.place(r, text); let to = Math.min(text.length, from + 1 + Math.floor(r() * 14)); if (/[\uDC00-\uDFFF]/.test(text[to] ?? '')) to++; return [from, to]; }
  _erase(a, r, p, note) { return this.text(a, r, p, note, (d, path) => { const v = d.editor.getValue(), [from, to] = this.span(r, v); this.typed(p, d, path, from, to, '', note, 'erased', 'delete.selection'); note(`erases ${JSON.stringify(v.slice(from, to))} in ${path}`); }); }
  _replace(a, r, p, note) { return this.text(a, r, p, note, (d, path) => { const v = d.editor.getValue(), [from, to] = this.span(r, v), m = this.mark(r, p.name, path, a.id); this.typed(p, d, path, from, to, m, note); note(`types ${m} over ${JSON.stringify(v.slice(from, to))} in ${path}`); }); }
  _paste(a, r, p, note) {
    return this.text(a, r, p, note, (d, path) => {
      const at = this.place(r, d.editor.getValue()), m = [0, 1, 2].map(() => this.mark(r, p.name, path, a.id)), big = r() < 0.5, fill = ('-- pasted text\n').repeat(big ? 700 : 20);
      d.editor.type(at, at, `${m[0]}${fill}${m[1]}${fill}${m[2]}`, 'input.paste');
      note(`pastes ${m.join('…')} (${2 * fill.length} characters) at ${at} in ${path}`);
    });
  }
  step(a, r, p, note, back) {
    const can = p.page.docs().filter(d => { const e = p.page.m['collab-editor'].editorOf(d) ?? (d.editor?.type ? d.editor : null); return e && (back ? e.canUndo?.() : e.canRedo?.()); });
    if (!can.length) return note(`${a.op}: nothing to`);
    const d = pick(r, can), e = p.page.m['collab-editor'].editorOf(d) ?? d.editor, get = () => (e.getValue ? e.getValue() : JSON.stringify(e.current()));
    const before = new Set(marksOf(get())), gone = this.watch(p.name, get, () => (back ? e.undo() : e.redo()), a.op);
    const others = gone.filter(m => this.marks.get(m) && this.marks.get(m).by !== p.name);
    const back_ = [...new Set(marksOf(get()))].filter(m => !before.has(m));
    for (const m of back_) { const k = this.marks.get(m); if (k) delete k.gone; }
    // (an Undo of one's own erasing or typing over never takes off what another typed since)
    if (others.length && back) this.world.fault('undo', `${p.name}'s Undo in ${d.path} took off ${others.map(m => `${m} (${this.marks.get(m).by}'s)`).join(', ')}`);
    note(`${a.op} in ${d.path}${gone.length ? `: ${gone.join('')} gone` : ''}${back_.length ? `: ${back_.join('')} back` : ''}`);
  }
  _undo(a, r, p, note) { return this.step(a, r, p, note, true); }
  _redo(a, r, p, note) { return this.step(a, r, p, note, false); }
  _save(a, r, p, note) { const d = p.page.docs().filter(x => x.dirty); note(`Ctrl+S (${d.length} not saved)`); return Promise.all(d.map(x => p.page.m.documents.flushDoc(x, { user: true }))); }
  async _draw(a, r, p, note) {
    const path = this.file(r, p, f => !!drawingKind(f) && !!DRAW[drawingKind(f)]);
    if (!path) return note('draws: no drawing');
    const d = await this.editorOn(p, path), e = d && p.page.m['collab-editor'].editorOf(d);
    if (!e || d.closed || e.readOnly() || !e.commit) return note(`draws in ${path}: not to be edited`);
    p.page.m.documents.activateDoc(d);
    const m = e.current(), seen = new Set(marksOf(JSON.stringify(m)));
    const what = DRAW[drawingKind(path)].change(m, r, { name: set => this.name(p.name, path, a.id, set) });
    if (!what) return note(`draws in ${path}: nothing to change`);
    this.watch(p.name, () => JSON.stringify(e.current()), () => e.commit(m), 'changed');
    for (const x of new Set(marksOf(JSON.stringify(m)))) if (!seen.has(x)) this.edited(p.name, path, x, seen);
    if (!marksOf(JSON.stringify(m)).some(x => !seen.has(x))) this.edited(p.name, path, `${a.id}`, seen);
    note(`${path}: ${what}`);
  }
  _close(a, r, p, note) { const d = pick(r, p.page.docs()); if (!d) return note('closes: nothing open'); note(`closes ${d.path}`); return p.page.m.documents.closeDoc(d); }

  // (a command: recorded, as every one of the page's)
  // (its menu and its dialog take the person a moment: what they drew just before is in the document by then)
  async command(p, label, fn) { await new Promise(res => later(400, res)); return p.page.hist.run(label, fn).catch(e => p.page.say(`ERROR: ${label}: ${e.message}`, 'err')); }
  async _rename(a, r, p, note) {
    const path = this.file(r, p, f => sharedPath(f) && f !== 'bench.circ.json');
    if (!path) return note('renames: no file');
    const { closeTouched, reopenTouched } = p.page.m.rename, { pageStore, serialDrawings } = p.page.m['page-store'];
    const [, dir, stem, ext] = /^(.*\/)?([^/.]+)(\..*)$/.exec(path), to = r() < 0.15 ? `${dir ?? ''}${stem.toUpperCase() === stem ? stem.toLowerCase() : stem.toUpperCase()}${ext}` : r() < 0.3 ? `other/${stem}${ext}` : `${dir ?? ''}${stem}_${a.id}${ext}`;
    note(`renames ${path} → ${to}`);
    // (web/js/rename.js renameSource)
    await this.command(p, 'Rename', async () => {
      await p.page.saveAll();
      let keep = null;
      try {
        await serialDrawings(() => renamePath(pageStore(), PROJECT, path, to, { follow: !p.page.api.following, before: async paths => { keep = await closeTouched(new Set(paths), new Map([[path, to]])); } }));
        await p.page.m.project.reloadProject(false);
      } catch (e) { p.page.say(`ERROR: Rename: ${path}: ${e.message}`, 'err'); await p.page.m.project.reloadProject(false); }
      if (keep) await reopenTouched(keep);
    });
    (this.moves ??= []).push([path, to]);
  }
  async _remove(a, r, p, note) {
    const path = this.file(r, p, f => sharedPath(f) && f !== 'bench.circ.json' && !this.generatedNow(f));
    if (!path) return note('deletes: no file');
    note(`deletes ${path}`);
    // (web/js/design-menus.js deleteFile)
    await this.command(p, 'Delete File', async () => {
      await p.page.saveAll();
      for (const d of [...p.page.docs()]) if (d.path === path) { d.dirty = false; await p.page.m.documents.closeDoc(d); }
      const pj = p.page.S.project;
      pj.files = pj.files.filter(x => x.path !== path);
      p.page.S.project = await p.page.api.saveProject(PROJECT, pj);
      // (what is in it as the person deletes it)
      const seen = [...marksOf(await p.page.api.readFile(PROJECT, path).catch(() => '')), ...marksOf(JSON.stringify(drawingModel(p.page.doc(), path)?.model ?? ''))];
      for (const m of seen) { const k = this.marks.get(m); if (k) k.gone ??= `deleted with ${path} by ${p.name}`; }
      try { await p.page.api.deleteFile(PROJECT, path, { trash: true }); } catch (e) { p.page.say(`ERROR: cannot delete ${path}: ${e.message}`, 'err'); }
      await p.page.m.project.reloadProject();
    });
  }
  async _create(a, r, p, note) {
    const path = r() < 0.5 ? `src/new${a.id}.vhd` : r() < 0.5 ? 'src/same.vhd' : `notes/n${a.id}.txt`, m = this.mark(r, p.name, path, a.id);
    note(`adds ${path} with ${m}`);
    await this.command(p, 'New Source', async () => {
      if (p.page.m['state-files'].filesState.diskTree.includes(path)) { this.marks.delete(m); return; }
      try {
        await p.page.api.writeFile(PROJECT, path, `-- here ${m}\n`);
        if (/\.vhd$/.test(path)) { const pj = p.page.S.project; if (!pj.files.some(f => f.path === path)) pj.files.push({ path, lang: 'vhdl', role: 'design' }); p.page.S.project = await p.page.api.saveProject(PROJECT, pj); }
      } catch (e) { p.page.say(`ERROR: New Source: ${path}: ${e.message}`, 'err'); }
      await p.page.m.project.reloadProject();
      await p.page.open(path);
    });
  }
  async _setting(a, r, p, note) {
    const k = pick(r, ['synthesis', 'place', 'notes']), v = `v${a.id}`;
    note(`sets impl.${k} to ${v}`);
    (this.settings ??= new Map()).set(k, [...(this.settings?.get(k) ?? []), { v, by: p.name }]);
    await this.command(p, 'Properties', async () => {
      const pj = p.page.S.project;
      pj.impl = { ...pj.impl, [k]: v };
      try { p.page.S.project = await p.page.api.saveProject(PROJECT, pj); } catch (e) { p.page.say(`ERROR: Properties: ${e.message}`, 'err'); }
    });
  }
  _offline(a, r, p, note) { const ms = r() < 0.8 ? 500 + r() * 9000 : 20000 + r() * 30000; note(`loses the network for ${(ms / 1000).toFixed(1)} s`); this.world.offline(p.page, ms); }
  _down(a, r, p, note) { const ms = 300 + r() * 4000; note(`Ana's server stops for ${(ms / 1000).toFixed(1)} s`); this.world.down(this.people.get('Ana').page, ms); }
  async _reload(a, r, p, note) {
    const twice = r() < 0.25;
    note(`loads the page again${twice ? ', and again before it is back' : ''}`);
    p.ready = false;   // (that person does nothing else meanwhile)
    await new Promise(res => later(400, res));   // (no hand reloads sooner after typing or drawing)
    const old = p.page;
    old.window.dispatchEvent(new Event('pagehide'));
    for (const d of old.docs()) for (const m of d.dirty && p.role === 'owner' ? marksOf(d.editor?.getValue() ?? JSON.stringify(p.page.m['collab-editor'].modelOf(p.page.m['collab-editor'].editorOf(d)) ?? '')) : []) { const k = this.marks.get(m); if (k?.by === p.name) k.gone ??= 'not saved as the page was loaded again (the browser asked)'; }
    // (the tab's storage as the page leaves it: what still runs of that page here, and not in a browser, writes in it no more)
    const left = page => {
      const { localStorage, sessionStorage } = page.window, session = memStorage();
      for (const [k, v] of sessionStorage.m) session.setItem(k, v);
      page.leave();
      for (const s of page.sockets) s.cut({ clean: true });
      return { storage: localStorage, session, resumed: true };
    };
    let tab = left(old);
    await new Promise(res => later(150 + r() * 1500, res));
    if (twice) {   // (#12008: what the page before kept is there still)
      this.join(p.name, p.role, tab).catch(() => {});
      await new Promise(res => later(20 + r() * 1200, res));
      p.ready = false;
      p.page.window.dispatchEvent(new Event('pagehide'));
      tab = left(p.page);
      await new Promise(res => later(150 + r() * 1500, res));
    }
    await this.join(p.name, p.role, tab);
  }
  async _role(a, r, p, note) {
    const s = p.page.session(), who = s?.peers().find(x => x.name === 'Rui');
    if (!who) return note('changes a role: nobody');
    const down = who.role === 'editor';
    note(`makes Rui ${down ? 'a viewer' : 'an editor'}`);
    this.roles = (this.roles || 0) + 1;
    if (down) this.demoted = clock();
    try { if (down) await s.demote(who.client); else await s.promote(who.client); } catch (e) { p.page.say(`ERROR: Sharing: ${e.message}.`, 'err'); }
  }
  // ---------------------------------------------------------------- what another program does
  async program(a, r, note) {
    const disk = await this.world.disk(), paths = Object.keys(disk).filter(f => sharedPath(f) && !this.generatedNow(f)), hot = this.hot.filter(f => paths.includes(f));
    const path = hot.length && r() < 0.8 ? pick(r, hot) : pick(r, paths);
    const how = r() < 0.55 ? 0 : 200 + r() * 2500, was = disk[path];
    let text;
    if (drawingKind(path)) (this.git ??= new Set()).add(path);
    if (r() < 0.06) { note(`deletes ${path}`); for (const m of marksOf(was)) this.marks.get(m) && (this.marks.get(m).gone ??= 'deleted by Git'); return this.world.write(path, null); }
    if (drawingKind(path)) { const m = JSON.parse(was), what = DRAW[drawingKind(path)]?.change(m, r, { name: set => this.name('Git', path, a.id, set) }); if (!what) return note('nothing'); text = JSON.stringify(m, null, 2); note(`${path}: ${what}${how ? `, read ${Math.round(how)} ms before` : ''}`); }
    else { const at = this.place(r, was), m = this.mark(r, 'Git', path, a.id); text = was.slice(0, at) + m + was.slice(at); note(`puts ${m} at ${at} in ${path}${how ? `, read ${Math.round(how)} ms before` : ''}`); }
    const put = () => this.world.write(path, text, now => { for (const m of marksOf(now)) if (!text.includes(m)) { const k = this.marks.get(m); if (k) k.gone ??= 'written over by Git'; } });
    if (how) later(how, put); else await put();
  }

  // ---------------------------------------------------------------- once settled
  async check() {
    const w = this.world, fault = (kind, text) => w.fault(kind, text), disk = await w.disk(), owner = this.people.get('Ana').page;
    const doc = owner.doc();
    if (!doc) { fault('sharing', 'the owner shares no more'); return; }
    const files = Object.keys(disk).filter(sharedPath).sort(), brief = x => JSON.stringify(String(x)).slice(0, 700);
    const diff = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; let j = 0; while (j < Math.min(x.length, y.length) - i && x.at(-1 - j) === y.at(-1 - j)) j++; return `${JSON.stringify(x.slice(Math.max(0, i - 12), x.length - j + 4))} against ${JSON.stringify(y.slice(Math.max(0, i - 12), y.length - j + 4))}`; };
    // (an editor's text on the disk: the project untrusted)
    const theirs = Object.entries(disk).filter(([p, t]) => sharedPath(p) && marksOf(t).some(m => !['Ana', 'Git', undefined].includes(this.marks.get(m)?.by))).map(([p]) => p);
    if (theirs.length && (await w.store.load(PROJECT)).json.trusted !== false) fault('trust', `the project is trusted with an editor's change in ${theirs.join(', ')}`);
    // the disk and the owner's document
    const shared = d => { const { project, fileTree } = docProject(d); return { project, files: fileTree.filter(sharedPath).sort() }; };
    const mine = shared(doc), json = (await w.store.load(PROJECT)).json;
    if (mine.files.join() !== files.join()) fault('files', `the owner's document has ${mine.files.filter(f => !files.includes(f)).join() || 'no other'}, the disk ${files.filter(f => !mine.files.includes(f)).join() || 'no other'}`);
    for (const f of files) {
      const t = docFile(doc, f);
      if (t === null) continue;
      if (drawingKind(f) ? !sameDrawing(t, disk[f]) : t !== disk[f]) fault('disk', `${f}: the document's is not the disk's: ${diff(t, disk[f])}`);
    }
    const told = pj => JSON.stringify([(pj?.files ?? []).map(x => x.path).sort(), pj?.impl ?? {}, pj?.top, pj?.excluded ?? []]);
    if (told(mine.project) !== told(json)) fault('project', `the owner's document's project ${told(mine.project)}, the disk's ${told(json)}`);
    // every other's
    for (const p of this.people.values()) {
      const d = p.page.doc();
      if (p.out || !d) { fault('sharing', `${p.name} is no longer in`); continue; }
      if (p !== this.people.get('Ana')) {
        const s = p.page.session();
        if (!s || s.closed() || !s.connected()) { fault('sharing', `${p.name} is no longer connected`); continue; }
        const its = shared(d);
        if (its.files.join() !== mine.files.join()) fault('files', `${p.name} has ${its.files.filter(f => !mine.files.includes(f)).join() || 'no other'}, the owner ${mine.files.filter(f => !its.files.includes(f)).join() || 'no other'}`);
        for (const f of its.files) if (mine.files.includes(f) && docFile(d, f) !== docFile(doc, f)) fault('apart', `${f}: ${p.name}'s is not the owner's: ${diff(docFile(d, f), docFile(doc, f))}`);
        if (told(its.project) !== told(mine.project)) fault('project', `${p.name}'s project ${told(its.project)}, the owner's ${told(mine.project)}`);
      }
      // (what the page shows: its open documents, its project)
      const tree = p.page.m['state-files'].filesState.diskTree.filter(sharedPath).sort();
      if (tree.join() !== mine.files.join()) fault('shown', `${p.name}'s page lists ${tree.filter(f => !mine.files.includes(f)).join() || 'no other'}, the project has ${mine.files.filter(f => !tree.includes(f)).join() || 'no other'}`);
      for (const o of p.page.docs()) {
        const now = docFile(doc, o.path), e = p.page.m['collab-editor'].editorOf(o);
        if (now === null) { fault('shown', `${p.name} has ${o.path} open, which is no file`); continue; }
        if (e ? !sameModel(e.current(), KINDS[drawingKind(o.path)].normal(JSON.parse(now))) : o.editor && o.editor.getValue() !== now) fault('shown', `${p.name}'s editor of ${o.path} does not show it: ${e ? diff(drawingText(o.path, e.current()), now) : diff(o.editor.getValue(), now)}`);
        if (o.dirty || o._saving || o._diskHeld) fault('waiting', `${p.name}'s ${o.path} is still ${o._diskHeld ? 'held' : 'not saved'}`);
      }
    }
    // the drawings
    for (const f of files.filter(x => drawingKind(x))) {
      const m = drawingModel(doc, f);
      if (!m) { fault('broken', `${f}: no drawing in the document`); continue; }
      if (m.dropped.length) fault('broken', `${f}: ${m.dropped.map(x => x.id).join()} connected to what is gone`);
      for (const [coll, list] of Object.entries(m.model)) if (Array.isArray(list) && list[0]?.id) { const ids = list.map(x => x.id); if (new Set(ids).size !== ids.length) fault('broken', `${f}: two ${coll} of one id: ${ids.join()}`); }
    }
    for (const f of files.filter(x => drawingKind(x))) {
      let gen; try { gen = JSON.parse(disk[f]).generatedFile; } catch { fault('broken', `${f}: not JSON`); continue; }
      if (!gen || this.git?.has(f)) continue;
      if (disk[gen] === undefined) { fault('hdl', `${f}: its HDL file ${gen} is not there`); continue; }
      let made = null;
      const store = { readProject: async () => json, fileTree: async () => Object.keys(disk), readFile: async (_n, p) => { if (disk[p] === undefined) throw new Error('no file'); return disk[p]; }, readSources: async () => json.files.map(x => ({ ...x, text: disk[x.path] })), writeFile: async (_n, _p, t) => { made = t; }, deleteFile: async () => {} };
      const s = await syncDrawing(store, PROJECT, f).catch(e => ({ stale: e.message }));
      // (its comments left out: they name the drawing's file, which a rename leaves as it was, the owner's own too)
      if (s?.written && code(made) !== code(disk[gen])) fault('hdl', `${f}: ${gen} is not made from it as it is now`);
    }
    // the marks: each once, or taken off, or said
    const where = new Map();
    for (const [f, t] of Object.entries(disk)) if (!this.generatedNow(f)) for (const m of marksOf(t)) where.set(m, [...(where.get(m) ?? []), f]);
    for (const [m, k] of this.marks) {
      const at = where.get(m) ?? [];
      if (at.filter(f => !/\.late(-\d+)?\./.test(f)).length > 1 && !/^M/.test(m) && !w.dialogs.some(d => d.title === 'File Changed on Disk')) fault('twice', `${m} (${k.by}'s, action ${k.id}) is ${at.length} times: ${at.join(', ')}`);
      if (at.length || k.gone) continue;
      // (one value of two set at the same moment, or of an object another deleted: docs/PROJECT.md, #9379)
      if (k.set && this.edits.some(e => e.by !== k.by && e.over === undefined && this.namesOf(e.path).includes(k.path))) { this.allowed('one field', m); continue; }
      const by = this.people.get(k.by), names = this.namesOf(k.path), says = p => p?.said.some(s => s.t >= k.t - 50 && names.some(n => s.text.includes(n)) && /WARNING|ERROR/.test(s.text));
      if (this.demoted !== undefined && k.by === 'Rui') { this.allowed('role', m); continue; }
      // (the owner chose the disk's version of the file: what the project had of it goes, #11945)
      if (w.dialogs.some(d => d.title === 'File Changed on Disk' && d.answer === 'Load from Disk' && d.t >= k.t - 5000 && w.external.some(e => names.includes(e.path)))) { this.allowed('chosen', m); continue; }
      if (says(by)) { this.allowed('told', m); continue; }
      const asked = w.dialogs.find(d => d.title === 'File Changed on Disk' && d.t >= k.t - 5000);
      if (asked && (k.by === 'Ana' || k.by === 'Git')) { this.allowed('asked', m); continue; }
      if ([...this.people.values()].some(says)) { fault('unsaid', `${m} (${k.by}'s, action ${k.id}, in ${k.path}) is lost, and only another was told`); continue; }
      fault('lost', `${m} (${k.by}'s, action ${k.id}, in ${k.path}) is nowhere, and nobody was told`);
    }
    // the questions
    for (const d of w.dialogs) if (d.title === 'File Changed on Disk' && !w.external.length && !this.actions.some(a => /remove|rename|undoes/.test(a.op))) fault('asked', `${d.page} was asked which version of a file to keep, no other program having written`);
    for (const d of w.dialogs) if (d.open) fault('waiting', `${d.page} is still asked: ${d.title}`);
    for (const [k, l] of this.settings ?? []) if (!l.some(x => x.v === json.impl?.[k]) && !this.demoted) fault('lost', `impl.${k} is ${json.impl?.[k]}, none of ${l.map(x => x.v).join()}`);
    for (const p of this.people.values()) for (const s of p.said) if (s.cls === 'err') this.allowed(`error line: ${s.text.replace(/[\w/.-]+\.(vhd|v|json|txt|ucf)/g, 'F').slice(0, 90)}`, p.name);
    void brief;
  }
  namesOf(path) { const out = [path]; for (const [a, b] of this.moves ?? []) if (out.includes(a)) out.push(b); return out; }
  allowed(why, m) { (this.why ??= {})[why] = (this.why[why] ?? 0) + 1; void m; }
}

/** The sequence `actions` of the seed played: { faults: [{ t, kind, text }], done (what each did), overlaps, said, … }. */
export async function play(seed, actions = null, opts = {}) {
  const run = new Run(seed, actions ?? sequence(seed, opts), opts), t0 = real.now();
  const crash = e => run.world?.crash(e) ?? (() => { throw e; })();
  process.on('unhandledRejection', crash);
  try {
    await run.play();
    await run.check();
  } catch (e) { run.world.crash(e); } finally { process.off('unhandledRejection', crash); run.world?.close(); }
  const w = run.world;
  return { seed, actions: run.actions, faults: w.faults, done: run.done, overlaps: run.overlaps, marks: run.marks.size, why: run.why ?? {}, dialogs: w.dialogs, said: Object.fromEntries([...run.people].map(([n, p]) => [n, p.said])), events: w.events, ms: real.now() - t0 };
}

/** The shortest part of `actions` with a fault of the same kind: actions taken off as long as it stays. */
export async function shrink(seed, actions, opts = {}, kind = null) {
  let best = actions;
  const bad = async l => { const r = await play(seed, l, opts); return r.faults.some(f => (kind ? f.kind === kind : true)); };
  for (let size = Math.ceil(best.length / 2); size >= 1; size = size > 1 ? Math.ceil(size / 2) : 0) {
    for (let i = 0; i < best.length;) {
      const less = [...best.slice(0, i), ...best.slice(i + size)];
      if (less.length < best.length && less.length && await bad(less)) best = less; else i += size;
    }
  }
  return best;
}

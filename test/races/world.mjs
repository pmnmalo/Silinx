// The world of the random search of live sharing's races: the network, the server with the owner's project folder, and the
// participants' pages (test/races/pages.mjs) in one process, on a clock of its own (test/races/env.mjs).
// - The network: a WebSocket to the server's relay (core/collab-room.js, the real one) gives its messages in their order,
//   each later than sent; a connection lost loses those on their way, and each end learns of it in its own time, as TCP
//   does. A page's HTTP requests go apart: two at once may reach the server, and be answered, in either order.
// - The disk: the project's store of the browser edition (web/js/project-store.js projectOps, the same rules and
//   messages as the server's) over a memory storage; one operation at a time. Another program writes the files straight; the
//   server's watch tells the owner's page of it at its next look (500 ms), but not of a file the server wrote since.
import { begin, end, clock, later, next, quiet, rng, real } from './env.mjs';
import { blank, newPage } from './pages.mjs';
import { memStorage } from '../fixtures/mem-storage.js';
import { EditorState, Transaction, Compartment, EditorSelection } from '@codemirror/state';
import { history as undoHistory, undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { EditorView } from './view.mjs';
import { browserStore, projectOps } from '../../web/js/project-store.js';
import { collabRooms, fail } from '../../core/collab-room.js';
import { RELAY_LIMITS, BUSY } from '../../server/collab-relay.js';
import { ownTexts, textTag, rewriteOf } from '../../core/text-tag.js';
import { revisionedSaves } from '../../core/project-desc-merge.js';

const P = 'lab';
export { P as PROJECT };

/** How long a message takes: mostly tens of ms, now and then a second or more. */
const delays = r => { const x = r(); return x < 0.75 ? 4 + r() * 70 : x < 0.95 ? 80 + r() * 500 : 600 + r() * 2500; };

export class World {
  constructor(seed, files, { json, wild = 1, limits = {} } = {}) {
    this.seed = seed; this.wild = wild;
    this.pages = []; this.faults = []; this.notes = []; this.dialogs = []; this.external = [];
    this.storage = memStorage();
    this.store = browserStore(() => this.storage);
    this.ops = projectOps(() => this.store);
    this.files = files; this.json = json;
    this.streams = new Map();
    this.sockets = 0;
    this.lost = 0;
    this.limits = { ...RELAY_LIMITS, ...limits };
    this.starting = 0; this.busy = 0; this.perAddress = Infinity;   // (the connections waiting for their first message, those refused, how many may wait)
  }
  /** A stream of random numbers of its own, the same whatever else the sequence holds. */
  rand(name) { if (!this.streams.has(name)) this.streams.set(name, rng(`${this.seed}/${name}`)); return this.streams.get(name); }
  delay(name) { return delays(this.rand(name)) * this.wild; }
  fault(kind, text) { this.faults.push({ t: Math.round(clock()), kind, text }); }

  async open() {
    begin(this.seed);
    this.relay = collabRooms({ limits: this.limits });
    // (read once by each session: its sockets are its own page's, so that what still runs of a page loaded again opens none for the new one)
    const Socket = this.socketClass();
    Object.defineProperty(globalThis, 'WebSocket', { configurable: true, get: () => class extends Socket { static page = null; } });
    await this.store.create(P, this.json, this.files);
    this.written = new Map();   // (path -> whether the server wrote it last)
    this.snap = await this.disk();
    this.line = Promise.resolve();
  }
  close() { for (const p of this.pages) p.gone = true; end(); }

  // ---------------------------------------------------------------- the clock
  /** The world until `t`: each event in its turn, everything it starts done before the next. */
  async until(t, each = null) {
    for (let e; (e = next(t));) {
      try { const r = e.fn(); r?.catch?.(x => this.crash(x)); } catch (x) { this.crash(x); }
      await quiet();
      this.events = (this.events || 0) + 1;
      if (each) await each(e);
    }
    const e = later(t - clock(), () => {}); next(t); e.off = true;
  }
  crash(e) { this.fault('error', String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); }

  // ---------------------------------------------------------------- the network
  socketClass() {
    const world = this;
    return class RaceSocket extends EventTarget {
      constructor(url) {
        super();
        const u = new URL(url), page = new.target.page ??= world.pages.findLast(p => p.host === u.host);
        const name = `ws/${page?.name}`, id = ++world.sockets;
        this.readyState = 0; this.binaryType = 'arraybuffer'; this.protocol = 'silinx-collab'; this.id = id;
        this.page = page;
        const room = { readyState: 1, bufferedAmount: 0 };
        let toRoom = 0, toPage = 0, dead = false, peer = null, joined = false;
        const copy = d => (typeof d === 'string' ? d : new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : d.slice()));
        const event = (type, props) => { const e = Object.assign(new Event(type), props); this.dispatchEvent(e); this[`on${type}`]?.(e); };
        const pageEnd = (code, reason) => { if (this.readyState === 3) return; this.readyState = 3; if (!page?.gone) event('close', { code, reason, wasClean: code !== 1006 }); };
        const roomEnd = () => { if (room.readyState === 3) return; room.readyState = 3; if (joined) peer.close(); };
        // (in order, each no sooner than the one before)
        const at = (last, ms) => Math.max(last, clock() + ms);
        const up = fn => { toRoom = at(toRoom, world.delay(name)); later(toRoom - clock(), () => { if (!dead) fn(); }); };
        const down = fn => { toPage = at(toPage, world.delay(name)); later(toPage - clock(), () => { if (!dead) fn(); }); };
        /** The connection lost: what is on its way with it; each end told later. */
        this.cut = ({ clean = false } = {}) => {
          if (dead || this.readyState === 3) return;
          dead = true; world.lost++;
          later(world.delay(name), () => pageEnd(1006, ''));
          // (with no word, the relay sees it at its second ping with no answer: server/collab-relay.js)
          later(!clean && world.rand(name)() < 0.3 ? 5000 + world.rand(name)() * 55000 : world.delay(name), roomEnd);
        };
        this.send = data => { if (this.readyState === 0) throw new Error('not open yet'); if (this.readyState !== 1) return; const d = copy(data); up(() => peer.message(typeof d === 'string' ? d : Buffer.from(d.buffer, d.byteOffset, d.byteLength), typeof d !== 'string')); };
        this.close = (code = 1000, reason = '') => { if (this.readyState >= 2) return; this.readyState = 2; up(() => roomEnd()); later(world.delay(name), () => pageEnd(code, reason)); };
        room.send = data => { if (room.readyState !== 1) return; const d = copy(data); down(() => { if (this.readyState === 1 && !page?.gone) event('message', { data: typeof d === 'string' ? d : d.buffer }); }); };
        room.close = (code = 1000, reason = '') => { if (room.readyState !== 1) return; room.readyState = 2; down(() => { this.readyState = 2; pageEnd(code, reason); }); later(world.delay(name), roomEnd); };
        room.terminate = () => room.close(1006, '');
        page?.sockets.add(this);
        up(() => {
          if (!page || page.offline || page.gone) { dead = true; pageEnd(1006, ''); return; }
          joined = true;
          const role = /share/.test(u.pathname) ? 'owner' : 'follower';
          // (the server's rule, server/collab-relay.js welcome: `perAddress` connections of one address at most wait for their first message;
          // here everybody is at one)
          if (role === 'follower' && world.starting >= world.perAddress) {
            world.busy++; joined = false; peer = { message() {}, close() {} };
            down(() => { this.readyState = 1; event('open'); });
            fail(room, BUSY);
            return;
          }
          const real = world.relay.welcome(room, role);
          let first = role === 'follower';
          const started = () => { if (first) { first = false; world.starting--; } };
          if (first) world.starting++;
          peer = { message: (...a) => { started(); return real.message(...a); }, close: () => { started(); return real.close(); } };
          down(() => { this.readyState = 1; event('open'); });
        });
        if (page?.offline) later(200, () => { dead = true; pageEnd(1006, ''); });
      }
    };
  }
  /** `page` with no network for `ms`: its connections lost, its new ones refused. */
  offline(page, ms) {
    page.offline = (page.offline || 0) + 1;
    for (const s of page.sockets) s.cut();
    page.sockets.clear();
    this.back = Math.max(this.back ?? 0, clock() + ms);
    later(ms, () => { page.offline--; });
  }

  /** `page`'s own server (on its computer: the network's loss does not touch it) stopped for `ms`. */
  down(page, ms) { page.down = (page.down || 0) + 1; this.back = Math.max(this.back ?? 0, clock() + ms); later(ms, () => { page.down--; }); }

  // ---------------------------------------------------------------- the server and the disk
  /** The project's files on the disk now: { path: text } (silinx.json aside). */
  async disk() { return { ...(await this.store.load(P)).files }; }
  /** A request of `page`: done at the server after a while, answered after another. */
  request(page, what, fn) {
    const name = `http/${page.name}`, r = this.rand(name);
    return new Promise((resolve, reject) => {
      const off = () => reject(Object.assign(new Error('the Silinx server is not running'), { offline: true }));
      if (page.down) { later(20, off); return; }
      later(this.delay(name), () => {
        if (page.failing && what.startsWith('PUT') && r() < page.failing) { later(5, () => reject(Object.assign(new Error('ENOSPC: no space left on device'), { status: 500 }))); return; }
        const run = this.line.then(fn).then(v => ({ v }), e => ({ e }));
        this.line = run;
        run.then(a => later(this.delay(name), () => { if (page.gone) return; if (a.e) reject(a.e); else resolve(structuredClone(a.v)); }));
      });
    });
  }
  /** What the owner's page has of the server: web/js/api.js's functions of a project, over this server. */
  api(page) {
    const own = ownTexts(), ops = this.ops, wrote = p => this.written.set(p, true);
    const req = (what, fn) => this.request(page, what, fn);
    const saves = revisionedSaves((name, body, etag) => own.send((async () => {
      const { saved, tag, w } = await req('PUT project', async () => { const s = await ops.saveProject(name, body, { ifMatch: etag }), w = rewriteOf(s); if (w) wrote('bench.circ.json'); return { saved: s, tag: ops.etagOf(s), w }; })
        .catch(e => { throw e; });
      if (w) own.rewrote(name, 'bench.circ.json', w);
      return { saved, etag: tag };
    })(), name, 'bench.circ.json'));
    return {
      collab: true, collabToken: async () => 'token', collabRelays: async () => [],
      project: async (name) => { const { pj, tag } = await req('GET project', async () => { const pj = await ops.project(name, { asIs: true }); return { pj, tag: ops.etagOf(pj) }; }); saves.read(name, tag, pj); return pj; },
      saveProject: saves.save,
      readFile: (name, path, { ifAny = false } = {}) => own.read(name, path, () => req(`GET ${path}`, () => ops.readFile(name, path).catch(e => { if (ifAny && e.status === 404) return null; throw e; }))),
      readFileBytes: (name, path) => req(`GET ${path}`, async () => new TextEncoder().encode(await ops.readFile(name, path))),
      writeFile: (name, path, text, { ifMatch = null } = {}) => own.send(req(`PUT ${path}`, async () => { const r = await ops.writeFile(name, path, text, { ifMatch }); wrote(path); return r; }).then(r => own.note(name, path, r)), name, path),
      ownTag: own.of, ownSent: own.sent,
      renameFile: (name, a, b) => req(`POST rename ${a}`, async () => { const r = await ops.renameFile(name, a, b); wrote(a); wrote(b); return r; }),
      deleteFile: (name, path, opts = {}) => req(`DELETE ${path}`, async () => { const r = await ops.deleteFile(name, path, { ...opts, mustExist: true }); wrote(path); return r; }),
      sources: name => own.readAll(name, () => req('GET sources', () => ops.sources(name))),
      listVersions: async () => ({ versions: [] }), saveVersion: async () => ({ id: 'v' }),
      events: (name, onEvent, signal) => new Promise(resolve => {
        const known = { snap: null }, r = this.rand(`watch/${page.name}`);
        let stopped = false;
        signal?.addEventListener('abort', () => { stopped = true; resolve(); });
        const look = async () => {
          if (stopped || page.gone) return;
          const now = await this.disk(), changes = [];
          for (const p of Object.keys(now)) if (known.snap[p] === undefined) changes.push({ path: p, kind: 'created' }); else if (known.snap[p] !== now[p]) changes.push({ path: p, kind: 'changed' });
          for (const p of Object.keys(known.snap)) if (now[p] === undefined) changes.push({ path: p, kind: 'deleted' });
          known.snap = now;
          const told = changes.filter(c => this.written.get(c.path) !== true);
          if (told.length) later(this.delay(`watch/${page.name}`), () => { if (!stopped) onEvent({ project: name, changes: told }); });
          later(500, look);
        };
        later(5, async () => { known.snap = await this.disk(); later(this.delay(`watch/${page.name}`), () => { if (!stopped) onEvent({ project: name, watching: true }); }); later(500 * r(), look); });
      }),
    };
  }
  /** Another program's write of a file (null: deleted), at once on the disk. */
  async write(path, text, over = () => {}) {
    this.line = this.line.then(async () => { over((await this.disk())[path]); if (text === null) await this.store.removePath(P, path); else await this.store.writeFile(P, path, text); this.written.set(path, false); });
    await this.line;
    this.external.push({ t: clock(), path, text });
  }

  // ---------------------------------------------------------------- the pages
  page(name, { href, storage, session, role }) {
    const world = this, host = new URL(href).host;
    const page = { name, host, role, sockets: new Set(), offline: 0, said: [], world };
    const say = (text, cls = '') => page.said.push({ t: Math.round(clock()), text: String(text), cls });
    const S = { project: null };
    const lazy = (get) => new Proxy({}, { get: (_t, k) => (...a) => get()[k]?.(...a) });
    const docs = f => (...a) => page.m.documents[f](...a);
    const dialog = (opts) => new Promise((resolve, reject) => {
      const r = world.rand(`dialog/${name}`), d = { t: Math.round(clock()), page: name, title: opts.title, open: true };
      world.dialogs.push(d);
      const follow = opts.title === 'Follow a Shared Project';
      later(follow ? 10 : 400 + r() * 4000, async () => {
        try {
          const b = follow ? opts.buttons[0] : opts.buttons[Math.floor(r() * 2)];
          d.open = false; d.answer = b.label;
          resolve(follow ? name : typeof b.value === 'function' ? await b.value() : b.value);
        } catch (e) { reject(e); }
      });
    });
    const p = newPage({ href, storage, session, over: {
      'app.js': {
        S, app: { openFile: (...a) => page.m['text-doc'].openFile(...a), setDirty: docs('setDirty'), get history() { return page.hist; } }, history: lazy(() => page.hist),
        activateDoc: docs('activateDoc'), closeDoc: docs('closeDoc'), openDoc: docs('openDoc'), findDoc: docs('findDoc'), closeDocByPath: docs('closeDocByPath'), flushDoc: docs('flushDoc'), setDirty: docs('setDirty'),
        openFile: (...a) => page.m['text-doc'].openFile(...a), circuitsReady: async () => {}, compileProject() {}, fixMissingTops: async () => {}, hdlInProject: () => true,
      },
      'api.js': { api: page.api = {}, NOT_RUNNING: '' },
      'console.js': { log: say, appLog: say, uiLog: say, logError: t => say(`ERROR: ${t}`, 'err'), logWarning: t => say(`WARNING: ${t}`, 'warn'), commandError: (c, t) => say(`ERROR: ${c}: ${t}`, 'err'), commandWarning: (c, t) => say(`WARNING: ${c}: ${t}`, 'warn'), commandInfo: (c, t) => say(`${c}: ${t}`), trustAction: () => null },
      'ui.js': { h: () => blank(), dialog, confirmDlg: async (t, q) => { world.dialogs.push({ t: Math.round(clock()), page: name, title: t, text: q, answer: 'Yes' }); return true; }, popupMenu() {}, longPressMenu() {} },
      'dom.js': { h: () => blank() },
      'editor.js': { createEditor: (_el, o) => textEditor(page, o), viewMenu: () => ({ el: blank() }), tryButton: () => null, tryHdlButton: () => null },
      'fsm-editor.js': { mountFsmEditor: (_el, o) => page.drawing('fsm', o), clone: x => structuredClone(x), FSM_ENCODING_NAMES: {} },
      'asm-editor.js': { mountAsmEditor: (_el, o) => page.drawing('asm', o) },
      'petri-editor.js': { mountPetriEditor: (_el, o) => page.drawing('pn', o) },
      'sch-editor.js': { mountSchEditor: (_el, o) => page.drawing('sch', o) },
      'editor-problems.js': { editorProblems: () => ({ set() {}, log() {}, clear() {} }) },
      'file-kind-icons.js': { fileKind: () => ({ icon: '' }) },
      'design.js': { projectSaved: async () => {}, projectSavesCount: () => 0, saveProjectJson: async () => { S.project = await page.api.saveProject(S.project.name, S.project); }, renderHierarchy() {}, serialOp: fn => fn() },
      'processes.js': { saveAll: async () => { let ok = true; for (const d of page.docs()) if (!await page.m.documents.flushDoc(d)) ok = false; return ok; }, markStale() {}, restoreImplStatus: async () => {}, saveImplStatus: async () => {}, renderProcesses() {} },
      'collab-activity.js': { ownerActivity: () => ({ publish() {}, stop() {} }), followState: () => ({ forget() {} }), followActivity: async () => {}, watchOwnActions() {} },
      'view-state.js': { liveKeyOf: d => d?.id ?? null, saveViewState() {}, viewLeaving() {}, viewOpening() {}, dropLateDocs() {} },
      'collab-select-draw.js': { selectionOfDoc: () => null, showPeerSelection() {} },
      'relay-setting.js': { savedRelay: () => ({}) },
      'split-view.js': { splitClosed: () => null, tabTip: () => '', splitItems: () => [], placeSplit() {}, splitState: () => ({}), tabInSight() {} },
      'open-editor.js': { docEditorItems: () => [] },
      'top-sources.js': { projectLib: () => ({}), topSources: () => [] },
      'i18n.js': { t: x => x },
      'notation.js': { getNotation: () => undefined },
      'project-gate.js': { projectsLeft: () => 0, changing: fn => fn, commandsEnded: async () => {} },
      'drawing-check.js': { checkWhenQuiet() {} },
      'sim-status.js': { loadSimStatus: async () => {} },
    } });
    Object.assign(page, { n: p.n, window: p.window, S, say, leave: () => { page.gone = true; page.window.document.visibilityState = 'hidden'; } });
    page.load = async () => {
      page.m = {};
      for (const m of ['state-docs', 'state-files', 'state-design', 'state-sync', 'documents', 'text-doc', 'drawings', 'project', 'project-watch', 'docs-written', 'history', 'history-shared', 'page-store', 'rename', 'fsm-history', 'collab-state', 'collab-resume', 'collab-share', 'collab-follow', 'collab-versions', 'collab-editor']) page.m[m] = await p.load(`${m}.js`);
      const st = page.m;
      Object.assign(st['state-files'].filesState, { diskTree: [], fileTree: [] });
      Object.assign(st['state-design'].designState, { sources: [], modules: [], viewTexts: {}, symbolFiles: {}, schOwners: {}, hdlToSch: {}, viewModule: {} });
      page.hist = st.history.createHistory(page.api, { project: () => S.project?.name, files: () => st['state-files'].filesState.diskTree || [], settings: () => { if (!S.project) return null; const pj = { ...S.project }; delete pj.fileTree; return JSON.stringify(pj); },
        flush: () => page.saveAll(), ...st['history-shared'].sharedUndo(() => S.project?.name), before: async () => true, restored: async (_e, paths) => page.reopen(paths), changed() {}, converted() {}, notRemoved() {}, written: paths => st['docs-written'].followWritten(paths), refused: () => false });
    };
    page.docs = () => page.m['state-docs'].docsState.docs;
    page.saveAll = async () => { for (const d of page.docs()) await page.m.documents.flushDoc(d); };
    page.reopen = async (paths) => {
      const open = page.docs().filter(d => paths.includes(d.path)).map(d => d.path);
      for (const d of [...page.docs()]) if (open.includes(d.path)) { d.dirty = false; await page.m.documents.closeDoc(d); }
      await page.m.project.reloadProject();
      for (const f of open) if (page.m['state-files'].filesState.fileTree.includes(f)) await page.open(f);
    };
    page.open = path => page.m['text-doc'].openFile(path);
    page.drawing = (kind, o) => drawingEditor(page, kind, o);
    page.session = () => page.m?.['collab-state'].collab.session ?? null;
    page.doc = () => page.session()?.doc ?? page.lastDoc ?? null;
    /** The project opened on the page: read, watched. */
    page.openProject = async name => { S.project = await page.api.project(name); await page.m.project.reloadProject(); await page.m['project-watch'].watchProject(name); };
    this.pages.push(page);
    return page;
  }
}

/** web/js/editor.js's text editor without its view: its text, its clean text, its history, its cursor. */
function textEditor(page, { text = '', readOnly = false, onChange }) {
  const ro = new Compartment();
  let view = null, cleanDoc = null;
  view = new EditorView({ doc: text, extensions: [undoHistory(), ro.of(EditorState.readOnly.of(readOnly)), EditorView.updateListener.of(u => {
    if (u.docChanged) onChange?.({ user: u.transactions.some(tr => !!tr.annotation(Transaction.userEvent)) });
  })] });
  cleanDoc = view.state.doc;
  return {
    view, status: blank(), text: true,
    getValue: () => view.state.doc.toString(),
    setValue: v => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } }),
    markClean: (t = null) => { cleanDoc = t === null ? view.state.doc : view.state.toText(t); },
    isClean: () => view.state.doc.eq(cleanDoc),
    cleanText: () => cleanDoc.toString(),
    readOnly: () => view.state.readOnly,
    setReadOnly: v => view.dispatch({ effects: ro.reconfigure(EditorState.readOnly.of(!!v)) }),
    setDiagnostics() {}, refresh() {}, setPeers() {}, setPeerSelection() {}, gotoLine() {}, exec() {}, liveCheck() {},
    getCursor: () => { const at = view.state.selection.main.head, l = view.state.doc.lineAt(at); return { line: l.number - 1, ch: at - l.from }; },
    setCursor: ({ line, ch = 0 }) => { const l = view.state.doc.line(Math.min(view.state.doc.lines, Math.max(1, line + 1))); view.dispatch({ selection: EditorSelection.cursor(Math.min(l.to, l.from + ch)) }); },
    /** What the user types: `insert` over [from, to). */
    type: (from, to, insert, userEvent = 'input.type') => view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent }),
    undo: () => undo(view), redo: () => redo(view), canUndo: () => undoDepth(view.state) > 0, canRedo: () => redoDepth(view.state) > 0,
    destroy: () => view.destroy(),
  };
}

/** A drawing's editor without its canvas: its model, its history as web/js/fsm-history.js keeps every editor's (commit,
 *  its own undo steps or the shared ones, onChange told 250 ms later), what the binding asks of it. */
function drawingEditor(page, kind, { model, doc, onChange, readOnly = false }) {
  const { normal } = page.world.kinds[kind];
  let M = normal(structuredClone(model ?? doc)), shared = null, hist = [JSON.stringify(M)], hi = 0, timer = null, gone = false, held = 0;
  const changed = () => { clearTimeout(timer); timer = setTimeout(() => { if (!gone) onChange?.(structuredClone(M)); }, 250); };
  const commit = m => {
    M = normal(m);
    const snap = JSON.stringify(M);
    if (snap === hist[hi]) return false;
    if (shared) { hist = [snap]; hi = 0; shared.push(structuredClone(M)); } else { hist = [...hist.slice(0, hi + 1), snap]; hi++; }
    changed();
    return true;
  };
  const restore = i => { hi = i; M = JSON.parse(hist[hi]); changed(); };
  const get = () => structuredClone(M);
  return {
    ...(kind === 'sch' ? { getDoc: get } : { getModel: get }), current: get, readOnly: () => readOnly, commit,
    applyModel(m, { mine = false } = {}) { M = normal(structuredClone(m)); hist = [JSON.stringify(M)]; hi = 0; if (mine) changed(); },
    setShared(s) { shared = s; hist = [JSON.stringify(M)]; hi = 0; },
    busy: () => clock() < held, hold: ms => { held = clock() + ms; },
    undo: () => { if (shared) shared.undo(); else if (hi > 0) restore(hi - 1); }, redo: () => { if (shared) shared.redo(); else if (hi < hist.length - 1) restore(hi + 1); },
    canUndo: () => (shared ? shared.canUndo() : hi > 0), shared: () => !!shared,
    refreshLink() {}, check() {}, destroy: () => { gone = true; clearTimeout(timer); },
  };
}
export { textTag, real };

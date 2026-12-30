// The open projects watched (#2843): what another process changes in a project's folder (the MCP server,
// `silinx mcp`, an editor, git) is told to the pages that have it open (GET /api/projects/:p/events), so
// that they show it without opening the project again.
//
// A project is watched while a page listens to it: its files are looked at every `interval` ms (their size and
// time; a poll, the same on every system, where fs.watch is not; a big project's less often, its looks SLOW times
// their length apart at least, #4775), the build's outputs aside but its summary (build/reports.json) and the
// processes' marks (build/silinx-status.json). The changes this server makes itself (the page's own requests, its
// runs) are not told: while one of them runs the project is held, and once it ends
// what it changed is taken as known, silently. Known by what this server wrote (server/own-writes.js, #4726): a change
// made meanwhile that is not one of its writes (the MCP server's, an editor's) is told to every page, the one that asked
// too; a run's build summary is its own. A request whose writes are not all recorded (git's, a merge's, an import's:
// not `known`) takes every change made while it runs for its own, as before. A request that names its page (X-Silinx-Client, #3972) is known to
// that page only: what it changed is told to the project's other pages (another tab on the same project).
// A Git command of a page's (a pull, a branch switched to or merged in) holds nothing: the project is looked at once it
// ended, and the files it wrote (server/git-told.js) are told to that page with the command's name, any other change as
// another process's (#9544).
import fs from 'node:fs/promises';
import path from 'node:path';
import { isOwnChange } from './own-writes.js';
import { mapLimit, filesOf } from './concurrent.js';
import { diffScans } from '../core/scan-diff.js';

/** The build's files told: the Design Summary of the last run, the processes' marks the page saved, its simulations' (#11307). */
export const BUILD_WATCHED = ['build/reports.json', 'build/silinx-status.json', 'build/simulation.json'];

// the project's files as the Files page lists them (server/projects.js's walk, hidden files and build/ aside),
// with the build's files above: rel -> 'size:mtime'; its folders read and its files statted a few at a time (#4775)
async function scan(dir) {
  const out = new Map();
  const files = await filesOf(dir, { skip: (name, rel) => name.startsWith('.') || rel === 'build' });
  const stamps = await mapLimit([...files, ...BUILD_WATCHED], 32, async rel => {
    const st = await fs.stat(path.join(dir, rel)).catch(() => null);
    return st?.isFile() ? `${st.size}:${st.mtimeMs}` : null;
  });
  [...files, ...BUILD_WATCHED].forEach((rel, i) => { if (stamps[i]) out.set(rel, stamps[i]); });
  return out;
}

export { diffScans };   // (core/scan-diff.js: the browser edition's too, web/js/folder-watch.js)

/**
 * A watcher of the projects: dirOf(name) is a project's folder; busy(name), whether this server runs something
 * in it now (a run: its changes are its own).
 *   subscribe(name, onChange, { client }) -> unsubscribe; onChange({ project, changes, tab }) (tab: another page's)
 *   hold(name, client, { known }) -> release: the changes made until release() are this server's own: not told to the
 *     page `client` (the page that asked), told to the project's other pages that name theirs; a hold of no page's, to
 *     none. known: only those this server recorded writing (server/own-writes.js), another process's told to all
 *   command(name, client, { command, mine }) -> Promise<end>: a Git command of the page `client` starts: the project not
 *     looked at until end(), then the changes mine(changes) says are its own told to that page with `command`, the others
 *     without; the project's other pages told them all, as another process's (#9544)
 *   acquire(name, client) -> Promise<release>: hold(), once the other pages' holds of the project ended and what they
 *     changed was read (two tabs' requests at once: each one's told to the other, #3972); after `wait` ms, held anyway,
 *     what the overlapping holds changed then told to both pages (#4873)
 */
// the timer's next look after SLOW times the last one's length at least
const SLOW = 4;

export function createProjectWatcher({ dirOf, busy = () => false, interval = 500, scanDir = scan, wait = 2000, ownChange = isOwnChange } = {}) {
  // key -> how many Git commands run in it, watched yet or not: a page may listen only once its command runs (Open and
  // Pull), or leave the project and open it again meanwhile (#9901)
  const commands = new Map(), running = name => commands.get(keyOf(name)) || 0;
  // key -> the holds of it not released yet, watched yet or not (#10226): a page that listens once its request runs is not
  // told of what that request writes
  const holding = new Map();
  const watched = new Map();   // key -> { name, dir, listeners, snap, holds, writers, timer, inflight, next, wasBusy, resync, releases, ready }
  const NOBODY = Symbol('a hold of no page');
  const keyOf = name => String(name).toLowerCase();   // (case-insensitive file systems: one folder)

  // one look at a time; asked while one runs (a release, a check): another one after it (the timer's: skipped)
  function poll(w, { after = true } = {}) {
    if (w.inflight) return after ? (w.next ||= w.inflight.then(() => { w.next = null; return poll(w); })) : w.inflight;
    w.inflight = look(w).finally(() => { w.inflight = null; });
    return w.inflight;
  }
  async function look(w) {
    await w.ready;
    if (running(w.name)) return;   // (a Git command running: looked at once it ended, #9544)
    const ranBefore = busy(w.name), heldBefore = w.holds > 0 || ranBefore, releases = w.releases;
    const opaqueBefore = w.opaque > 0 || w.opaqueResync, opaqueReleases = w.opaqueReleases;
    const t0 = Date.now();
    const now = await scanDir(w.dir);
    if (running(w.name)) return;
    w.lookedAt = Date.now(); w.took = w.lookedAt - t0;
    const ran = ranBefore || busy(w.name), held = heldBefore || w.holds > 0 || ran;   // (held during the scan: its files may be our own)
    const opaque = opaqueBefore || w.opaque > 0;
    let changes = diffScans(w.snap, now);
    w.snap = now;
    for (const c of w.ended.splice(0)) changes = await tellCommand(w, changes, c);
    // held, or just released by a run: what changed is known, not told; released during the scan, the scan may have
    // read the folder before the request's writes: the next look too (#2913). The requests' changes are told to the
    // pages that did not ask (#3972); a run's to none
    if (held || w.wasBusy || w.resync) {
      // (what this server did not write: another process's, told to every page)
      const foreign = opaque ? [] : await notOwn(w, changes, ran || w.wasBusy);
      const own = foreign.length ? changes.filter(c => !foreign.includes(c)) : changes;
      // (two pages' requests at once, one held after waiting `wait`: their changes not told apart, told to both, #4873;
      // a page whose editor shows the disk's text already reloads nothing)
      const overlap = w.writers.size > 1;
      if (!ran && !w.wasBusy && !w.writers.has(NOBODY)) tell(w, own, client => client != null && (overlap || !w.writers.has(client)), { tab: true });
      tell(w, foreign, () => true);
      w.wasBusy = held && busy(w.name); w.resync = w.releases !== releases;
      w.opaqueResync = w.opaque > 0 || w.opaqueReleases !== opaqueReleases;
      if (!w.holds && !w.resync) { w.writers.clear(); wake(w); }   // (all they wrote read, and told unless a run's)
      return;
    }
    w.writers.clear();
    tell(w, changes, () => true);
    await notOwn(w, changes, false);   // (another process's text over the server's own: its record dropped, #11937)
  }
  // a Git command's changes told to the page that asked with its name, to the others as another process's -> the rest
  async function tellCommand(w, changes, { client, command, mine }) {
    const own = new Set(await mine(changes).catch(() => []));
    const done = changes.filter(c => own.has(c));
    tell(w, done, c => c === client, { command });
    tell(w, done, c => c !== client);
    return changes.filter(c => !own.has(c));
  }
  // the changes this server did not make itself (a run's build summary is the run's)
  async function notOwn(w, changes, run) {
    const out = [];
    for (const c of changes) {
      if (run && BUILD_WATCHED.includes(c.path)) continue;
      if (!await ownChange(path.join(w.dir, c.path), c.kind)) out.push(c);
    }
    return out;
  }
  function tell(w, changes, told, by = {}) {
    if (!changes.length) return;
    for (const [fn, client] of [...w.listeners]) if (told(client)) { try { fn({ project: w.name, changes, ...by }); } catch { /* a listener's own error */ } }
  }

  function subscribe(name, onChange, { client = null } = {}) {
    const key = keyOf(name);
    let w = watched.get(key);
    if (!w) {
      w = { name, dir: dirOf(name), listeners: new Map(), snap: new Map(), holds: 0, ended: [], writers: new Set(), waiters: [], inflight: null, next: null, wasBusy: false, resync: false, releases: 0, opaque: 0, opaqueResync: false, opaqueReleases: 0 };
      w.ready = scanDir(w.dir).then(s => { w.snap = s; });
      // (a project whose look takes long, a big one: looked at less often, the server's time spent mostly elsewhere, #4775)
      w.timer = setInterval(() => { if (Date.now() - (w.lookedAt || 0) >= SLOW * (w.took || 0)) poll(w, { after: false }).catch(() => {}); }, interval);
      w.timer.unref?.();
      watched.set(key, w);
      for (const h of holding.get(key) || []) enter(w, h);
    }
    w.listeners.set(onChange, client || null);
    return () => {
      w.listeners.delete(onChange);
      if (!w.listeners.size && watched.get(key) === w) { clearInterval(w.timer); watched.delete(key); wake(w); }
    };
  }

  const wake = w => { for (const r of w.waiters.splice(0)) r(); };
  async function acquire(name, client = null, opts = {}) {
    const key = keyOf(name), w = watched.get(key);
    const others = () => [...w.writers].some(c => c !== client);
    const until = Date.now() + wait;
    // (another page's request on the project: its end waited for, then its changes read and told, so each page's are
    // told apart; a request of no page waits for none, as before)
    while (w && client && others() && watched.get(key) === w && Date.now() < until) {
      if (w.holds || running(w.name)) {
        let timer;
        await new Promise(r => { w.waiters.push(r); timer = setTimeout(r, until - Date.now()); });
        clearTimeout(timer);
      } else await poll(w).catch(() => {});
    }
    return hold(name, client, opts);
  }

  async function command(name, client, { command: said, mine }) {
    if (!client) return () => {};
    const key = keyOf(name), before = watched.get(key);
    if (before) await poll(before).catch(() => {});   // (what changed before it: told as it is)
    commands.set(key, running(name) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      if (running(name) > 1) commands.set(key, running(name) - 1); else commands.delete(key);
      const w = watched.get(key);   // (who watches it now, #9901; none: nobody to tell)
      if (!w) return;
      w.ended.push({ client, command: said, mine });
      if (!running(name)) wake(w);
      poll(w).catch(() => {});
    };
  }

  // a hold counted by who watches the project (the last of them: a page may leave it and open it again meanwhile)
  function enter(w, h) {
    h.w = w;
    w.holds++;
    if (!h.known) w.opaque++;
    w.writers.add(h.client || NOBODY);
  }

  // known: every write of the request recorded (server/own-writes.js), so that another process's changes meanwhile are
  // told; else (a request of git's, a merge's) every change made while it holds the project is taken for its own
  function hold(name, client = null, { known = false } = {}) {
    const key = keyOf(name), h = { client, known, w: null };
    if (!holding.has(key)) holding.set(key, new Set());
    holding.get(key).add(h);
    if (watched.has(key)) enter(watched.get(key), h);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const all = holding.get(key), w = h.w;
      all.delete(h);
      if (!all.size) holding.delete(key);
      if (!w) return;   // (no page listened)
      w.holds--; w.resync = true; w.releases++;
      if (!known) { w.opaque--; w.opaqueResync = true; w.opaqueReleases++; }
      if (!w.holds) wake(w);
      poll(w).catch(() => {});
    };
  }

  /** Once the project's first look, what its later ones are compared with, is done (#10113). */
  const ready = name => Promise.resolve(watched.get(keyOf(name))?.ready).catch(() => {});
  /** Looks at the project now (the tests; a page told sooner). */
  const check = name => { const w = watched.get(keyOf(name)); return w ? poll(w) : Promise.resolve(); };
  const close = () => { for (const w of watched.values()) clearInterval(w.timer); watched.clear(); };
  return { subscribe, ready, hold, acquire, command, check, close, watching: name => watched.has(keyOf(name)) };
}

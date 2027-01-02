// A class followed (#9238): several students' shared projects at once, each a follower's session of its own
// (core/collab-client.js followRoom), read only, and each one's summary: a row. The rooms know nothing of each other: a
// room is given the teacher's name, as any follower's, and nothing else (no view: not even which row they look at).
// - The joins are paced (CLASS_LIMITS.joins at a time): a relay lets 16 connections of one address wait for their first
//   message (server/collab-relay.js perAddress), and 30 joins at once lost 14.
// - A row's state: 'waiting' (its turn to join), 'joining', 'following', 'reconnecting' (its connection lost, being made
//   again by its session, #3835), 'away' (the student's own connection lost, the relay keeping their room, #4850), 'lost'
//   (no connection: joined again every CLASS_LIMITS.retry), 'ended' (not shared any more), 'failed' (a link that cannot
//   work: a wrong key, a project too large). An ended or a failed one is joined again only when asked (retry()). A row
//   keeps what it showed last, whatever its state.
// - Its last activity: a change of the project's files, drawings or settings, another document or line in front of the
//   student, their open documents, selection or runs. Neither what a join brings (the project as it is: when it changed is
//   not known) nor a simulation or Try it, which run on with nobody there.
// - The links are secrets (the room and its key): a row, its reason and what onChange tells have neither; its id is this
//   class's own. Only student() and students() give the links, to open one and for the list the user saves.
import { followRoom } from './collab-client.js';
import { parseFollowLink, relayUrl } from './collab-link.js';
import { docProject } from './collab-doc.js';
import { followedRuns } from './collab-runs.js';
import { soon } from './collab-pace.js';
import { NOT_SHARED } from './collab-wire.js';
import { NEWER_NEEDED, OWNER_LOST } from './collab-room.js';

/** joins: the rooms joined at a time; arrive: a project's time to arrive (ms); retry: a lost room joined again after (ms);
 *  changed: the rows' changes told at most this often (ms). */
export const CLASS_LIMITS = Object.freeze({ joins: 8, arrive: 20_000, retry: 60_000, changed: 100 });
/** A hosted room (over WebRTC) where nothing reaches it (`hosted`: followClass's). */
export const NOT_REACHED = 'its owner\'s page hosts it: it is followed in a browser, over WebRTC';

// (why a session or a join ended, sorted: the student's end of it, or a link that will not work however often it is tried;
// anything else is a connection's, tried again)
const ENDED = new Set([NOT_SHARED, OWNER_LOST, 'the owner stopped sharing', 'the Silinx server stopped']);
const FAILED = new Set([NEWER_NEEDED, NOT_REACHED, 'a message that the link\'s key does not open']);
const stateFor = reason => (ENDED.has(reason) ? 'ended' : FAILED.has(reason) ? 'failed' : 'lost');
// (the owner's activity that is theirs: core/collab-channels.js, core/collab-runs.js)
const DONE = new Set(['ui', 'design', 'runs']);
const text = (v, max = 128) => (typeof v === 'string' && v ? v.slice(0, max) : null);

/**
 * Follows a class: `user` ({ name }: the teacher, as each student sees them); `WebSocket`, for the rooms on a relay;
 * `hosted(link)` -> { WebSocket, transport } (followRoom's), for a room its owner's page hosts (parseFollowLink's link; none:
 * such a row fails, NOT_REACHED); `onChange()`, the rows changed (several changes told once); `now`, the time of an
 * activity; `follow`: followRoom's other options.
 * Returns { add(students) (parseClass's), rows(), retry(id), remove(id), session(id) (null: not joined), rooms() (their ids:
 * parseClass's `have`), student(id), students() ({ label, link }: classText's), close() }.
 * A row: { id (this class's own), label (the list's, else the owner's name), state, reason (why it is lost, ended or failed), project,
 * top, file, line (the student's cursor's, from 0), at (the last activity's time, null: none seen), did ({ kind: 'edit', path } |
 * { kind: 'view' } | { kind: 'runs' }), runs (its processes' marks: { id: 'ok' | 'warn' | 'err' | … }), others (the other
 * participants' names, the student out) }.
 */
export function followClass({ user, WebSocket: WS = globalThis.WebSocket, hosted = null, onChange = () => {}, limits = {}, now = Date.now, follow = {} }) {
  const lim = { ...CLASS_LIMITS, ...limits };
  const rows = new Map();   // id -> its row's record
  const queue = [];
  let joining = 0, closed = false, count = 0;
  const told = soon(() => { if (!closed) onChange(); }, { ms: lim.changed });

  const did = (r, what) => { r.at = now(); r.did = what; told.poke(); };
  const set = (r, state, reason = null) => { r.state = state; r.reason = reason; told.poke(); };
  const described = r => {
    const { project, owner } = docProject(r.session.doc);
    r.project = text(project?.name);
    r.top = text(project?.top);
    r.owner = text(owner, 40);
  };
  // who is in, and what the student looks at; the first view known is no activity (it was so before the join)
  const seen = r => {
    const student = r.session.owner();
    r.others = r.session.peers().filter(p => p.role !== 'owner').map(p => p.name);
    if (student?.view) {
      const key = `${student.view.path}\n${student.view.line}`;
      if (r.view !== null && r.view !== key) did(r, { kind: 'view' });
      r.view = key;
      r.file = text(student.view.path, 300);
      r.line = student.view.line;
    }
    told.poke();
  };
  const active = (r, ch) => {
    if (ch === 'runs') r.runs = followedRuns(r.session.activity('runs'))?.status ?? r.runs;
    if (DONE.has(ch)) { if (r.channels.has(ch)) did(r, { kind: ch === 'runs' ? 'runs' : 'view' }); r.channels.add(ch); }
    told.poke();
  };
  const watch = r => {
    const { doc } = r.session;
    for (const root of ['files', 'drawings']) {
      doc.getMap(root).observeDeep(evs => {
        const path = evs.map(e => e.path[0] ?? [...e.keys?.keys() ?? []][0]).find(p => typeof p === 'string');
        did(r, { kind: 'edit', path: text(path, 300) });
      });
    }
    doc.getMap('project').observe(() => { described(r); did(r, { kind: 'edit', path: null }); });
  };

  // its session's events: those of the session it has now (a join given up says nothing more)
  const onEvent = (r, turn, ev) => {
    if (r.turn !== turn || closed) return;
    if (ev.type === 'error') { if (ev.fatal) r.fatal = ev.message; return; }
    if (ev.type === 'closed') { if (r.session) over(r, r.fatal ?? ev.reason, r.fatal !== null); return; }
    if (!r.session) return;
    if (ev.type === 'anew') { const s = r.session; r.turn++; r.session = null; s.close(); ask(r); }   // (joined again, the project taken as its owner has it, #12003)
    else if (ev.type === 'offline') set(r, 'reconnecting');
    else if (ev.type === 'away') set(r, 'away');
    else if (ev.type === 'online' || ev.type === 'back') { set(r, r.session.away() ? 'away' : 'following'); seen(r); }
    else if (ev.type === 'peers') seen(r);
    else if (ev.type === 'activity') active(r, ev.ch);
  };
  // not followed now: lost (joined again later), ended or failed
  const over = (r, reason, fatal = false) => {
    r.turn++;
    r.session = null;
    const state = fatal ? 'failed' : stateFor(reason);
    set(r, state, reason);
    if (state === 'lost') { r.timer = setTimeout(() => { r.timer = null; ask(r); }, lim.retry); r.timer.unref?.(); }
  };

  const ask = r => { clearTimeout(r.timer); r.timer = null; set(r, 'waiting', r.reason); queue.push(r); next(); };
  const next = () => {
    while (!closed && joining < lim.joins && queue.length) {
      const r = queue.shift();
      if (rows.get(r.id) !== r || r.state !== 'waiting') continue;
      joining++;
      join(r).finally(() => { joining--; next(); });
    }
  };
  async function join(r) {
    const turn = ++r.turn;
    const mine = () => !closed && r.turn === turn;
    r.fatal = null;
    set(r, 'joining');
    let session = null, timer;
    try {
      const l = parseFollowLink(r.link);
      if (l.via === 'host' && !hosted) throw new Error(NOT_REACHED);
      const way = l.via === 'host' ? { url: 'silinx-host:', ...await hosted(l) } : { url: relayUrl(l.relay || l.base, 'follow'), WebSocket: WS };
      if (!mine()) return;
      session = await followRoom({ ...follow, ...way, room: l.room, key: l.key, owner: l.owner ?? null, user, onEvent: ev => onEvent(r, turn, ev) });
      await Promise.race([session.ready, new Promise((_, no) => { timer = setTimeout(() => no(new Error('the project did not arrive')), lim.arrive); })]);
    } catch (e) {
      session?.close();
      if (mine()) over(r, r.fatal ?? e.message, r.fatal !== null);
      return;
    } finally { clearTimeout(timer); }
    if (!mine()) { session.close(); return; }
    if (session.closed()) { over(r, r.fatal ?? 'the connection to the relay ended', r.fatal !== null); return; }
    r.session = session;
    r.channels = new Set();
    described(r);
    watch(r);
    set(r, session.away() ? 'away' : session.connected() ? 'following' : 'reconnecting');
    for (const ch of DONE) if (session.activity(ch) !== null) active(r, ch);
    seen(r);
  }

  const drop = r => { r.turn++; clearTimeout(r.timer); rows.delete(r.id); const s = r.session; r.session = null; return s?.close(); };
  return {
    /** The students followed too; one whose room is followed already is left as it is. */
    add(students) {
      for (const { id: room, label = '', link } of students) {
        if (closed || [...rows.values()].some(r => r.room === room)) continue;
        const id = `s${++count}`;
        const r = { id, room, label, link, state: 'waiting', reason: null, session: null, turn: 0, timer: null, fatal: null, channels: new Set(),
          project: null, top: null, owner: null, file: null, line: null, view: null, at: null, did: null, runs: {}, others: [] };
        rows.set(id, r);
        ask(r);
      }
    },
    /** The rows, in the order they were added. */
    rows: () => [...rows.values()].map(r => ({ id: r.id, label: r.label || r.owner || '', state: r.state, reason: r.reason, project: r.project, top: r.top,
      file: r.file, line: r.line, at: r.at, did: r.did, runs: r.runs, others: [...r.others] })),
    /** A lost, ended or failed one joined again now; false: it is followed, or on its way. */
    retry(id) {
      const r = rows.get(id);
      if (!r || !['lost', 'ended', 'failed'].includes(r.state)) return false;
      ask(r);
      return true;
    },
    /** A student no longer followed. */
    async remove(id) { const r = rows.get(id); if (!r) return false; await drop(r); told.poke(); return true; },
    session: id => rows.get(id)?.session ?? null,
    /** The rooms followed (parseClass's `have`), and the list to save (classText's): secrets, never shown nor logged. */
    rooms: () => [...rows.values()].map(r => r.room),
    /** One student, as parseClass gave them (null: none): { id (the room), label, link }: a secret too. */
    student(id) { const r = rows.get(id); return r ? { id: r.room, label: r.label || r.owner || '', link: r.link } : null; },
    students: () => [...rows.values()].map(r => ({ label: r.label || r.owner || '', link: r.link })),
    /** Every one left. */
    async close() { closed = true; told.cancel(); queue.length = 0; await Promise.all([...rows.values()].map(drop)); },
  };
}

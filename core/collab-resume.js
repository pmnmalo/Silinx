// A live share or follow that survives its page loaded again (#4850): what the page keeps, in its tab's
// sessionStorage only, at its `pagehide`, and takes back once loaded again by a reload (never another page's, never
// after the tab was closed: the browser's own scope for sessionStorage). The owner's record: its project, its name, the
// way it shares (the relay's address and key, or the hosted room's meeting key), its session's snapshot
// (core/collab-client.js shareRoom's: the document's state and client id, the links' keys, the room and the relay's
// secret that resumes it, its awareness's clock), the drawings' bases, what it had not written on its disk yet, the followers it has said, the links it showed,
// and a room it hosts its editors' last counters (an edit passed before the reload goes no further after it).
// A follower's: the link it follows (the fragment it was opened at), its name, its session's snapshot (followRoom's:
// the document's state and client id, an editor's own changes, the editors' key it signs with now). What the link
// already carries is all a follower keeps; the owner's resume secret and meeting key stay in its own tab.
//   ownerRecord(fields) / followerRecord(fields) -> the record, as JSON text (null: too large to keep)
//   readRecord(text, now) -> the record checked (null: none, broken, too old, or of another version)
//   recordAgain(text) -> the record as text, for the page loaded again before this one resumed
//   restoredDoc(snapshot) -> the Y.Doc as it was, its client id the same
import * as Y from 'yjs';
import { KEY_RE } from './collab-crypto.js';
import { SIGN_RE, PUB_RE } from './collab-sign.js';
import { ROOM_RE } from './collab-wire.js';
import { waitingRead } from './collab-waiting.js';
import { toBase64 as toB64, fromBase64 as fromB64 } from './base64.js';

export const RECORD_VERSION = 1;
/** A record kept longer than this is not resumed (the relay keeps a room 2 minutes for its owner). */
export const RECORD_MAX_AGE = 10 * 60_000;
/** The largest record kept (a tab's sessionStorage holds about 5 MB of text, in UTF-16). */
const RECORD_MAX = 2_000_000;
const SEEN_MAX = 1024;   // (the editors' sessions a room remembers, core/collab-sign.js editsSeen)

// (bytes as base64, by chunks: a document's state is too large for one String.fromCharCode call)
export { toB64, fromB64 };

const str = (v, max = 200) => typeof v === 'string' && v.length <= max;
const client = v => Number.isSafeInteger(v) && v >= 0 && v <= 0xFFFFFFFF;
const b64 = (v, nullable = false) => (nullable && v === null) || (typeof v === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(v));
const clock = v => Number.isSafeInteger(v) && v >= 0;
const NO_DOC = toB64(Y.encodeStateAsUpdate(new Y.Doc()));
const text = rec => { const t = JSON.stringify(rec); return t.length <= RECORD_MAX ? t : null; };

/** The owner's record: { project, name, via, relay ({ address, key } | null), host ({ key (the meeting key's text),
 *  pub } | null), session (shareRoom's snapshot()), bases (Map), known ([[client, name]]), made ({ view, edit }) }. */
export function ownerRecord({ project, name, via, relay = null, host = null, session, bases = new Map(), known = [], made = {}, seen = null, late = [], waiting = null, at = Date.now() }) {
  const rec = {
    v: RECORD_VERSION, role: 'owner', at, project, name, via, relay, host,
    session: { ...session, doc: toB64(session.doc) },
    bases: [...bases], known: [...known], made: { view: !!made.view, edit: !!made.edit },
    // (a room this page hosts: its editors' last counters, core/collab-loop.js hostedRooms)
    ...(seen ? { seen } : {}),
    ...(waiting ? { waiting } : {}),   // (what it had not written on its disk yet: core/collab-waiting.js, #12008)
  };
  // (the files removed, whose editors' late changes are still taken, core/collab-late.js, #9376: left out when too large)
  const removed = late.map(g => ({ ...g, state: g.state.map(toB64) }));
  return (removed.length ? text({ ...rec, late: removed }) : null) ?? text(rec);
}

/** A follower's record: { hash (the link's fragment), name, session (followRoom's snapshot()), following (its owner
 *  followed, not browsing alone), anew (#12003: no document kept, the owner's taken whole; 'viewer': a viewer now, a change of its own not
 *  taken; 'all': another's change that the owner does not have, this page's own changes kept) }. */
export function followerRecord({ hash, name, session, following = true, anew = null, at = Date.now() }) {
  const rec = before => text({
    v: RECORD_VERSION, role: 'follower', at, hash, name, following: !!following, ...(anew ? { anew } : {}),
    session: anew === 'viewer' ? { ...session, doc: NO_DOC, mine: null, sign: null, ...('editor' in session ? { editor: false } : {}) }
      : { ...session, doc: anew ? NO_DOC : toB64(session.doc), mine: session.mine ? toB64(session.mine) : null, ...(before ? { before: toB64(session.doc) } : {}) },
  });
  // (taken anew: the document it had too, to find what it typed that has no place in the owner's, core/collab-own.js; left out when too large)
  return (anew === 'all' && session.mine ? rec(true) : null) ?? rec(false);
}

// (a removal kept: core/collab-late.js snapshot()'s)
const lateOk = g => g && Number.isFinite(g.at) && Array.isArray(g.state) && g.state.every(b => b64(b)) && Array.isArray(g.entries)
  && g.entries.every(e => Array.isArray(e) && str(e[0], 1000) && e[1] && typeof e[1].text === 'string' && [e[1].file, e[1].to, e[1].apart].every(v => v === null || typeof v === 'string'));

/** A record read back, checked (null: none, not one, of another version, or older than RECORD_MAX_AGE); its
 *  session's bytes decoded. */
export function readRecord(raw, now = Date.now()) {
  let r;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object' || r.v !== RECORD_VERSION || !Number.isFinite(r.at) || now - r.at > RECORD_MAX_AGE || now < r.at - 60_000) return null;
  const s = r.session;
  if (!s || !client(s.client) || !b64(s.doc) || !clock(s.clock) || !str(r.name, 40)) return null;
  if (s.sign !== null && !SIGN_RE.test(String(s.sign))) return null;
  try {
    if (r.role === 'owner') {
      if (!str(r.project) || !['relay', 'host'].includes(r.via) || !KEY_RE.test(String(s.key)) || !ROOM_RE.test(String(s.room))) return null;
      if (s.resume !== null && !str(s.resume, 64)) return null;
      // (#4745: the owner's key of its editors' lists, and the last one's number; none in a record of before)
      if ((s.owner ?? null) !== null && !SIGN_RE.test(String(s.owner))) return null;
      if (s.n !== undefined && !(Number.isSafeInteger(s.n) && s.n >= 0)) return null;
      if (s.editors !== undefined && !(Array.isArray(s.editors) && s.editors.length <= 64 && s.editors.every(k => PUB_RE.test(String(k))))) return null;
      if (s.leaving !== undefined && !(Array.isArray(s.leaving) && s.leaving.length <= 64 && s.leaving.every(k => PUB_RE.test(String(k))))) return null;
      if (r.relay !== null && !(r.relay && str(r.relay.address, 2000) && str(r.relay.key ?? '', 2000))) return null;
      if (r.host !== null && !(r.host && SIGN_RE.test(String(r.host.key)) && PUB_RE.test(String(r.host.pub)))) return null;
      if (!Array.isArray(r.bases) || !r.bases.every(([p, t]) => str(p, 1000) && typeof t === 'string')) return null;
      if (!Array.isArray(r.known) || !r.known.every(([c, n]) => client(c) && str(n, 64))) return null;
      if (r.seen !== undefined && !(Array.isArray(r.seen) && r.seen.length <= SEEN_MAX && r.seen.every(e => Array.isArray(e) && str(e[0], 16) && Number.isSafeInteger(e[1]) && e[1] >= 0))) return null;
      const late = Array.isArray(r.late) && r.late.every(lateOk) ? r.late.map(g => ({ ...g, state: g.state.map(fromB64) })) : [];
      return { ...r, late, waiting: waitingRead(r.waiting), session: { ...s, doc: fromB64(s.doc) }, bases: new Map(r.bases), known: new Map(r.known), made: { view: !!r.made?.view, edit: !!r.made?.edit } };
    }
    if (r.role === 'follower') {
      if (!str(r.hash, 4000) || !b64(s.mine, true) || (s.before !== undefined && !b64(s.before))) return null;
      // (#4745: its own key, and whether it edits; none in a record of before)
      if (s.own !== undefined && !SIGN_RE.test(String(s.own))) return null;
      if (s.editor !== undefined && typeof s.editor !== 'boolean') return null;
      return { ...r, following: r.following !== false, anew: ['viewer', 'all'].includes(r.anew) ? r.anew : null, session: { ...s, doc: fromB64(s.doc), mine: s.mine ? fromB64(s.mine) : null, ...(s.before ? { before: fromB64(s.before) } : {}) } };
    }
  } catch { return null; }
  return null;
}

/** The record `raw` for a second page, the first gone before it was resumed (#12008): its presence starts later, since what that page said
 *  of itself is known in the room already, and nothing older is taken there (the answer to the owner's challenge neither). */
const CLOCK_STEP = 10_000;
export function recordAgain(raw) {
  const r = JSON.parse(raw);
  return JSON.stringify({ ...r, session: { ...r.session, clock: r.session.clock + CLOCK_STEP } });
}

/** A session's document as it was (#4850): its state applied, then its client id the same (applied first under another
 *  one: Yjs takes an update of its own client id from outside as another page's, and changes its own). */
export function restoredDoc({ client: id, doc: state }) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  doc.clientID = id;
  return doc;
}

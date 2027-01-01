// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// When an editor's rights end (#12003): an editor made a viewer, or left out of the owner's list as its link is renewed, may have a change
// on its way. What the relay passed on before it took the new list was an editor's, and everybody has it: the owner takes it too;
// nothing after. The relay says to the owner when it took the list ({ type: 'listed', n }), after all it passed on before. An older
// relay says nothing: a fixed limit then. What the demoted page says of itself never decides it.
//   leavingEditors({ again, wait }) -> {
//     leave(n, pubs)     the editors' public keys that the list number n leaves out (a promise)
//     back(id)           one of them listed again
//     keys(now)          the keys an edit is taken of: the list's (`now`) and those leaving
//     listed(n)          the relay took the list n
//     checked(room, now) checks an edit's frame against those keys; confirm(): what the message of a list asks of the relay
//     late()             a change of someone who left never came: the others have it
//     offline(), online() the connection to the relay lost, and back; pubs(); any(); stop() }
// again(): a change the owner does not have may be in the others' projects: they take the project anew. Called for one that came past the
// limit, and where the connection was lost before the relay's word (what it passed on meanwhile never came).
import * as Y from 'yjs';
import { editorKeys, verifyEdit } from './collab-editors.js';
import { ownKept } from './collab-own.js';

export const LEAVE_MS = 5000;
const PAST_MAX = 64;

export function leavingEditors({ again = () => {}, wait = LEAVE_MS, timer = setTimeout, clear = clearTimeout } = {}) {
  const leaving = new Map(), past = new Map();   // (id -> { n, v, pub }; id -> v)
  let t = null, off = false, lost = false, ever = false;
  const stop = () => { clear(t); t = null; };
  const end = ids => {
    for (const id of ids) { past.set(id, leaving.get(id).v); leaving.delete(id); }
    while (past.size > PAST_MAX) past.delete(past.keys().next().value);
    if (leaving.size) return;
    stop();
    if (lost && ids.length) { lost = false; again(); }
  };
  const start = () => { stop(); if (leaving.size && !off) { t = timer(() => end([...leaving.keys()]), wait); t?.unref?.(); } };
  const me = {
    async leave(n, pubs) {
      if (!pubs.length) return;
      let i = 0;
      for (const [id, v] of await editorKeys({ editors: pubs })) { leaving.set(id, { n, v, pub: pubs[i++] }); past.delete(id); }
      ever = true;
      lost ||= off;
      start();
    },
    back(id) { leaving.delete(id); past.delete(id); if (!leaving.size) stop(); },
    keys: now => (leaving.size ? new Map([...[...leaving].map(([id, x]) => [id, x.v]), ...now]) : now),
    listed(n) { end([...leaving].filter(([, x]) => x.n <= n).map(([id]) => id)); },
    offline() { off = true; lost ||= leaving.size > 0; stop(); },
    online() { off = false; start(); },
    late: () => again(),
    /** Checks an edit's frame against the keys of now and of those leaving: { frame, id }, or null (one of a key taken no more: again()). */
    checked: (room, now) => async frame => {
      const r = await verifyEdit(leaving.size ? me.keys(now()) : now(), room, frame);
      if (!r && await verifyEdit(past, room, frame)) again();
      return r;
    },
    /** What the owner's message with a list adds: its relay's word asked for while one leaves. */
    confirm: () => (leaving.size ? { confirm: true } : {}),
    /** The public keys of those leaving, kept by the owner's page loaded again. */
    pubs: () => [...leaving.values()].map(x => x.pub),
    any: () => ever,
    stop,
  };
  return me;
}

/** The others asked to take the project anew: a number in the document, which every page that had the project before sees grow. */
export const askAnew = doc => doc.getMap('meta').set('anew', (Number(doc.getMap('meta').get('anew')) || 0) + 1);

// whether the document `bytes` lacks anything of the update `own`, a deletion too
function lacksAny(bytes, own) {
  const d = new Y.Doc();
  let lacks = false;
  try {
    Y.applyUpdate(d, bytes);
    d.on('update', () => { lacks = true; });
    Y.applyUpdate(d, own);
    return lacks || d.store.pendingStructs !== null || d.store.pendingDs !== null;
  } finally { d.destroy(); }
}

/** A follower's or an editor's side: whether its document may have a change that the owner does not. onEvent is told { type: 'role', role:
 *  'viewer', refused: true } when one of its own was not taken, they being a viewer now, and { type: 'anew' } when the owner asks; { type: 'own', kept,
 *  left } when some of its own had no place once the project was taken anew (core/collab-own.js). `mine`: its own changes, to be sent. */
export function takenAnew({ doc, resumed = null, mine = [], onEvent = () => {} }) {
  const meta = doc.getMap('meta'), asked = () => Number(meta.get('anew')) || 0;
  let refused = false, demoted = false, own = null, at = meta.size ? asked() : null;   // (at: null in a page that had none of the project yet)
  // (its own changes of before, in a page loaded again with no document: Yjs would take them for another page's and change its client id)
  const apply = (bytes, first) => { const id = doc.clientID; if (first) doc.clientID = 0; try { Y.applyUpdate(doc, bytes, 'remote'); } finally { doc.clientID = id; } };
  const notTaken = () => { const first = !refused; refused = true; if (demoted && first) onEvent({ type: 'role', role: 'viewer', refused }); };
  doc.on('update', (_u, origin) => { if (demoted && origin !== 'remote') notTaken(); });   // (typed before its documents are read only)
  return {
    notTaken,
    editor() { refused = demoted = false; },
    /** A viewer now, `waiting` changes of theirs not sent: whether one was not taken. */
    viewer(waiting, mine = []) { demoted = true; refused ||= waiting; if (mine.length) own = Y.mergeUpdates(own ? [own, ...mine] : mine); return refused; },
    take: (bytes, arrived) => apply(bytes, !!resumed && !arrived),
    /** The owner's whole document `bytes` came, or a change after it: a change of theirs made with no network, before they were told they are
     *  a viewer, may not be in it (#12208). */
    whole(again, bytes = null) {
      if (own && bytes) {
        const lacks = lacksAny(bytes, own);
        own = null;
        if (lacks && demoted) notTaken(); else if (lacks) onEvent({ type: 'anew' });
      }
      if (!again && resumed?.mine) {
        apply(resumed.mine, true);
        const lost = resumed.before ? ownKept(doc, resumed) : null;   // (typed inside the change not taken: kept beside, and said)
        if (lost) { mine.splice(0, mine.length, lost.mine); onEvent({ type: 'own', kept: lost.kept, left: lost.left }); }
      }
      const was = at;
      at = asked();
      if (was !== null && at !== was) onEvent({ type: 'anew' });
    },
  };
}

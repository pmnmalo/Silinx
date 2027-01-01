// A project shared live in memory, for the tests of a change of role (test/collab-leaving.test.js, test/collab-own.test.js): Ana shares, Rui and
// Bo edit, Eva follows; what goes in or out of each one's connection is held and let go as a test tells it.
import { socketPair, hostedRooms, HOST_LIMITS } from '../core/collab-loop.js';
import { shareRoom, followRoom } from '../core/collab-client.js';
import { projectDoc, publishProject, docFile } from '../core/collab-doc.js';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const until = async (fn, what, ms = 3000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(5); } };
export const F = 'src/top.vhd', TEXT = 'entity top is end;\n';
export const owned = () => { const doc = projectDoc(); publishProject(doc, { project: { name: 'p', top: 'top', files: [{ path: F, lang: 'vhdl' }], fileTree: [F] }, files: { [F]: TEXT }, owner: 'Ana' }); return doc; };

// a socket whose messages in (`in`) and out (`out`) are held while told to, then let go in their order; `drop(msg)`: a text left out
const gated = s => {
  const g = { in: null, out: null, drop: () => false }, listeners = new Map();
  const add = s.addEventListener.bind(s), send = s.send.bind(s);
  s.addEventListener = (type, fn, o) => {
    if (type !== 'message') return add(type, fn, o);
    const mine = ev => { if (typeof ev.data === 'string' && g.drop(JSON.parse(ev.data))) return; if (g.in) g.in.push(() => fn(ev)); else fn(ev); };
    listeners.set(fn, mine);
    add(type, mine, o);
  };
  s.send = d => { if (g.out) g.out.push(() => send(d)); else send(d); };
  g.hold = way => { g[way] = []; };
  g.free = way => { const q = g[way]; g[way] = null; for (const f of q) f(); };
  return Object.assign(g, { s });
};

// Ana shares; Rui edits, Eva follows, Bo edits
export async function roomOf(live, { leaveWait = 5000, older = false } = {}) {
  const keep = p => { live.push(p); return p; };
  const h = hostedRooms({ limits: { ...HOST_LIMITS, grace: 2000 } }), gates = {}, events = { Ana: [], Rui: [], Eva: [], Bo: [] };
  const WS = (name, make) => function Sock() { const g = gated(make()); if (older && name === 'Ana') g.drop = m => m.type === 'listed'; gates[name] = g; return g.s; };
  const ownerWS = WS('Ana', () => new h.owner());
  const followerWS = name => WS(name, () => { const { client, room: r } = socketPair(); h.follower(r); return client; });
  const on = name => e => { if (['role', 'anew', 'error'].includes(e.type)) events[name].push(e.type === 'role' ? `${e.role}${e.refused ? ', refused' : ''}` : e.type); };
  const doc = owned();
  const share = (more = {}) => shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: ownerWS, onEvent: on('Ana'), leaveWait, ...more });
  const owner = keep(await share());
  const join = async (name, sign, more = {}) => { const f = keep(await followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, sign, user: { name }, WebSocket: followerWS(name), onEvent: on(name), ...more })); await f.ready; return f; };
  const rui = await join('Rui', owner.editKey), eva = await join('Eva', null), bo = await join('Bo', owner.editKey);
  await until(() => owner.peers().length === 3 && rui.listed && bo.listed, 'all in');
  await sleep(50);
  const all = text => [doc, rui.doc, eva.doc, bo.doc].map(d => docFile(d, F) === text);
  return { h, gates, events, doc, owner, rui, eva, bo, join, share, on, all, client: n => owner.peers().find(p => p.name === n).client };
}

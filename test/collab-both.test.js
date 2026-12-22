// Two participants' changes of one value of a drawing at the same moment, both kept (#9379, core/collab-both.js): two
// cables, two parts and two wires that take one id, two inputs, outputs or registers; two and three participants, every
// order of arrival at the owner, the owner's own change among them; what one deletes stays deleted, what one changes
// changed; a value both set the same, once. The same drawing at every participant, and nothing repaired twice. Then an
// emoji replaced by another (#9378), in the shared text of both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { keepBoth, mergeList, nextId } from '../core/collab-both.js';
import { putDrawing, drawingModel } from '../core/collab-model.js';
import { projectDoc, putFile, docFile, editFile, setText } from '../core/collab-doc.js';
import { hostedRooms, socketPair, HOST_LIMITS } from '../core/collab-loop.js';
import { shareRoom, followRoom } from '../core/collab-client.js';

const until = async (fn, what, ms = 5000) => { for (const t = Date.now(); !fn();) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 2)); } };
const permutations = l => (l.length < 2 ? [l] : l.flatMap((x, i) => permutations([...l.slice(0, i), ...l.slice(i + 1)]).map(r => [x, ...r])));

// the owner and its editors: each changes the drawing not knowing of the others; the editors' updates reach the owner in
// `order`, the owner's each editor
function together(path, first, changes, { owner = null, order }) {
  const own = new Y.Doc();
  putDrawing(own, path, first);
  const both = keepBoth(own), out = [];
  const docs = changes.map(() => { const d = new Y.Doc(); Y.applyUpdate(d, Y.encodeStateAsUpdate(own), 'remote'); return d; });
  own.on('update', u => out.push(u));
  const change = (doc, fn, client) => { const base = drawingModel(doc, path).model, m = structuredClone(base); fn(m); putDrawing(doc, path, m, { base, client }); };
  const sent = docs.map((d, i) => { const us = []; const on = (u, o) => { if (o !== 'remote') us.push(u); }; d.on('update', on); change(d, changes[i], d.clientID); d.off('update', on); return us; });
  if (owner) change(own, owner, null);
  for (const i of order) for (const u of sent[i]) both.take(u, () => Y.applyUpdate(own, u, 'remote'));
  for (const d of docs) for (const u of out) Y.applyUpdate(d, u, 'remote');
  const model = drawingModel(own, path).model;
  for (const d of docs) assert.deepEqual(drawingModel(d, path).model, model, 'the same drawing at every participant');
  both.off();
  return model;
}
const every = (path, first, changes, check) => {
  for (const order of permutations(changes.map((_, i) => i))) check(together(path, first, changes, { order }));
  // (the last one's change the owner's own)
  const rest = changes.slice(0, -1);
  for (const order of permutations(rest.map((_, i) => i))) check(together(path, first, rest, { owner: changes.at(-1), order }));
};
const names = l => l.map(x => x.name).sort();

const C = 'bench/b.circ.json';
const CIRC = { version: 1, name: 'b', parts: [{ id: 'S1', type: 'switch', x: 0, y: 0 }], wires: [{ id: 'w1', points: [[0, 0], [4, 0]] }], cables: [{ id: 'K1', a: 'U1.uart0', b: 'U2.uart0' }] };
const cable = (id, a, b) => m => { m.cables = [...(m.cables ?? []), { id, a, b }]; };
const ends = m => m.cables.map(c => `${c.a}-${c.b}`).sort();

test('#9379 cables added at the same moment, two and three participants, in every order: all kept, each with an id of its own', () => {
  every(C, CIRC, [cable('K2', 'U1.uart1', 'U3.uart0'), cable('K2', 'U2.uart1', 'U4.uart0')], m => {
    assert.deepEqual(ends(m), ['U1.uart0-U2.uart0', 'U1.uart1-U3.uart0', 'U2.uart1-U4.uart0']);
    assert.deepEqual(m.cables.map(c => c.id).sort(), ['K1', 'K2', 'K3']);
  });
  every(C, CIRC, [cable('K2', 'A.u', 'B.u'), cable('K2', 'C.u', 'D.u'), cable('K2', 'E.u', 'F.u')], m => {
    assert.deepEqual(ends(m), ['A.u-B.u', 'C.u-D.u', 'E.u-F.u', 'U1.uart0-U2.uart0']);
    assert.equal(new Set(m.cables.map(c => c.id)).size, 4);
  });
  // (the bench's first: no list before)
  every(C, { ...CIRC, cables: undefined }, [cable('K1', 'A.u', 'B.u'), cable('K1', 'C.u', 'D.u')], m => assert.deepEqual(ends(m), ['A.u-B.u', 'C.u-D.u']));
  // (the same cable by both: one)
  every(C, CIRC, [cable('K2', 'A.u', 'B.u'), cable('K2', 'A.u', 'B.u')], m => assert.deepEqual(ends(m), ['A.u-B.u', 'U1.uart0-U2.uart0']));
  // (one deleted while another is added)
  every(C, CIRC, [m => { delete m.cables; }, cable('K2', 'A.u', 'B.u')], m => assert.deepEqual(ends(m), ['A.u-B.u']));
});

test('#9379 parts and wires that take one id at the same moment: all kept, under the next free ids, each one\'s cables at its own part', () => {
  const part = (type, x, end) => m => { m.parts.push({ id: 'U1', type, x, y: 20 }); m.cables = [{ id: 'K1', a: 'U1.uart0', b: end }]; };
  const first = { ...CIRC, cables: undefined };
  every(C, first, [part('7404', 10, 'A.u'), part('7408', 30, 'B.u')], m => {
    const id = t => m.parts.find(p => p.type === t)?.id;
    assert.deepEqual([id('7404'), id('7408')].sort(), ['U1', 'U2']);
    assert.deepEqual(ends(m), [`${id('7404')}.uart0-A.u`, `${id('7408')}.uart0-B.u`].sort());
  });
  const chip = (type, x) => m => { m.parts.push({ id: 'U1', type, x, y: 20 }); };
  every(C, first, [chip('7404', 10), chip('7408', 30), chip('7432', 50)], m => {
    assert.deepEqual(m.parts.map(p => p.type).sort(), ['7404', '7408', '7432', 'switch']);
    assert.equal(new Set(m.parts.map(p => p.id)).size, 4);
  });
  const wire = y => m => { m.wires.push({ id: 'w2', points: [[0, y], [6, y]] }); };
  every(C, first, [wire(4), wire(8)], m => {
    assert.deepEqual(m.wires.map(w => w.points[0][1]).sort(), [0, 4, 8]);
    assert.equal(new Set(m.wires.map(w => w.id)).size, 3);
  });
});

test('#9379 a state diagram\'s, a Petri net\'s and an ASM chart\'s inputs and outputs changed at the same moment: every one\'s kept', () => {
  const input = name => m => { m.inputs.push({ name }); };
  const base = { version: 1, name: 'd', lang: 'vhdl', inputs: [{ name: 'go' }, { name: 'stop' }], outputs: [{ name: 'q' }] };
  for (const [path, first] of [['src/d.fsm.json', { ...base, clock: 'clk', states: [{ id: 's0', name: 'A', x: 0, y: 0 }], transitions: [], initial: 's0' }], ['src/d.pn.json', { ...base, places: [], transitions: [], arcs: [] }], ['src/d.asm.json', { ...base, nodes: [], edges: [] }]]) {
    every(path, first, [input('x'), input('y')], m => assert.deepEqual(names(m.inputs), ['go', 'stop', 'x', 'y'], path));
    every(path, first, [input('x'), input('y'), input('z')], m => assert.deepEqual(names(m.inputs), ['go', 'stop', 'x', 'y', 'z'], path));
    every(path, first, [m => { m.inputs = m.inputs.filter(i => i.name !== 'stop'); }, input('y')], m => assert.deepEqual(names(m.inputs), ['go', 'y'], path));
    every(path, first, [m => { m.outputs.push({ name: 'r' }); }, m => { m.outputs.push({ name: 's' }); }], m => assert.deepEqual(names(m.outputs), ['q', 'r', 's'], path));
  }
});

test('#9379 one change after the other is not two at once: an input or a part deleted, or put back, stays so', () => {
  const path = 'src/d.fsm.json', own = new Y.Doc(), ed = new Y.Doc();
  putDrawing(own, path, { version: 1, name: 'd', lang: 'vhdl', clock: 'clk', inputs: [{ name: 'go' }], outputs: [], states: [{ id: 's0', name: 'A', x: 0, y: 0 }], transitions: [], initial: 's0' });
  const both = keepBoth(own);
  Y.applyUpdate(ed, Y.encodeStateAsUpdate(own), 'remote');
  own.on('update', (u, o) => { if (o !== 'remote') Y.applyUpdate(ed, u, 'remote'); });
  ed.on('update', (u, o) => { if (o !== 'remote') both.take(u, () => Y.applyUpdate(own, u, 'remote')); });
  const set = (doc, inputs) => { const base = drawingModel(doc, path).model; putDrawing(doc, path, { ...structuredClone(base), inputs }, { base, client: doc === ed ? ed.clientID : null }); };
  const now = () => { const l = [own, ed].map(d => names(drawingModel(d, path).model.inputs)); assert.deepEqual(l[0], l[1]); return l[0]; };
  set(ed, [{ name: 'go' }, { name: 'x' }]); set(own, [{ name: 'go' }, { name: 'x' }, { name: 'y' }]); set(ed, [{ name: 'y' }]);
  assert.deepEqual(now(), ['y']);
  set(own, []); set(ed, [{ name: 'go' }]); set(ed, []); set(ed, [{ name: 'z' }]);
  assert.deepEqual(now(), ['z']);
  both.off();
});

test('mergeList and nextId: added, changed and deleted by one; one object changed by both; one id by both', () => {
  const b = [{ name: 'a', width: 1 }, { name: 'b' }, { name: 'c' }];
  assert.deepEqual(mergeList(b, [{ name: 'a', width: 4 }, { name: 'c' }, { name: 'd' }], [{ name: 'a', width: 1, reg: true }, { name: 'b' }, { name: 'c' }, { name: 'e' }]), [{ name: 'a', width: 4, reg: true }, { name: 'c' }, { name: 'e' }, { name: 'd' }]);
  assert.deepEqual(mergeList(b, [{ name: 'a', width: 4 }], [{ name: 'a', width: 8 }, { name: 'b', reg: true }]), [{ name: 'a', width: 8 }, { name: 'b', reg: true }]);
  assert.deepEqual(mergeList([], [{ id: 'K1', a: 'x' }], [{ id: 'K1', a: 'y' }], new Set(['k2'])), [{ id: 'K1', a: 'y' }, { id: 'K3', a: 'x' }]);
  assert.deepEqual([nextId('U3', new Set(['u4'])), nextId('clk', new Set())], ['U5', 'clk2']);
});

test('#9379 #9378 over a room, 25 times: two editors\' inputs and the owner\'s, an emoji replaced by an editor; every page the same', async () => {
  const path = 'src/d.fsm.json', keep = [];
  const h = hostedRooms({ limits: { ...HOST_LIMITS, grace: 2000 } });
  const doc = projectDoc();
  putFile(doc, 'src/a.vhd', '-- 😀 a\n');
  putDrawing(doc, path, { version: 1, name: 'd', lang: 'vhdl', clock: 'clk', inputs: [], outputs: [], states: [{ id: 's0', name: 'A', x: 0, y: 0 }], transitions: [], initial: 's0' });
  try {
    const owner = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: h.owner });
    keep.push(owner);
    const Follower = function Follower() { const { client, room } = socketPair(); h.follower(room); return client; };
    const eds = [];
    for (const name of ['Rui', 'Eva']) { const f = await followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, sign: owner.editKey, user: { name }, WebSocket: Follower }); keep.unshift(f); await f.ready; await until(() => f.listed, 'listed'); eds.push(f); }
    const add = (d, name, client) => { const base = drawingModel(d, path).model; putDrawing(d, path, { ...base, inputs: [...base.inputs, { name }] }, { base, client }); };
    const all = [doc, ...eds.map(f => f.doc)], want = [];
    for (let i = 0; i < 25; i++) {
      const who = [() => add(eds[0].doc, `r${i}`, eds[0].doc.clientID), () => add(eds[1].doc, `e${i}`, eds[1].doc.clientID), () => add(doc, `o${i}`, null)];
      for (const k of permutations([0, 1, 2])[i % 6]) who[k]();
      const smile = `-- ${i % 2 ? '😀' : '😁'} a\n`;
      editFile(eds[i % 2].doc, 'src/a.vhd', smile);
      want.push(`r${i}`, `e${i}`, `o${i}`);
      await until(() => all.every(d => drawingModel(d, path).model.inputs.length === want.length && docFile(d, 'src/a.vhd') === smile), `round ${i}`);
      for (const d of all) assert.deepEqual(names(drawingModel(d, path).model.inputs), [...want].sort());
    }
  } finally { for (const s of keep) await s.close(); }
});

test('#9378 an emoji replaced by one that shares half of it, both halves: the text whole, here and at the other participant', () => {
  // (😀 D83D DE00, 😁 D83D DE01: the first half shared; 🀀 D83C DC00, 𐀀 D800 DC00: the second)
  for (const [from, to] of [['😀', '😁'], ['🀀', '𐀀'], ['a😀b', 'a😁b'], ['😀😀', '😀😁😀'], ['😀', ''], ['x', '😀']]) {
    const a = new Y.Doc(), b = new Y.Doc(), t = a.getText('t');
    t.insert(0, from);
    setText(t, to);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    assert.deepEqual([t.toString(), b.getText('t').toString()], [to, to], `${from} -> ${to}`);
  }
});

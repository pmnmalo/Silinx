// #9847: the layout of generated schematics. A bus join whose inputs come from one symbol in the other order is turned
// upside down (fewer crossings, the same meaning), one in the same order stays as it was; a bus's name over its wire is
// written where no other wire goes through it (core/schbusname.js), the drawing itself untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, normalizeDoc, netlist, symbolPins, defaultParams } from '../core/schdoc.js';
import { generateHdl } from '../core/schdoc-hdl.js';
import { joinsTurned, placeAndRoute } from '../core/schdoc-place.js';
import { wireStats } from '../core/schbeautify.js';
import { overlaps, sheetMeaning } from '../core/schbeautify-sheet.js';
import { busNames } from '../core/schbusname.js';

const ELK = (await import('elkjs/lib/elk.bundled.js')).default;
const elk = new ELK();
const layout = g => elk.layout(g);

// an HDL block with four outputs going down (Q0 at the top) into a join; order: the block's output on each input I0…I3
function drawing(order) {
  const doc = newDoc('j', 'vhdl');
  const sym = (id, type, params) => ({ id, type, x: 0, y: 0, rot: 0, mirror: false, name: `U_${id}`, params: { ...defaultParams(type), ...params } });
  doc.symbols.push(sym('S1', 'hdlblock', { title: 'src', inputs: [{ name: 'a', width: 1 }], outputs: [0, 1, 2, 3].map(i => ({ name: `Q${i}`, width: 1 })) }), sym('S2', 'busjoin', { widths: '1,1,1,1' }));
  doc.ports.push({ id: 'P1', name: 'a', dir: 'in', width: 1, x: 0, y: 0 }, { id: 'P2', name: 'y', dir: 'out', width: 4, x: 0, y: 0 });
  const net = (name, width, from, to) => ({ name, width, eps: [from, to], drivers: [from] });
  const conns = [net('a', 1, { port: 'P1' }, { sym: 'S1', pin: 'a' }), net('y', 4, { sym: 'S2', pin: 'O' }, { port: 'P2' }),
    ...order.map((q, i) => net(`__n${i + 1}`, 1, { sym: 'S1', pin: `Q${q}` }, { sym: 'S2', pin: `I${i}` }))];
  return { doc, conns };
}
const place = async (order, o = { layout }) => { const { doc, conns } = drawing(order); await placeAndRoute(doc, conns, { ...o, modules: {}, nk: s => s }); return doc; };
const ends = doc => netlist(doc, { modules: {} }).nets.map(n => n.endpoints.map(e => (e.kind === 'pin' ? `${e.sym}.${e.pin}` : e.port)).sort().join(' ')).sort();

test('a join fed upside down is turned over: no wire crosses another, its inputs on the left, the same nets and HDL', async () => {
  const doc = await place([3, 2, 1, 0]);
  const j = doc.symbols[1];
  assert.deepEqual([j.rot, j.mirror], [180, true]);
  const pins = symbolPins(j);
  assert.deepEqual(pins.map(p => p.side), ['W', 'W', 'W', 'W', 'E']);
  assert.ok(pins[0].y > pins[3].y, 'I0, the most significant, at the bottom');
  const st = wireStats(doc);
  assert.equal(st.crossings, 0);
  assert.deepEqual(st.clashes, {});
  assert.deepEqual(overlaps(doc), []);
  assert.deepEqual(ends(doc), ['P1 S1.a', 'P2 S2.O', 'S1.Q0 S2.I3', 'S1.Q1 S2.I2', 'S1.Q2 S2.I1', 'S1.Q3 S2.I0']);
  // (saved and read again: the same drawing, the same meaning, no diagnostics)
  const again = normalizeDoc(JSON.parse(JSON.stringify(doc)));
  assert.equal(sheetMeaning(again), sheetMeaning(doc));
  assert.deepEqual(netlist(again, { modules: {} }).diagnostics, []);
  for (const lang of ['vhdl', 'verilog']) assert.ok(generateHdl({ ...structuredClone(doc), lang }, { lang, modules: {} }).code.length > 0);
});

test('a join fed in its own order stays as it was; without ELK (the columns) no join is turned', async () => {
  for (const [order, o] of [[[0, 1, 2, 3], { layout }], [[3, 2, 1, 0], {}], [[3, 2, 1, 0], { layout: async () => { throw new Error('no layout'); } }]]) {
    const doc = await place(order, o);
    assert.deepEqual([doc.symbols[1].rot, doc.symbols[1].mirror], [0, false], JSON.stringify(order));
  }
});

test('joinsTurned: more pairs the other way than the same way; as many, inputs of several symbols or of markers: not turned', () => {
  const t = order => { const { doc, conns } = drawing(order); return [...joinsTurned(doc, conns, {})]; };
  assert.deepEqual(t([3, 2, 1, 0]), ['S2']);
  assert.deepEqual(t([3, 2, 0, 1]), ['S2']);
  assert.deepEqual(t([0, 1, 2, 3]), []);
  assert.deepEqual(t([1, 0, 3, 2]), []);
  assert.deepEqual(t([1, 3, 0, 2]), [], 'three pairs each way');
  const { doc, conns } = drawing([3, 2, 1, 0]);
  assert.deepEqual([...joinsTurned({ ...doc, symbols: [doc.symbols[0]] }, conns.slice(0, 1), {})], [], 'no join');
  const marked = conns.map((n, i) => (i < 2 ? n : { ...n, eps: [{ port: `P${i}` }, n.eps[1]], drivers: [{ port: `P${i}` }] }));
  assert.deepEqual([...joinsTurned(doc, marked, {})], [], 'markers');
});

const W = (id, ...p) => ({ id, points: p.map(([x, y]) => ({ x, y })) });
test('busNames: near the start of the longest run, as before, when nothing goes through it', () => {
  const bus = W('W1', [100, 200], [400, 200]);
  assert.deepEqual(busNames([bus])(bus, 'd(3:0)'), { x: 112, y: 196 });
  const down = W('W2', [100, 100], [100, 300]);
  assert.deepEqual(busNames([down])(down, 'd(3:0)'), { x: 104, y: 116 });
  const short = W('W3', [0, 0], [20, 0]);
  assert.equal(busNames([short])(short, 'd(3:0)'), null, 'no run of 30');
});

test('busNames: past the wire that goes through it, on another run when the longest has no room, the wires untouched', () => {
  const bus = W('W1', [100, 200], [400, 200]), clk = W('W2', [130, 100], [130, 300]);
  const wires = [bus, clk], was = JSON.stringify(wires);
  const at = busNames(wires)(bus, 'd(3:0)');
  assert.equal(at.y, 196);
  assert.ok(at.x >= 130 + 6, `clear of the clock and its hop: ${at.x}`);
  assert.equal(JSON.stringify(wires), was);
  // a wire along the bus, 10 above it, through the letters of its first part
  const along = W('W3', [90, 190], [200, 190]);
  assert.ok(busNames([bus, along])(bus, 'd(3:0)').x >= 200);
});

test('busNames: no clear place: where it was, or nothing at the bus\'s own marker, which has the name', () => {
  const bus = W('W1', [100, 200], [160, 200]), many = [110, 120, 130, 140, 150].map((x, i) => W(`C${i}`, [x, 100], [x, 300]));
  const spot = busNames([bus, ...many]);
  assert.deepEqual(spot(bus, 'd(3:0)'), { x: 112, y: 196 });
  assert.equal(spot(bus, 'd(3:0)', { marked: true }), null);
});

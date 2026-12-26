// The Papilio One + VGA (#10936): the Papilio One with a VGA connector on its wing B, where Gadget Factory's LogicStart MegaWing has
// it; the examples' other parts on the wing pins it leaves, vga-fpga's pixels' clock the DCM's (#11055).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../scripts/web-import-hooks.mjs';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { findBoard, resolveBoard } from '../core/devices.js';
import { boardAutoAssign, parseUcf } from '../packages/silinx-fpga/src/ucf.js';
import { VGA_CLOCKS } from '../core/example-clock.js';
import { PARTS } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';

const { papilioOnePlaces } = await import('../web/js/emulator-papilio-one.js');
const V = () => findBoard('papilio-one-vga'), B = () => findBoard('papilio-one'), res = (b, n) => b.resources.find((r) => r.name === n);
// Gadget Factory's LogicStart_MegaWing_Pinout.vhd (wing B's pins, from B0 on), each on its papilio_one.ucf's package pin
const LOGICSTART = { vga_vsync: ['P85'], vga_hsync: ['P83'], vga_blue: ['P78', 'P71'], vga_green: ['P68', 'P66', 'P63'], vga_red: ['P61', 'P58', 'P54'] };

let tmp, P, ok;
before(async () => {
  tmp = await scratchEnv('silinx-papilio-one-vga-');
  P = await import('../server/projects.js');
  ({ ok } = mcpTools((await import('../server/mcp.js')).handle));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#10936 the board: the Papilio One\'s FPGA, its variants, clock and serial port; the VGA on B0..B9, the other 38 wing pins free', () => {
  for (const k of ['device', 'variants', 'programmer', 'flash', 'jtagChain', 'source']) assert.deepEqual(V()[k], B()[k], k);
  assert.deepEqual(Object.fromEntries(Object.keys(LOGICSTART).map((n) => [n, res(V(), n).pins])), LOGICSTART);
  assert.deepEqual(Object.values(LOGICSTART).flat(), res(B(), 'wing_b').pins.slice(0, 10));
  const free = V().resources.filter((r) => r.group === 'Headers'), all = V().resources.flatMap((r) => r.pins);
  assert.deepEqual(free.map((r) => [r.name, r.pins.length]), [['wing_a', 16], ['wing_b10_15', 6], ['wing_c', 16]]);
  assert.deepEqual([...res(V(), 'wing_b10_15').pins], res(B(), 'wing_b').pins.slice(10));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(new Set(all), new Set(B().resources.flatMap((r) => r.pins)));
});

test('#10936 every example has every port on a pin of its own, vga-fpga\'s on the connector\'s; none of another example\'s on it', () => {
  const vga = Object.values(LOGICSTART).flat();
  for (const name of EXAMPLES) {
    const { text, unmatched } = exampleUcf(name, { board: 'papilio-one-vga' }), a = parseUcf(text).assignments, locs = Object.values(a).map((x) => x.loc);
    assert.deepEqual(unmatched, [], name);
    assert.equal(new Set(locs).size, locs.length, name);
    if (name !== 'vga-fpga') { assert.deepEqual(locs.filter((l) => vga.includes(l)), [], name); continue; }
    assert.deepEqual(Object.fromEntries(Object.entries(LOGICSTART).map(([n, pins]) => [n, pins.map((p, i) => a[pins.length > 1 ? `${n}<${i}>` : n].loc)])), LOGICSTART);
  }
  assert.match(exampleUcf('selftest-fpga', { board: 'papilio-one-vga' }).text, /# no pin on the board: on the header pin B1\d$/m);
});

test('#10936 a design with a 16-pin wing_b, made for the Papilio One, is not put on B10..B15 as if they were B0..B5: no resource of that name here', () => {
  const r = boardAutoAssign([{ name: 'wing_b', dir: 'out', width: 16, msb: 15, lsb: 0, bus: true }], { ...V(), device: V().device }, { byDirection: true });
  assert.equal(res(V(), 'wing_b'), undefined);
  assert.deepEqual(Object.values(r.assignments).map((a) => a.loc).filter((l) => Object.values(LOGICSTART).flat().includes(l)), []);
});

test('#10936 its bench part: the Papilio One\'s pins but B0..B9 and the supplies beside them, each where it was; Part info says the connector', () => {
  const v = PARTS['fpga-papilio-one-vga'], b = PARTS['fpga-papilio-one'], at = (d) => new Map(d.pins.filter((p) => !p.onboard).map((p) => [`${p.dx},${p.dy}`, `${p.name} ${p.loc ?? ''}`]));
  const V1 = at(v), B1 = at(b), gone = [...B1].filter(([k]) => !V1.has(k)).map(([, n]) => n.trim());
  assert.deepEqual([...V1].filter(([k, n]) => B1.get(k) !== n), []);
  assert.deepEqual(gone.filter((n) => /^B/.test(n)).map((n) => n.split(' ')[1]), Object.values(LOGICSTART).flat());
  assert.deepEqual(gone.filter((n) => !/^B/.test(n)).sort(), ['2V5', '2V5', '3V3', '5V', 'GND', 'GND']);
  assert.deepEqual([v.title, v.art, v.pins.filter((p) => !p.onboard).map((p) => p.n)], ['Gadget Factory Papilio One + VGA', 'papilio-one', [...V1].map((_, i) => i + 1)]);
  assert.ok(v.pins.every((p) => !p.was));
});

test('#10936 its drawing names beside each wing pin the port that is on its package pin, the VGA\'s too; the Papilio One\'s as it was', () => {
  for (const b of [V(), B()]) {
    const ports = papilioOnePlaces(b).filter((p) => p.kind === 'port');
    assert.equal(ports.length, 48);
    const x = (wing) => ({ wing_a: 540, wing_b: 602, wing_c: 146 })[wing];
    for (const w of ['wing_a', 'wing_b', 'wing_c']) {
      const pins = ports.filter((p) => p.x === x(w)).sort((p, q) => (w === 'wing_a' ? q.y - p.y : p.y - q.y)).map((p) => res(b, p.res).pins[p.k]);
      assert.deepEqual(pins, [...res(B(), w).pins], `${b.id} ${w}`);
    }
  }
});

test('#10936 New Project: vga-fpga with its DCM\'s clock, its bench whole and with nothing to say; not marked as showing nothing', async () => {
  const r = await ok('new_project_from_example', { example: 'vga-fpga', name: 'Pv', board: 'papilio-one-vga' });
  assert.doesNotMatch(r.text, /WARNING|shows nothing/);
  const pj = await P.readProject('Pv'), clock = pj.files.find((f) => f.path.endsWith('/vga_clock.vhd'));
  assert.equal(await P.readFile('Pv', clock.path), VGA_CLOCKS['papilio-one-vga'].text);
  assert.equal(VGA_CLOCKS['papilio-one-vga'].text, VGA_CLOCKS['papilio-one'].text);
  const at = (await P.fileTree('Pv')).find((f) => f.endsWith('bench.circ.json')), m = JSON.parse(await P.readFile('Pv', at)), n = {};
  for (const p of m.parts) n[p.type] = (n[p.type] ?? 0) + 1;
  assert.deepEqual(n, { 'fpga-papilio-one-vga': 1, 'logic-switch': 1, button: 4, 'pull-down': 4 });
  assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), []);
  assert.equal(resolveBoard('papilio-one-vga', { part: 'xc3s250e' }).device.part, 'xc3s250e');
});

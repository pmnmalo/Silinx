// The examples on the Papilio One (#10935): a board with a clock and a serial port alone, whose parts for them go on its wings' free
// pins (group 'Headers', packages/silinx-fpga/src/ucf.js onHeaders), as the Spartan-3E Starter Kit's display on its headers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { scratchEnv } from './server-helpers.js';
import { findBoard, resolveBoard } from '../core/devices.js';
import { boardAutoAssign, parseUcf } from '../packages/silinx-fpga/src/ucf.js';
import { planPins } from '../core/pin-planning.js';
import { checkCircuit } from '../core/circuit-check.js';

const board = (variant) => { const r = resolveBoard('papilio-one', variant); return { ...r.board, device: r.device, resources: r.resources }; };
const bus = (name, dir, width) => ({ name, dir, width, msb: width - 1, lsb: 0, bus: true });
const WINGS = ['wing_a', 'wing_b', 'wing_c'], wings = () => findBoard('papilio-one').resources.filter((r) => WINGS.includes(r.name));

let tmp, P, call;
before(async () => {
  tmp = await scratchEnv('silinx-papilio-one-');
  P = await import('../server/projects.js');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r.content[0].text; };
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#10935 every example has every port on a pin of its own: the clock and the serial port the board\'s, the others on its wings; an input pulled down, the file says which pin', () => {
  const at = Object.fromEntries(wings().flatMap((r) => r.pins.map((p, i) => [p, `${r.name}<${i}>`]))), own = { clk: 'P89', rx: 'P88', tx: 'P90' };
  assert.equal(Object.keys(at).length, 48);
  for (const name of EXAMPLES) {
    const { text, unmatched } = exampleUcf(name, { board: 'papilio-one' }), a = parseUcf(text).assignments, locs = Object.values(a).map((x) => x.loc);
    assert.deepEqual(unmatched, [], name);
    assert.equal(new Set(locs).size, locs.length, `${name}: no pin twice`);
    for (const [net, x] of Object.entries(a)) {
      if (own[net]) { assert.equal(x.loc, own[net], `${name} ${net}`); continue; }
      assert.ok(at[x.loc], `${name} ${net}: ${x.loc}, a wing's`);
      const line = text.split('\n').find((l) => l.startsWith(`NET "${net}"`));
      assert.equal(/\| PULLDOWN\b/.test(line), /^(sw|btn)</.test(net), line);
      assert.ok(line.endsWith(`# no pin on the board: on the header pin ${at[x.loc]}`), line);
    }
  }
  // (another pin from one example to the next, as the guide says)
  const led0 = (name) => parseUcf(exampleUcf(name, { board: 'papilio-one' }).text).assignments['led<0>'].loc;
  assert.deepEqual([led0('gates-fpga'), led0('blinky-fpga')], ['P35', 'P53']);
});

test('#10935 New Project: the bench has the example\'s parts wired to the wings, whole, and checks with nothing to say', async () => {
  const want = { 'gates-fpga': { 'logic-switch': 4, led: 2 }, 'blinky-fpga': { 'logic-switch': 4, button: 2, 'pull-down': 2, led: 8, 'seg7-ca': 4, 7404: 1 },
    'selftest-fpga': { 'logic-switch': 8, button: 4, 'pull-down': 4, led: 8, 'seg7-ca': 4, 7404: 1 } };
  for (const [example, parts] of Object.entries(want)) {
    const project = `P${example.replace(/-/g, '')}`;
    const said = await call('new_project_from_example', { example, name: project, board: 'papilio-one' });
    assert.ok(!/^WARNING.*no part for/m.test(said), said);
    const m = JSON.parse(await P.readFile(project, 'bench.circ.json')), n = {};
    for (const p of m.parts) if (p.id !== 'F1') n[p.type] = (n[p.type] ?? 0) + 1;
    assert.deepEqual(n, parts, example);
    assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), [], example);
  }
});

test('#10935 a design that uses the wings by their names keeps their pins, the other ports on free ones; with all three used, a port left says so', () => {
  const b = board(), locs = (ports) => { const r = boardAutoAssign(ports, b, { byDirection: true }), l = Object.values(r.assignments).map((a) => a.loc); assert.equal(new Set(l).size, l.length); return { a: r.assignments, left: r.unmatched }; };
  const pinsOf = (r, name, n = 16) => Array.from({ length: n }, (_, i) => r.a[`${name}<${i}>`]?.loc), of = (name) => b.resources.find((x) => x.name === name).pins;
  for (const ports of [[bus('wing_a', 'out', 16), bus('led', 'out', 8), bus('sw', 'in', 8)], [bus('led', 'out', 8), bus('sw', 'in', 8), bus('wing_a', 'out', 16)]]) {
    const r = locs(ports);
    assert.deepEqual([pinsOf(r, 'wing_a'), pinsOf(r, 'led', 8), r.left], [of('wing_a'), of('wing_b').slice(0, 8), []]);
  }
  const all = locs([...WINGS.map((w) => bus(w, 'out', 16)), bus('led', 'out', 8)]);
  assert.deepEqual([WINGS.map((w) => pinsOf(all, w)), all.left, all.a['led<0>']], [WINGS.map(of), ['led'], undefined]);
});

test('#10935 a pin given to a wing\'s port and to a part\'s: an error that names the pin and the two, never a silent choice', () => {
  const b = board(), ports = [...WINGS.map((w) => bus(w, 'out', 16)), bus('led', 'out', 8), bus('sw', 'in', 8)];
  for (const [pins, message] of [[{ 'wing_a<0>': 'P18', 'led<0>': 'P18' }, 'The pin P18 is given to wing_a<0> and led<0>.'], [{ 'sw<3>': 'P85', 'wing_b<0>': 'P85' }, 'The pin P85 is given to sw<3> and wing_b<0>.'],
    [{ 'wing_c<15>': 'P17', 'led<7>': 'P17' }, 'The pin P17 is given to wing_c<15> and led<7>.']]) {
    assert.throws(() => planPins({ device: b.device, board: b, top: 't', ports, pins }), { message });
  }
});

test('#10935 a project made before (its wings no free pins, its parts none), opened: its constraints, its bench and every file as they were', async () => {
  const project = 'Before', all = async () => Object.fromEntries(await Promise.all((await P.fileTree(project)).map(async (f) => [f, await P.readFile(project, f)])));
  const groups = wings().map((r) => [r, r.group]);
  assert.deepEqual(groups.map(([, g]) => g), ['Headers', 'Headers', 'Headers']);
  try {
    for (const [r] of groups) r.group = 'Wings';   // (the board's description until #10935)
    await call('new_project_from_example', { example: 'blinky-fpga', name: project, board: 'papilio-one' });
  } finally { for (const [r, g] of groups) r.group = g; }
  const had = await all(), ucf = Object.keys(had).find((f) => f.endsWith('.ucf'));
  assert.deepEqual(Object.keys(parseUcf(had[ucf]).assignments).filter((n) => /^(led|sw|btn|seg|an|dp)/.test(n)), [], had[ucf]);
  assert.deepEqual(JSON.parse(had['bench.circ.json']).parts.map((p) => p.type), ['fpga-papilio-one']);
  await call('project_info', { project });
  await call('check_drawing', { project, file: 'bench.circ.json' });
  await call('check_constraints', { project });
  await P.readProject(project);
  assert.deepEqual(await all(), had);
});

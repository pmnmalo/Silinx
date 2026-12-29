// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA example on a board that lacks some of what it uses (#10324, core/board-example-bench.js): its bench the board and the
// missing LEDs, switches, buttons and displays, each on the header pin the board's constraints give its port, at the level the
// top reads; none for what the board has; the server's, the browser edition's and the MCP's the same; tried on the bench.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exampleBoardBench, boardBenchLine, untouchedBench, benchMadeAgain } from '../core/board-example-bench.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { partDefOf } from '../core/circuit-parts.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv } from './server-helpers.js';
import { exampleUcf, EXAMPLES as FPGA_EXAMPLES } from './examples-lib.mjs';
import { readPins } from '../core/constraints-format.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';

const ROOT = path.join(import.meta.dirname, '..');
function example(name) {
  const dir = path.join(ROOT, 'examples', name), ex = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files = {};
  for (const f of [...ex.files.map((x) => x.path), ex.constraints]) { try { files[f] = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { /* none */ } }
  return { ex, files };
}
const benchOf = async (name, board) => { const { ex, files } = example(name), t = await exampleBoardBench({ ...ex, board, device: resolveBoard(board).device }, files); return t && JSON.parse(t); };
const count = (m) => { const n = {}; for (const p of m?.parts ?? []) if (p.id !== 'F1') n[p.type] = (n[p.type] ?? 0) + 1; return n; };
/** The names on the net of a part's pin: the board's pins (J5_11, GND), else part.pin. */
const netOf = (m, ref) => { const { nets, pinNet } = circuitNets(m); return nets[pinNet.get(ref)].pins.map((q) => (q.part === 'F1' ? q.name : `${q.part}.${q.name}`)).sort(); };
const idOf = (m, label) => m.parts.find((p) => p.label === label).id;

let tmp, P, call;
before(async () => {
  tmp = await scratchEnv('silinx-board-example-bench-');
  P = await import('../server/projects.js');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#10324 blinky on the Tang Nano 20K: its switches and its display on J5 and J6, on the pins of Sipeed\'s schematic; its LEDs and buttons the board\'s', async () => {
  const m = await benchOf('blinky-fpga', 'tangnano20k');
  assert.deepEqual(count(m), { 'logic-switch': 4, 'seg7-ca': 4, 7404: 1 });
  // (powered from the board's 3V3 and GND, no supply)
  const u = m.parts.find((p) => p.type === '7404').id;
  assert.deepEqual([netOf(m, `${u}.14`).includes('3V3'), netOf(m, `${u}.7`).includes('GND')], [true, true]);
  // (an on 42, 41, 56, 54: J5's pins 5 to 8, each through an inverter to its digit's common anode)
  for (const [k, pin] of ['J5_5', 'J5_6', 'J5_7', 'J5_8'].entries()) {
    const out = netOf(m, `${idOf(m, `digit${k}`)}.8`).find((q) => q.startsWith(`${u}.`)), n = Number(/(\d)Y$/.exec(out)[1]);
    assert.deepEqual(netOf(m, `${u}.${{ 1: 1, 2: 3, 3: 5, 4: 9, 5: 11, 6: 13 }[n]}`), [pin, `${u}.${n}A`], `digit${k}`);
  }
  // (digit 0 the rightmost)
  const x = [0, 1, 2, 3].map((k) => m.parts.find((p) => p.label === `digit${k}`).x);
  assert.deepEqual([...x].sort((a, b) => b - a), x);
});

test('#10324 blinky on every board: each part on one header pin, no two pins of the board joined, no port of the board\'s own given one, the bench clean', async () => {
  for (const b of BOARDS) {
    const m = await benchOf('blinky-fpga', b.id);
    if (!m) continue;
    assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info').map((d) => d.message), [], b.id);
    // (no supply's + on an input's pin, nor on a button's or a switch's: 5 V is not for an FPGA's pin)
    for (const p of m.parts.filter((q) => ['spdt', 'button'].includes(q.type))) for (const { n } of partDefOf(p).pins) if (m.parts.some((q) => q.id === 'P1')) assert.ok(!netOf(m, `${p.id}.${n}`).includes('P1.+'), `${b.id} ${p.label}`);
    const { nets } = circuitNets(m), defs = partDefOf(m.parts[0]).pins, supply = new Set(defs.filter((p) => p.supply).map((p) => p.n));
    for (const n of nets) {
      const io = n.pins.filter((q) => q.part === 'F1' && !supply.has(q.n) && defs.find((p) => p.n === q.n)?.loc);
      assert.ok(new Set(io.map((q) => defs.find((p) => p.n === q.n).loc)).size <= 1, `${b.id}: ${io.map((q) => q.name)}`);
    }
    for (const p of m.parts.filter((q) => /^(sw|btn|led)/.test(q.label ?? ''))) {
      const signal = { 'logic-switch': [1], spdt: [2], button: [2], led: [1, 2] }[p.type].flatMap((n) => netOf(m, `${p.id}.${n}`)).filter((q) => !/\.|^(3V3|GND)$/.test(q));
      assert.equal(new Set(signal).size, 1, `${b.id} ${p.label}: ${signal}`);
    }
  }
});

test('#10324 what each board lacks: all on a Tang Primer 25K, two switches and two digits on an Arty Z7, nothing on a Basys2, a Nexys2 or a Nexys3', async () => {
  assert.deepEqual(count(await benchOf('blinky-fpga', 'tangprimer25k')), { 'logic-switch': 4, button: 2, 'pull-down': 2, led: 6, 'seg7-ca': 4, 7404: 1 });
  const z = await benchOf('blinky-fpga', 'arty-z7');
  assert.deepEqual(count(z), { 'logic-switch': 2, 'seg7-ca': 2, 7404: 1 });
  assert.deepEqual(z.parts.filter((p) => /^sw/.test(p.label ?? '')).map((p) => p.label), ['sw2', 'sw3']);   // (the board's own the first two)
  for (const b of ['basys2', 'nexys2', 'nexys3']) assert.equal(await benchOf('blinky-fpga', b), null, b);
  assert.equal((await benchOf('blinky-fpga', 'cmod-a7')).parts.some((p) => p.type === 'supply'), true);   // (no 3V3 on its headers)
  assert.equal((await benchOf('blinky-fpga', 'cmod-a7')).parts.filter((p) => p.type === 'led').length, 6);   // (two its own)
});

test('#9792 the bench on the pins of the constraints: each LED, switch and button on every board', async () => {
  const pinsOf = (board) => { const { text, device } = exampleUcf('blinky-fpga', { board }); return readPins(device, text).assignments; };
  const locOf = (m, names) => names.map((n) => partDefOf(m.parts[0]).pins.find((p) => p.n === n || p.name === n)?.loc).filter(Boolean);
  for (const b of BOARDS) {
    const m = await benchOf('blinky-fpga', b.id);
    if (!m) continue;
    const pins = pinsOf(b.id);
    for (const p of m.parts.filter((q) => /^(sw|btn|led)\[/.test(q.label ?? ''))) {
      const net = p.label.replace('[', '<').replace(']', '>'), on = partDefOf(p).pins.flatMap(({ n }) => locOf(m, netOf(m, `${p.id}.${n}`)));
      assert.deepEqual([...new Set(on)], [pins[net].loc], `${b.id} ${p.label}`);
    }
  }
});

test('#10324 none made: no board, a top that does not elaborate, no top', async () => {
  const { ex, files } = example('blinky-fpga'), nano = { ...ex, board: 'tangnano20k', device: resolveBoard('tangnano20k').device };
  assert.equal(await exampleBoardBench({ ...nano, board: null }, files), null);
  assert.equal(await exampleBoardBench({ ...nano, top: null }, files), null);
  assert.equal(await exampleBoardBench(nano, { ...files, 'src/top.vhd': 'entity top is' }), null);
});

test('#10324 New Project: the server\'s and the browser edition\'s bench the same; the MCP says it; a board with all of it, its board alone', async () => {
  const { text } = await call('new_project_from_example', { name: 'Srv', example: 'blinky-fpga', board: 'tangnano20k' });
  const line = 'its bench bench.circ.json: the Sipeed Tang Nano 20K and, wired to its header pins, what the example uses and the board lacks: switches, a 7-segment display';
  assert.ok(text.includes(`I${line.slice(1)}.`), text);
  const { ex, files } = example('blinky-fpga'), store = browserStore(memStorage()), ops = projectOps(() => store, { 'blinky-fpga': { json: ex, files } });
  await ops.create({ name: 'Web', template: 'blinky-fpga', board: 'tangnano20k', device: resolveBoard('tangnano20k').device });
  const web = JSON.parse((await store.load('Web')).files['bench.circ.json']), srv = JSON.parse(await P.readFile('Srv', 'bench.circ.json'));
  assert.deepEqual([web.parts.slice(1), web.wires], [srv.parts.slice(1), srv.wires]);
  assert.deepEqual([web.parts[0].type, web.parts[0].label], ['fpga-tangnano20k', 'tangnano20k']);
  assert.equal(`${boardBenchLine(web)}`, line);
  const own = await call('new_project_from_example', { name: 'Own', example: 'blinky-fpga' });
  assert.doesNotMatch(own.text, /the board lacks/);
  assert.deepEqual(JSON.parse(await P.readFile('Own', 'bench.circ.json')).parts.map((p) => p.type), ['fpga-basys2']);
  assert.equal(boardBenchLine(JSON.parse(await P.readFile('Own', 'bench.circ.json'))), null);
});

// the bench tried: what its parts show, its switches and buttons used
let made = 0;
const ownLeds = (r) => /'s board: LEDs? ([^.;\n]*)/.exec(r.text)?.[1];   // (the device's, LD8 on the board's own where LD0..LD7 are its header's; 'off' none)
async function tried(name, board, ms, set = {}) {
  const project = `T${++made}`;
  await call('new_project_from_example', { name: project, example: name, board });
  const m = JSON.parse(await P.readFile(project, 'bench.circ.json'));
  const controls = Object.entries(set).map(([label, on]) => ({ node: 'bench', control: idOf(m, label), on, at_ns: 1000 }));
  const r = await call('try_it', { project, bench: true, time_ns: ms * 1e6, controls });
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []], `${name} on ${board}`);
  return { m, lit: new Set((/bench's circuit: lit ([^\n]*)\./.exec(r.text)?.[1] ?? '').split(' ').filter((x) => x && x !== 'none')), text: r.text };
}

test('#10324 blinky tried on the bench: the display\'s zeros on the Tang Nano 20K; the first LED the board\'s own on the 9K and the UPduino (#9792), the header\'s on the 25K', async () => {
  // (its four digits at once, though the design lights one at a time, #10483)
  const nano = await tried('blinky-fpga', 'tangnano20k', 6);
  assert.deepEqual([...nano.lit].sort(), [0, 1, 2, 3].flatMap((k) => [...'abcdef'].map((x) => `digit${k}_${x}`)), nano.text);
  for (const [b, bench, own] of [['tangnano9k', [], 'LD8'], ['upduino', [], 'LD8'], ['tangprimer25k', [], 'LD8'], ['tangnano4k', [], 'LD8'], ['tangnano1k', [], 'LD8']]) {
    const r = await tried('blinky-fpga', b, 1);
    assert.deepEqual([[...r.lit].filter((x) => /^led/.test(x)), ownLeds(r)], [bench, own], b);
  }
});

// (the board alone on the bench: its own switches, those on other parts' pins, #10932, with them)
test('#11036 isqrt with the board alone on the bench: SW4, on another part\'s pin, is there (16: its root 4); uart has its serial port on the Tang Nano 1K and the OrangeCrab', async () => {
  const alone = async (name, board, controls = []) => {
    const project = `T${++made}`;
    await call('new_project_from_example', { name: project, example: name, board });
    const m = JSON.parse(await P.readFile(project, 'bench.circ.json')), f = m.parts.find((p) => p.id === 'F1');
    await P.writeFile(project, 'bench.circ.json', JSON.stringify({ ...m, parts: [f], wires: [] }));
    const r = await call('try_it', { project, bench: true, time_ns: 2e7, controls: controls.map((c) => ({ node: f.label, control: c, on: true, at_ns: 1000 })) });
    assert.deepEqual([r.data.warnings, r.data.errors], [[], []], `${name} on ${board}`);
    return /'s board: ([^\n]*)\.$/m.exec(r.text)[1];
  };
  for (const board of ['step-mxo2', 'tangnano4k', 'tangnano1k', 'orangecrab']) assert.match(await alone('isqrt-fpga', board, ['SW4']), /; display 0400$/, board);
  assert.match(await alone('uart-fpga', 'tangnano1k'), /; serial nothing sent$/);
  // (the OrangeCrab's serial port on its LD0's and LD1's pins, #10934: neither lit by it)
  assert.match(await alone('uart-fpga', 'orangecrab'), /^LEDs off; .*; serial nothing sent$/);
});

// a button's levels: from the board's 3V3, pulled down when released; to GND, pulled up, where BTN_LOW (the Tang Nano 4K)
test('#10324 a button at the level the top reads: pressed \'1\' on the Tang Primer 25K, \'0\' on the Tang Nano 4K', async () => {
  for (const [board, rail, pull] of [['tangprimer25k', '3V3', 'pull-down'], ['tangnano4k', 'GND', 'pull-up']]) {
    const m = await benchOf('blinky-fpga', board), b = idOf(m, 'btn[0]');
    assert.ok(netOf(m, `${b}.1`).includes(rail), `${board}: ${netOf(m, `${b}.1`)}`);
    const pulls = netOf(m, `${b}.2`).filter((q) => /^R/.test(q)).map((q) => m.parts.find((p) => p.id === q.split('.')[0]).type);
    assert.deepEqual(pulls, [pull], board);
  }
});

// gates-fpga: its LEDs tell the primes among the numbers on its four switches (2, 3, 5, 7, 11, 13): its bench's switches set to a number
const PRIMES = [2, 3, 5, 7, 11, 13];
test('#10324 gates tried on the bench: its LEDs lit for the primes its switches give, on the board\'s own LEDs where it has some (#9792); on the UPduino slide switches to GND, its inverter after them (#9752)', async () => {
  for (const board of ['tangnano9k', 'tangprimer20k', 'machxo3-sk', 'upduino', 'orangecrab', 'colorlight-i5']) {
    const bench = await benchOf('gates-fpga', board), sw = bench.parts.filter((p) => /^sw/.test(p.label ?? ''));
    assert.deepEqual(sw.map((p) => p.type), Array(4).fill(board === 'upduino' ? 'spdt' : 'logic-switch'), board);
    const bit = (p) => 1 << Number(/\d+/.exec(p.label)[0]);
    for (const n of [0, 2, 5, 6, 13]) {
      const r = await tried('gates-fpga', board, 0.1, Object.fromEntries(sw.map((p) => [p.label, !!(n & bit(p))])));
      // (both LEDs, the board's own and the header's, whose part on the bench lights too)
      const lit = ownLeds(r) === 'off' ? 0 : ownLeds(r).split(' ').filter((x) => /^LD\d+$/.test(x)).length;
      assert.equal(lit, PRIMES.includes(n) ? 2 : 0, `${board}: ${n}: ${ownLeds(r)} ${[...r.lit]}`);
    }
  }
});

// isqrt-fpga, whose top reads the switches at '0' when on (SW_LOW): the four on the bench are slide switches to GND; the root and
// the remainder read off the bench's display, its four digits as the eye sees them (lit one at a time, 1 ms each, #10483)
const DIGIT = { abcdef: 0, bc: 1, abdeg: 2, abcdg: 3, bcfg: 4, acdfg: 5, acdefg: 6, abc: 7, abcdefg: 8, abcdfg: 9 };
test('#10324 isqrt tried on the bench: the square root of its switches on its display, digits in their order (sw5: 32 = 5² + 7; sw7: 128 = 11² + 7)', async () => {
  for (const [board, on, want] of [['tangprimer20k', 'sw5', '0507'], ['certus-nx-versa', 'sw7', '1107']]) {
    const shown = {}, r = await tried('isqrt-fpga', board, 8.5, { [on]: true });
    assert.equal(r.m.parts.filter((p) => p.type === 'spdt').length, 4, board);
    const segs = [...r.lit].map((x) => /^digit(\d)_([a-g])$/.exec(x)).filter(Boolean);
    for (const k of [0, 1, 2, 3]) shown[k] = DIGIT[segs.filter((x) => Number(x[1]) === k).map((x) => x[2]).sort().join('')];
    assert.equal([3, 2, 1, 0].map((k) => shown[k]).join(''), want, board);
  }
});

// (#10932: the switches 4 to 7, and a serial port, on header pins that nothing else of the board has)
const NEW_PINS = { ulx3s: ['GP8', 'GN8', 'GP9', 'GN9'], 'ulx3s-vga': ['GP8', 'GN8', 'GP9', 'GN9'], 'tangnano1k-vga': ['P5_3', 'P5_4', 'P5_5', 'P5_6'] };
test('#10932 switches 4 to 7 on the ULX3S, with and without VGA, and the Tang Nano 1K + VGA: on the bench on their header pins, for isqrt, micro80 and selftest', async () => {
  for (const [board, pins] of Object.entries(NEW_PINS)) for (const name of ['isqrt-fpga', 'micro80-fpga', 'selftest-fpga']) {
    const m = await benchOf(name, board), at = (k) => m.parts.find((p) => new RegExp(`^sw\\[?${k}\\]?$`).test(p.label ?? ''));
    assert.deepEqual([4, 5, 6, 7].map((k) => [at(k)?.type, netOf(m, `${at(k)?.id}.1`).filter((n) => !/\./.test(n))]), pins.map((p) => ['logic-switch', [p]]), `${board} ${name}`);
    // (the ULX3S's own four are its DIP switch's)
    assert.equal(!!at(0), board === 'tangnano1k-vga', `${board} ${name}`);
    assert.deepEqual(exampleUcf(name, { board }).unmatched.filter((x) => /^sw/.test(x)), [], `${board} ${name}`);
  }
});

test('#10932 isqrt tried on the ULX3S\'s bench: the header\'s switches read (sw5: 32 = 5² + 7)', async () => {
  const shown = {}, r = await tried('isqrt-fpga', 'ulx3s', 8.5, { sw5: true });
  const segs = [...r.lit].map((x) => /^digit(\d)_([a-g])$/.exec(x)).filter(Boolean);
  for (const k of [0, 1, 2, 3]) shown[k] = DIGIT[segs.filter((x) => Number(x[1]) === k).map((x) => x[2]).sort().join('')];
  assert.equal([3, 2, 1, 0].map((k) => shown[k]).join(''), '0507');
});

test('#10932 uart\'s rx and tx on the Tang Nano 4K + VGA (P7_14, P7_15) and the Tang Nano 1K + VGA (P5_7, P5_8)', () => {
  for (const [board, want] of [['tangnano4k-vga', { rx: ['46', 'up'], tx: ['44', undefined] }], ['tangnano1k-vga', { rx: ['35', 'up'], tx: ['42', undefined] }]]) {
    const u = exampleUcf('uart-fpga', { board }), at = readPins(u.device, u.text).assignments;
    assert.deepEqual(Object.fromEntries(['rx', 'tx'].map((n) => [n, [at[n].loc, at[n].pull]])), want, board);
    assert.deepEqual(u.unmatched.filter((n) => /^[rt]x$/.test(n)), [], board);
  }
});

// (#10933: the display on three + VGA boards, on header pins nothing else of the board has; [a..g], the point, digits 0..3)
const DISPLAYS = {
  'tangnano9k-vga': [['76', '75', '74', '73', '72', '71', '70'], '37', ['48', '49', '31', '32']],
  'tangprimer25k-vga': [['G1', 'G2', 'L3', 'L4', 'F1', 'F2', 'A1'], 'E1', ['D1', 'E3', 'J2', 'J1']],
  'crosslink-nx-evn-vga': [['K2', 'K1', 'K3', 'K4', 'D17', 'E18', 'N5'], 'M6', ['N6', 'P5', 'R3', 'R4']],
};
test('#10933 the display of three + VGA boards: every example with every port on a pin, at 3.3 V; no pin of it another part\'s', () => {
  for (const [board, [seg, dp, an]] of Object.entries(DISPLAYS)) {
    const res = resolveBoard(board).resources, of = (n) => res.find((r) => r.name === n);
    assert.deepEqual([of('seg').pins, of('dp').pins, of('an').pins], [seg, [dp], an], board);
    for (const n of ['seg', 'dp', 'an']) assert.deepEqual([of(n).iostandard, of(n).pinIostandards, of(n).extra.activeLow, of(n).verified], ['LVCMOS33', undefined, true, false], `${board} ${n}`);
    const all = res.flatMap((r) => r.pins);
    assert.deepEqual(all.filter((p, i) => all.indexOf(p) !== i), [], board);
    for (const name of FPGA_EXAMPLES) {
      const u = exampleUcf(name, { board }), at = readPins(u.device, u.text).assignments;
      assert.deepEqual(u.unmatched, [], `${name} on ${board}`);
      if (at.dp) assert.deepEqual([[0, 1, 2, 3, 4, 5, 6].map((k) => at[`seg<${k}>`].loc), at.dp.loc, [0, 1, 2, 3].map((k) => at[`an<${k}>`].loc)], [seg, dp, an], `${name} on ${board}`);
    }
  }
});

test('#10933 their display on the bench New Project makes: four digits, each segment and digit on its header pin', async () => {
  for (const [board, [seg, dp, an]] of Object.entries(DISPLAYS)) {
    const m = await benchOf('blinky-fpga', board), pins = partDefOf(m.parts.find((p) => p.id === 'F1')).pins, u = m.parts.find((p) => p.type === '7404').id;
    const loc = (ref) => netOf(m, ref).filter((n) => !/\./.test(n)).map((n) => String(pins.find((q) => q.name === n)?.loc ?? n).toUpperCase());
    const inputs = [1, 3, 5, 9, 11, 13].flatMap((k) => loc(`${u}.${k}`));
    assert.equal(count(m)['seg7-ca'], 4, board);
    assert.deepEqual([...inputs].sort(), [...an].sort(), board);
    const digit = m.parts.find((p) => p.label === 'digit0'), on = partDefOf(digit).pins.flatMap((q) => loc(`${digit.id}.${q.n}`));
    assert.deepEqual([...new Set(on)].sort(), [...seg, dp].sort(), board);
    assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), [], board);
  }
});

test('#10933 isqrt tried on the three benches: 32 = 5² + 7 on the display; 0 on the CrossLink-NX\'s, its switches the board\'s own, open', async () => {
  for (const [board, set, want] of [['tangnano9k-vga', { 'sw[5]': true }, '0507'], ['tangprimer25k-vga', { 'sw[5]': true }, '0507'], ['crosslink-nx-evn-vga', {}, '0000']]) {
    const shown = {}, r = await tried('isqrt-fpga', board, 8.5, set);
    for (const x of [...r.lit].map((s) => /^digit(\d)_([a-g])$/.exec(s)).filter(Boolean)) (shown[x[1]] ??= []).push(x[2]);
    assert.equal([3, 2, 1, 0].map((k) => DIGIT[(shown[k] ?? []).sort().join('')]).join(''), want, board);
  }
});

test('#10933 a project made on the Tang Nano 9K + VGA before: its constraints without the display, its bench made as it was, with none', async () => {
  const { ex, files } = example('blinky-fpga'), pj = { ...ex, board: 'tangnano9k-vga', device: resolveBoard('tangnano9k-vga').device, constraints: 'constraints/blinky.cst' };
  const before = exampleUcf('blinky-fpga', { board: 'tangnano9k-vga' }).text.split('\n').filter((l) => !/"(seg\[\d\]|an\[\d\]|dp)"/.test(l)).join('\n');
  const had = { ...files, [pj.constraints]: before }, bench = await exampleBoardBench(pj, had, { constraints: before });
  assert.equal(count(JSON.parse(bench))['seg7-ca'], undefined);
  assert.deepEqual((await untouchedBench(bench, pj, had))?.ownPins, false);
});

// (#10932: switches 4 to 7 on pins another part of the board has, left free by the example: core/spare-parts.js)
test('#10932 switches 4 to 7 of the STEP-MXO2, the Tang Nano 1K and the Tang Nano 4K on the bench, on the pins their LEDs and buttons leave free, none on a pin of another part', async () => {
  const PINS = { 'step-mxo2': ['N3', 'P2', 'B2', 'A10'], tangnano1k: ['20', '34', '35', '42'], tangnano4k: ['23', '22', '21', '20'] };
  for (const [board, name] of [['step-mxo2', 'isqrt-fpga'], ['step-mxo2', 'micro80-fpga'], ['step-mxo2', 'selftest-fpga'], ['tangnano1k', 'isqrt-fpga'], ['tangnano4k', 'isqrt-fpga']]) {
    const m = await benchOf(name, board), pins = partDefOf(m.parts.find((p) => p.id === 'F1')).pins;
    assert.deepEqual([4, 5, 6, 7].map((k) => {
      const p = m.parts.find((x) => new RegExp(`^sw\\[?${k}\\]?$`).test(x.label ?? '')), net = netOf(m, `${p.id}.1`).filter((n) => !/\./.test(n));
      return [p.type, net.length, String(pins.find((q) => q.name === net[0])?.loc ?? net[0]).toUpperCase()];
    }), PINS[board].map((pin) => ['logic-switch', 1, pin]), `${name} on ${board}`);
  }
});

test('#10932 a project made on the ULX3S before: its constraints without sw 4 to 7, its bench still known as the example\'s and made as it was', async () => {
  const { ex, files } = example('isqrt-fpga'), pj = { ...ex, board: 'ulx3s', device: resolveBoard('ulx3s').device, constraints: 'constraints/isqrt.lpf' };
  const before = exampleUcf('isqrt-fpga', { board: 'ulx3s' }).text.split('\n').filter((l) => !/"sw\[[4-7]\]"/.test(l)).join('\n');
  const had = { ...files, [pj.constraints]: before }, bench = await exampleBoardBench(pj, had, { constraints: before });
  assert.deepEqual(count(JSON.parse(bench)), { 'seg7-ca': 4, 7404: 1 });
  assert.deepEqual((await untouchedBench(bench, pj, had))?.ownPins, false);
});

// ------------------------------------------------------------------ the project's board changed

const bench = async (name) => JSON.parse(await P.readFile(name, 'bench.circ.json'));
const write = (name, m) => P.writeFile(name, 'bench.circ.json', JSON.stringify(m, null, 2));
// a bench without its device's name: its parts and wires
const plain = (m) => ({ parts: m.parts.map(({ label, ...p }) => (p.id === 'F1' ? p : { ...p, label })), wires: m.wires });
const warned = (text) => text.split('\n').filter((l) => /^WARNING/.test(l) && !/was not converted/.test(l));
const CHANGES = [['set_design_properties', { update_constraints: true }], ['change_device', {}]];

for (const [tool, more] of CHANGES) test(`#10324 ${tool}: an example's bench made again for its new board, as New Project makes it there, and back, no warning; a board with all of it, its board alone`, async () => {
  const name = `C${tool.slice(0, 3)}`;
  await call('new_project_from_example', { name, example: 'blinky-fpga', board: 'arty-s7' });
  const first = plain(await bench(name));
  for (const [board, says] of [['zybo-z7', 'the Digilent Zybo Z7 and, wired to its header pins, what the example uses and the board lacks: a 7-segment display'],
    ['tangnano20k', 'the Sipeed Tang Nano 20K and, wired to its header pins, what the example uses and the board lacks: switches, a 7-segment display'],
    ['arty-s7', 'the Digilent Arty S7 and, wired to its header pins, what the example uses and the board lacks: switches, a 7-segment display']]) {
    const r = await call(tool, { project: name, board, ...more });
    assert.deepEqual(warned(r.text), [], board);
    const fresh = `${name}${board.replace(/-/g, '')}`;
    await call('new_project_from_example', { name: fresh, example: 'blinky-fpga', board });
    assert.deepEqual(plain(await bench(name)), plain(await bench(fresh)), board);
    assert.ok(r.text.split('\n').some((l) => l === (`its bench bench.circ.json: ${says}.`)), r.text);
    assert.equal((await bench(name)).parts[0].label, board.replace(/-/g, '_'));   // (its device's name its folder's)
  }
  assert.deepEqual(plain(await bench(name)), first);
  const r = await call(tool, { project: name, board: 'basys3', ...more });
  assert.deepEqual(warned(r.text), []);
  assert.ok(r.text.includes('its bench bench.circ.json: the Digilent Basys 3 alone, which has all the example uses.'), r.text);
  assert.deepEqual([(await bench(name)).parts.map((p) => p.type), (await bench(name)).wires], [['fpga-basys3'], []]);
  // (a board alone says not that an example made it: alone on the next board too)
  const back = await call(tool, { project: name, board: 'arty-s7', ...more });
  assert.deepEqual([warned(back.text), (await bench(name)).parts.map((p) => p.type)], [[], ['fpga-arty-s7']]);
});

test('#10324 a bench the user changed is kept on the new board, its wires left without a pin said: a part moved, one added, a wire off', async () => {
  const touch = {
    moved: (m) => { m.parts.at(-1).x += 1; }, added: (m) => { m.parts.push({ id: 'D9', type: 'led', x: 90, y: 90 }); }, unwired: (m) => { m.wires.pop(); },
  };
  for (const [what, edit] of Object.entries(touch)) for (const [tool, more] of CHANGES) {
    const name = `U${what}${tool.slice(0, 3)}`;
    await call('new_project_from_example', { name, example: 'blinky-fpga', board: 'arty-s7' });
    const m = await bench(name);
    edit(m);
    await write(name, m);
    const kept = (await bench(name)).parts.slice(1), r = await call(tool, { project: name, board: 'tangnano20k', ...more });
    assert.deepEqual((await bench(name)).parts.slice(1).map((p) => [p.id, p.x, p.y]), kept.map((p) => [p.id, p.x, p.y]), name);
    const w = warned(r.text);
    assert.equal(w.length, 1, r.text);
    assert.match(w[0], tool === 'change_device' ? /^WARNING: arty_s7: \d+ wire\(s\) removed, the Sipeed Tang Nano 20K has no pin of their names$/
      : /^WARNING: its bench bench\.circ\.json: its Digilent Arty S7 the Sipeed Tang Nano 20K now, where it was; \d+ wire end\(s\) no longer on one of its pins$/);
  }
});

test('#10324 set_design_properties, the constraints kept: the bench kept too, its wires said', async () => {
  await call('new_project_from_example', { name: 'Keep', example: 'blinky-fpga', board: 'arty-s7' });
  // (of the 15 ends on the Arty S7's Pmods, the 8 on their pins 1–6's row, where the Zybo Z7 has none, #10440)
  const parts = (await bench('Keep')).parts.slice(1), r = await call('set_design_properties', { project: 'Keep', board: 'zybo-z7' });
  assert.deepEqual((await bench('Keep')).parts.slice(1), parts);
  assert.ok(warned(r.text).some((l) => /^WARNING: its bench bench\.circ\.json: its Digilent Arty S7 the Digilent Zybo Z7 now, where it was; 8 wire end\(s\) no longer on one of its pins$/.test(l)), r.text);
});

test('#10324 made again, the device\'s settings and the bench\'s language kept; the language alone changed, the bench as it was', async () => {
  const { ex, files } = example('blinky-fpga'), on = (board) => ({ ...ex, board, device: resolveBoard(board).device, constraints: null });
  const m = JSON.parse(await exampleBoardBench(on('arty-z7'), files));
  Object.assign(m, { lang: 'verilog' });
  Object.assign(m.parts[0], { label: 'mine', module: 'top', constraints: 'mine/constraints/top.xdc', lang: 'verilog', verilogStandard: 'sv', ps: 'true' });
  const was = await untouchedBench(JSON.stringify(m), on('arty-z7'), files);
  assert.ok(was);
  // (the new board's part placed, with none of them but its name)
  const placed = { ...m, parts: [{ id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'mine' }, ...m.parts.slice(1)] };
  const r = JSON.parse((await benchMadeAgain(JSON.stringify(placed), on('zybo-z7'), files, was)).text), { label, module, constraints, lang, verilogStandard, ps } = r.parts[0];
  assert.deepEqual([r.lang, label, module, constraints, lang, verilogStandard, ps], ['verilog', 'mine', 'top', 'mine/constraints/top.xdc', 'verilog', 'sv', 'true']);
  assert.equal(await untouchedBench('{', on('arty-z7'), files), null);
  assert.equal(await untouchedBench(JSON.stringify({ ...m, parts: [m.parts[0]], wires: [] }), on('arty-z7'), files), null);
  await call('new_project_from_example', { name: 'Lang', example: 'blinky-fpga', board: 'arty-s7' });
  const parts = ({ parts, wires }) => [parts.slice(1), wires], before = parts(await bench('Lang')), l = await call('change_device', { project: 'Lang', preferred_language: 'verilog' });
  assert.deepEqual([parts(await bench('Lang')), warned(l.text)], [before, []]);
  assert.ok(!/example uses/.test(l.text), l.text);
});

test('#10324 change_device: pins the user moved kept by their names, the bench on them', async () => {
  await call('new_project_from_example', { name: 'Pins', example: 'blinky-fpga', board: 'arty-s7' });
  const { readPins } = await import('../core/constraints-format.js'), locs = async () => { const pj = await P.readProject('Pins'); return readPins(pj.device, await P.readFile('Pins', pj.constraints), {}).assignments; };
  // (two of the board's own LEDs exchanged: the bench as it was made)
  const pj = await P.readProject('Pins'), a = await locs(), [x, y] = [a['led<0>'].loc, a['led<1>'].loc], text = await P.readFile('Pins', pj.constraints);
  await P.writeFile('Pins', pj.constraints, text.replaceAll(`PACKAGE_PIN ${x} `, 'PACKAGE_PIN @ ').replaceAll(`PACKAGE_PIN ${y} `, `PACKAGE_PIN ${x} `).replaceAll('PACKAGE_PIN @ ', `PACKAGE_PIN ${y} `));
  const r = await call('change_device', { project: 'Pins', board: 'arty-a7' }), leds = resolveBoard('arty-a7').resources.find((q) => q.name === 'led').pins, now = await locs();
  assert.deepEqual([now['led<0>'].loc, now['led<1>'].loc], [leds[1], leds[0]], r.text);
  assert.ok(!/wire\(s\) removed/.test(r.text), r.text);
  // (each part's pin the one its port has in the constraints)
  const m = await bench('Pins'), defs = partDefOf(m.parts[0]).pins, seg = Object.keys(now).filter((k) => /^an</.test(k) && defs.some((d) => d.loc === now[k].loc && !d.onboard));
  assert.ok(seg.length);
  for (const k of seg) assert.ok(circuitNets(m).nets.some((n) => n.pins.some((q) => q.part === 'F1' && defs.find((d) => d.n === q.n)?.loc === now[k].loc) && n.pins.some((q) => q.part.startsWith('U'))), k);
});

// (#10934: LEDs 3 to 7 on the five header pins nothing else of the OrangeCrab + VGA has, after its RGB LED)
test('#10934 the OrangeCrab + VGA\'s eight LEDs: LD0 to LD2 its RGB LED as before, LD3 to LD7 on 1, 6, 5, SCL and SDA, in every example, each pin once; its bench five LEDs from 3V3', async () => {
  const board = 'orangecrab-vga', b = resolveBoard(board), all = b.resources.flatMap((r) => r.pins), LED = ['K4', 'M3', 'J3', 'M18', 'B9', 'B10', 'C9', 'C10'];
  assert.deepEqual(all.filter((p, i) => all.indexOf(p) !== i), []);
  const led = b.resources.find((r) => r.name === 'led');
  assert.deepEqual([led.at, led.pins, led.labels, led.iostandard, led.extra.activeLow, led.verified], [3, LED.slice(3), ['led<3>', 'led<4>', 'led<5>', 'led<6>', 'led<7>'], 'LVCMOS33', true, false]);
  for (const name of FPGA_EXAMPLES) {
    const u = exampleUcf(name, { board }), at = readPins(u.device, u.text).assignments, leds = Object.keys(at).filter((n) => /^led</.test(n));
    assert.deepEqual(leds.map((n) => at[n].loc), LED.slice(0, leds.length), name);
    assert.deepEqual(u.unmatched.filter((x) => /^led/.test(x)), [], name);
  }
  // (a top with no LED_LOW too, one LED named alone, and a design with a port on the RGB LED: the header's alone)
  const bus = (name, dir, width) => ({ name, dir, width, msb: width - 1, lsb: 0 }), given = (ports) => Object.fromEntries(Object.entries(boardAutoAssign(ports, b, { byDirection: true }).assignments).map(([n, a]) => [n, a.loc]));
  assert.deepEqual(Object.values(given([bus('led', 'out', 8)])), LED);
  assert.deepEqual(given([{ name: 'led3', dir: 'out', width: 1, msb: null, lsb: null }]), { led3: 'M18' });
  assert.deepEqual(given([bus('rgb_n', 'out', 3), bus('led', 'out', 2)]), { 'rgb_n<0>': 'K4', 'rgb_n<1>': 'M3', 'rgb_n<2>': 'J3', 'led<0>': 'M18', 'led<1>': 'B9' });
  const m = await benchOf('blinky-fpga', board), pins = partDefOf(m.parts.find((p) => p.id === 'F1')).pins;
  assert.deepEqual([3, 4, 5, 6, 7].map((k) => {
    const p = m.parts.find((x) => new RegExp(`^led\\[?${k}\\]?$`).test(x.label ?? '')), on = [1, 2].map((n) => netOf(m, `${p.id}.${n}`).filter((q) => !/\./.test(q)).map((q) => pins.find((x) => x.name === q).loc ?? q));
    return [p.type, ...on];
  }), LED.slice(3).map((pin) => ['led', ['3V3'], [pin]]));
  assert.equal(count(m).led, 5);
  assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), []);
});

test('#10934 a project made on the OrangeCrab + VGA before: its constraints with three LEDs, its bench made as it was, with none', async () => {
  const { ex, files } = example('traffic-fpga'), pj = { ...ex, board: 'orangecrab-vga', device: resolveBoard('orangecrab-vga').device, constraints: 'constraints/traffic.lpf' };
  const before = exampleUcf('traffic-fpga', { board: 'orangecrab-vga' }).text.split('\n').filter((l) => !/"led\[[3-7]\]"/.test(l)).join('\n');
  assert.match(before, /"led\[2\]" SITE "J3"/);
  const had = { ...files, [pj.constraints]: before }, bench = await exampleBoardBench(pj, had, { constraints: before });
  assert.equal(count(JSON.parse(bench)).led, undefined);
  assert.deepEqual((await untouchedBench(bench, pj, had))?.ownPins, false);
});

// (#10934: the parts on pins others of the board have, on the bench: the iCEBreaker's and the OrangeCrab's)
test('#10934 the bench of the examples they complete: each part on its pin, none on a pin of another; tried: isqrt on the OrangeCrab with sw 5 on 0, and traffic\'s LEDs', async () => {
  const locs = (m, port, bits, pin) => { const pins = partDefOf(m.parts.find((p) => p.id === 'F1')).pins; return bits.map((k) => {
    const p = m.parts.find((x) => new RegExp(`^${port}\\[?${k}\\]?$`).test(x.label ?? '')), on = netOf(m, `${p.id}.${pin}`).filter((n) => !/\./.test(n));
    return [on.length, String(pins.find((q) => q.name === on[0])?.loc ?? on[0]).toUpperCase()];
  }); };
  const one = (pins) => pins.map((p) => [1, p]);
  const uart = await benchOf('uart-fpga', 'icebreaker'), traffic = await benchOf('traffic-fpga', 'orangecrab'), isqrt = await benchOf('isqrt-fpga', 'orangecrab'), gates = await benchOf('gates-fpga', 'orangecrab-vga');
  assert.deepEqual(locs(uart, 'led', [5, 6, 7], 1), one(['38', '34', '31']));           // (active high: from the pin to GND)
  assert.deepEqual(locs(traffic, 'led', [3, 4, 5, 6, 7], 2), one(['N15', 'N17', 'M18', 'B10', 'C9']));   // (active low: from 3V3 to the pin)
  assert.deepEqual(locs(isqrt, 'sw', [4, 5, 6, 7], 1), one(['N15', 'N17', 'M18', 'C10']));
  assert.deepEqual(locs(gates, 'sw', [1, 2, 3], 1), one(['B9', 'B10', 'C9']));
  for (const m of [uart, traffic, isqrt, gates]) assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), []);
  const shown = {}, r = await tried('isqrt-fpga', 'orangecrab', 8.5, { 'sw[5]': true });
  for (const x of [...r.lit].map((s) => /^digit(\d)_([a-g])$/.exec(s)).filter(Boolean)) (shown[x[1]] ??= []).push(x[2]);
  assert.equal([3, 2, 1, 0].map((k) => DIGIT[(shown[k] ?? []).sort().join('')]).join(''), '0507');
});
test('#10934 a project made on the OrangeCrab before: traffic\'s constraints without LEDs 3 to 7, its bench made as it was', async () => {
  const { ex, files } = example('traffic-fpga'), pj = { ...ex, board: 'orangecrab', device: resolveBoard('orangecrab').device, constraints: 'constraints/traffic.lpf' };
  const before = exampleUcf('traffic-fpga', { board: 'orangecrab' }).text.split('\n').filter((l) => !/"led\[[3-7]\]"/.test(l)).join('\n');
  const had = { ...files, [pj.constraints]: before }, bench = await exampleBoardBench(pj, had, { constraints: before });
  assert.equal(count(JSON.parse(bench)).led, undefined);
  assert.deepEqual((await untouchedBench(bench, pj, had))?.ownPins, false);
});

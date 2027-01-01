// The I/O standards of a UCF's pins (#10539, packages/silinx-fpga/src/pin-standards.js): a new file gives each pin its
// board's, on every board whose constraints are a UCF, for a VHDL top and a Verilog one; a file that has none gets none with a
// pin more; one that has them gets the board's; the user's own is kept; no bank at two voltages, every pin of the board in use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARDS, findFamily, familyOf, resolveBoard } from '../core/devices.js';
import { compile, elaborate } from '../core/compile.js';
import { boardConstraintsFile, ucfPort } from '../core/board-constraints.js';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { planPins } from '../core/pin-planning.js';
import { boardDrop } from '../core/pin-board.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { pinsText } from '../core/bench-constraints.js';
import { chosenPins } from '../core/chip-bench.js';
import { boardAutoAssign, constraintsFormatOf, givesStandards, parseUcf, standardOnPin } from '../packages/silinx-fpga/src/parts.js';
import { bankVccoConflicts } from '../packages/silinx-fpga/src/open-flow-nextpnr.js';
import { vccoOfStandard } from '../packages/silinx-fpga/src/fpga/device-sites.js';
import { s6Sites } from '../packages/silinx-fpga/src/fpga/s6/sites.js';
import { findDeviceGraph, loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { runFlow, loadBitDbS6, yosysNode, nextpnrS6Node } from '../packages/silinx-fpga/src/node.js';
import { nextpnrNode } from '../packages/silinx-fpga/src/nextpnr-node.js';
import { loadDb } from '../packages/silinx-fpga/src/fpga/bitdb-node.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { example } from '../scripts/example-project.mjs';

const boardOf = id => { const r = resolveBoard(id); return { ...r.board, device: r.device, resources: r.resources }; };
const UCF_BOARDS = Object.values(BOARDS).map(b => b.id).filter(id => constraintsFormatOf(resolveBoard(id).device) === 'ucf');
// what each board's pins are, from the table of the issue (the makers' files and guides), not from the boards' descriptions
const PINS = {
  basys2: { LVCMOS33: 62 }, nexys2: { LVCMOS33: 72 }, 's3e-starter': { LVCMOS33: 31, LVTTL: 40 }, 'papilio-one': { LVCMOS33: 51 }, 'papilio-one-vga': { LVCMOS33: 51 },
  'panologic-g1': { LVCMOS33: 9 }, 's3-starter': { LVCMOS33: 45 }, 's3a-starter': { LVCMOS33: 112 }, 'elbert-v2': { LVCMOS33: 86 }, nexys3: { LVCMOS33: 122 },
  atlys: { LVCMOS33: 72, LVCMOS18: 6 }, 'panologic-g2': { LVCMOS33: 108, LVCMOS18: 90 }, 'panologic-g2-parts': { LVCMOS33: 103, LVCMOS18: 90 }, 'mimas-v2': { LVCMOS33: 79 }, 'edge-spartan6': { LVCMOS33: 92 }, 'cmod-s6': { LVCMOS33: 53 },
};
const count = assignments => Object.values(assignments).reduce((c, a) => ({ ...c, [a.iostandard ?? 'none']: (c[a.iostandard ?? 'none'] ?? 0) + 1 }), {});
const allPorts = b => b.resources.map(r => ({ name: r.name, dir: r.dir, width: r.pins.length, msb: r.pins.length > 1 ? r.pins.length - 1 : null, lsb: r.pins.length > 1 ? 0 : null }));
const diagnostics = (b, text, ports) => constraintsFileDiagnostics('top.ucf', text, { top: 'top', ports, device: b.device, board: b, iostandards: findFamily(familyOf(b.device.part)).ioStandards });

// the package pins at another voltage than their bank's first, the bank by the device's own graph ([]: none; null: no graph)
function bankMixes(b, assignments) {
  const graph = findDeviceGraph(`${b.device.part}${b.device.package}${b.device.speed}`);
  if (!graph) return null;
  const device = loadDeviceCache(graph), ios = Object.entries(assignments).map(([name, a]) => ({ name, ...a }));
  if (!/^xc6s/.test(b.device.part)) return bankVccoConflicts(ios, device);
  const pads = s6Sites(device).pads, volts = new Map();
  return ios.filter(x => { const k = pads.get(x.loc).bank, v = vccoOfStandard(x.iostandard ?? 'LVCMOS25'); if (!volts.has(k)) volts.set(k, v); return volts.get(k) !== v; }).map(x => x.name);
}

test('a new file: every pin of every board of the Spartans at its board\'s standard, no bank at two voltages, Check Constraints with nothing to say', () => {
  assert.deepEqual([...UCF_BOARDS].sort(), Object.keys(PINS).sort());
  const graphs = [];
  for (const id of UCF_BOARDS) {
    const b = boardOf(id), ports = allPorts(b), r = planPins({ device: b.device, board: b, top: 'top', ports, auto: true });
    const { assignments } = parseUcf(r.text, { ports });
    assert.deepEqual(count(assignments), PINS[id], id);
    assert.deepEqual(diagnostics(b, r.text, ports), [], id);
    const mixes = bankMixes(b, assignments);
    if (mixes) { graphs.push(id); assert.deepEqual(mixes, [], id); }
    // (the Pano Logic G2's DDR2 at 1.8 V, its banks 1 and 3 of its own: test/boards-panologic-g2.test.js, #12105)
    else if (id.startsWith('panologic-g2')) assert.deepEqual(Object.entries(assignments).filter(([n, a]) => (vccoOfStandard(a.iostandard) === 1.8) !== /^ddr2/.test(n)), [], id);
    // (no graph of the device: one voltage on the whole board)
    else assert.deepEqual([...new Set(Object.values(assignments).map(a => vccoOfStandard(a.iostandard)))], [3.3], id);
  }
  assert.deepEqual(graphs.sort(), ['atlys', 'basys2', 'edge-spartan6', 'mimas-v2', 'nexys2', 'nexys3', 'panologic-g1', 's3e-starter']);
});

test('a new project\'s file, of a VHDL top and of a Verilog one: the same text, each pin with its standard', () => {
  const VHDL = `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk : in std_logic; sw : in std_logic_vector(3 downto 0); led : out std_logic_vector(3 downto 0)); end top;
architecture rtl of top is begin process (clk) begin if rising_edge(clk) then led <= sw; end if; end process; end rtl;`;
  const VERILOG = 'module top (input clk, input [3:0] sw, output reg [3:0] led); always @(posedge clk) led <= sw; endmodule';
  for (const id of UCF_BOARDS) {
    const b = boardOf(id), [v, w] = [['top.vhd', 'vhdl', VHDL], ['top.v', 'verilog', VERILOG]].map(([path, lang, text]) => {
      const design = elaborate(compile([{ path, lang, text }]), 'top');
      assert.deepEqual(design.diags ?? [], [], `${id} ${lang}`);
      return boardConstraintsFile('top', design.top.ports.map(ucfPort), b).text;
    });
    assert.equal(v, w, id);
    const { assignments } = parseUcf(v);
    assert.deepEqual(Object.values(assignments).filter(a => a.loc && !a.iostandard), [], id);
  }
});

test('the Spartan-3E Starter Kit: LVTTL and LVCMOS33 in one file, as UG230 says, of one bank voltage', () => {
  const b = boardOf('s3e-starter'), bus = (name, dir, n) => ({ name, dir, width: n, msb: n - 1, lsb: 0 });
  const { assignments: a } = boardAutoAssign([{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, bus('sw', 'in', 4), bus('led', 'out', 8)], b);
  assert.deepEqual([a.clk, a['sw<0>'], a['led<0>']].map(x => [x.loc, x.iostandard]), [['C9', 'LVCMOS33'], ['L13', 'LVTTL'], ['F12', 'LVTTL']]);
  assert.deepEqual(bankMixes(b, a), []);
  // (one of them with none, LVCMOS25: what the rule keeps out, and the toolchain refuses)
  assert.equal(bankMixes(b, { ...a, 'led<0>': { loc: 'F12' } }).length > 0, true);
});

test('the Atlys: the buttons and SW7 at 1.8 V, the others at 3.3 V; a bit moved from one to the other takes the new pin\'s', () => {
  const b = boardOf('atlys'), ports = [{ name: 'sw', dir: 'in', width: 8, msb: 7, lsb: 0 }, { name: 'btn', dir: 'in', width: 2, msb: 1, lsb: 0 }];
  const plan = o => planPins({ device: b.device, board: b, top: 'top', ports, ...o });
  const r = plan({ auto: true });
  assert.deepEqual([r.assignments['sw<7>'], r.assignments['sw<0>']].map(x => [x.loc, x.iostandard]), [['E4', 'LVCMOS18'], ['A10', 'LVCMOS33']]);
  const moved = plan({ text: r.text, pins: { 'sw<7>': '', 'sw<0>': 'E4' } });
  assert.deepEqual([moved.assignments['sw<0>'].loc, moved.assignments['sw<0>'].iostandard], ['E4', 'LVCMOS18']);
  assert.deepEqual(diagnostics(b, r.text, ports), []);
});

const B2 = boardOf('basys2'), PORTS = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'sw', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 }];
const plan = o => planPins({ device: B2.device, board: B2, top: 'top', ports: PORTS, ...o });
const std = r => Object.fromEntries(Object.entries(r.assignments).map(([n, a]) => [n, a.iostandard ?? null]));
const OLD = 'NET "clk" LOC = "B8" ;\nNET "sw<0>" LOC = "P11" ;\nNET "led<0>" LOC = "M5" ;\n';
const WITH = OLD.replaceAll(' ;', ' | IOSTANDARD = LVCMOS33 ;');

test('a file whose pins have none: opened and saved the same, a pin more or all of them assigned again with none', () => {
  for (const r of [plan({ text: OLD }), plan({ text: OLD, pins: { 'led<1>': 'M11' } }), plan({ text: OLD, pins: { 'led<0>': 'P7' } }), plan({ text: OLD, auto: true })]) {
    assert.doesNotMatch(r.text, /IOSTANDARD/);
    assert.deepEqual(bankMixes(B2, r.assignments), []);
  }
  // Clear All, then its pins again: a new file's
  assert.deepEqual([...new Set(Object.values(std(plan({ text: OLD, clear: true, auto: true }))))], ['LVCMOS33']);
  // one standard of the user's among pins with none: the next pin as the most of them
  assert.deepEqual(std(plan({ text: OLD.replace('"M5"', '"M5" | IOSTANDARD = LVCMOS33'), pins: { 'led<1>': 'M11' } })), { clk: null, 'sw<0>': null, 'led<0>': 'LVCMOS33', 'led<1>': null });
});

test('a file whose pins have them: a pin more gets the board\'s; by a wildcard, the wildcard\'s alone', () => {
  for (const [r, said] of [[plan({ text: WITH, pins: { 'led<1>': 'm11' } }), ["1 port bit(s) of 'top' have no LOC: sw<1>"]], [plan({ text: WITH, auto: true }), []]]) {
    assert.deepEqual([...new Set(Object.values(std(r)))], ['LVCMOS33']);
    assert.deepEqual(diagnostics(B2, r.text, PORTS).map(d => d.message), said);
  }
  const wild = plan({ text: `NET "*" IOSTANDARD = LVCMOS33 ;\n${OLD}`, pins: { 'led<1>': 'M11' } });
  assert.deepEqual(std(wild), { '*': 'LVCMOS33', clk: null, 'sw<0>': null, 'led<0>': null, 'led<1>': null });
  assert.match(wild.text, /^NET "\*" .*IOSTANDARD = LVCMOS33 ;/m);
});

test('a standard the user picked, and a pin left without one: kept by Auto-assign and by a move; an attribute given wins', () => {
  const mine = WITH.replace('"M5" | IOSTANDARD = LVCMOS33', '"M5" | IOSTANDARD = LVTTL');
  assert.equal(std(plan({ text: mine, auto: true }))['led<0>'], 'LVTTL');
  assert.equal(std(plan({ text: mine, pins: { 'led<0>': 'P7' } }))['led<0>'], 'LVTTL');
  assert.equal(std(plan({ text: WITH.replace('"M5" | IOSTANDARD = LVCMOS33', '"M5"'), auto: true }))['led<0>'], null);
  assert.equal(std(plan({ auto: true, attributes: { 'led<1>': { iostandard: 'LVTTL' } } }))['led<1>'], 'LVTTL');
  assert.equal(std(plan({ auto: true, attributes: { 'led<1>': { iostandard: 'none' } } }))['led<1>'], null);
});

test('a pin of the user\'s own, not on the board: no standard is made up for it, and Check Constraints warns of the pin as before', () => {
  const r = plan({ text: WITH, pins: { 'led<1>': 'E12', 'sw<1>': 'L3' } });
  assert.deepEqual([std(r)['led<1>'], std(r)['sw<1>']], [null, 'LVCMOS33']);
  assert.deepEqual(diagnostics(B2, r.text, PORTS).map(d => [d.severity, d.message]), [['warning', 'pin E12 is not connected to any resource of the Digilent Basys2']]);
});

// Implement Design on a new file with such a pin written by hand in a bank of 3.3 V pins: refused, with the pin named, that it has no
// I/O standard and what it is taken as, and the line to write; with that line, built. (M2: the Basys2's bank 2, as SW0 and LD0; C4: the Atlys's bank 0, as SW0)
for (const [id, pin, sw] of [['basys2', 'M2', 'sw on P11'], ['atlys', 'C4', 'sw on A10']]) {
  test(`a pin of the user's own beside 3.3 V pins, on the ${id}: Implement Design says what to write, and builds with it`, { timeout: 600000 }, async () => {
    const b = boardOf(id), { part: device, package: pkg, speed } = b.device, part = `${device}${pkg}${speed}`, s6 = id === 'atlys';
    const ports = [{ name: 'sw', dir: 'in', width: 1, msb: 0, lsb: 0 }, { name: 'led', dir: 'out', width: 1, msb: 0, lsb: 0 }];
    const file = planPins({ device: b.device, board: b, top: 'top', ports, auto: true }).text;
    assert.deepEqual(count(parseUcf(file).assignments), { LVCMOS33: 2 });
    const graph = loadDeviceCache(findDeviceGraph(part)), db = s6 ? loadBitDbS6(part) : loadDb(part, { graph });
    const implement = async ucf => {
      const lines = [], files = {};
      const r = await runFlow({ top: 'top', part, device, pkg, family: s6 ? 'spartan6' : 'spartan3e', steps: ['synth', 'translate', 'map', 'par', 'bitgen'], seed: 1, effort: 1, startupClk: 'JtagClk', engine: 'nextpnr' }, {
        log: l => lines.push(String(l)), frontEnd: flowFrontEnd, sources: () => [{ path: 'top.v', lang: 'verilog', text: 'module top (input [0:0] sw, output [0:0] led, output extra); assign led = sw; assign extra = ~sw[0]; endmodule' }],
        ucf, ucfName: 'top.ucf', device: () => graph, bitDb: () => db, yosys: yosysNode, nextpnr: s6 ? { spartan6: nextpnrS6Node() } : { spartan3e: nextpnrNode() },
        write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {} });
      return { ok: r.ok, said: lines.filter(l => /WARNING|ERROR|place:/.test(l)).map(l => l.trim()) };
    };
    const byHand = `${file}\nNET "extra" LOC = "${pin}";\n`, line = 'NET "extra" IOSTANDARD = LVCMOS33;';
    const says = `place: extra: pad ${pin} is in bank ${s6 ? 0 : 2}, whose other I/Os (${sw}, LVCMOS33) need VCCO 3.3 V; it has no I/O standard, so it is taken as LVCMOS25 (2.5 V): write ${line} in the constraints`;
    assert.deepEqual(await implement(byHand), { ok: false, said: ['ERROR:Silinx - 1 I/O(s) in a bank of another VCCO (PhysDesignRules:755)', says] });
    assert.deepEqual(await implement(`${byHand}${line}\n`), { ok: true, said: [] });
  });
}

test('I/O Pin Planning\'s board: a bus dropped on the LEDs, in a new file, one with none and one with them', () => {
  const port = { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0, bus: true }, res = B2.resources.find(r => r.name === 'led');
  const of = (assignments, board = B2) => Object.values(boardDrop({ port, res, assignments, board }).changes).map(a => a.iostandard ?? null);
  assert.deepEqual(of({}), ['LVCMOS33', 'LVCMOS33']);
  assert.deepEqual(of({ clk: { loc: 'B8' } }), [null, null]);
  assert.deepEqual(of({ clk: { loc: 'B8', iostandard: 'LVCMOS33' } }), ['LVCMOS33', 'LVCMOS33']);
  assert.deepEqual(of({}, null), [null, null]);
});

test('a bench\'s device: its new file with them; a pin set in its file by the file\'s own', () => {
  const node = { id: 'fpga', kind: 'fpga', board: 'basys2', module: 'top', pins: { clk: 'B8', 'led<0>': 'M5', x: 'E12' } };
  assert.deepEqual(Object.fromEntries(Object.entries(parseUcf(nodeConstraints(node, PORTS).text).assignments).map(([n, a]) => [n, a.iostandard ?? null])), { clk: 'LVCMOS33', 'led<0>': 'LVCMOS33', x: null });
  const set = text => parseUcf(pinsText(node, text, { 'led<1>': 'm11' }, PORTS)).assignments['led<1>'];
  assert.deepEqual([set(OLD).iostandard, set(WITH).iostandard, set(null).iostandard], [undefined, 'LVCMOS33', 'LVCMOS33']);
});

test('the rule itself: half of the pins, a pin asked for now not counted; the other formats and a board with no device, nothing', () => {
  assert.deepEqual([{}, { a: { loc: 'A1' } }, { a: { loc: 'A1' }, b: { loc: 'B1', iostandard: 'LVTTL' } }, { a: { loc: 'A1', given: true } }, { a: { iostandard: 'LVTTL' } }].map(a => givesStandards(a)), [true, false, true, true, true]);
  assert.deepEqual(standardOnPin(B2, {}, 'led<0>', 'm5'), { iostandard: 'LVCMOS33' });
  assert.deepEqual(standardOnPin(B2, {}, '__proto__', 'M5'), { iostandard: 'LVCMOS33' });
  for (const b of [null, { resources: B2.resources }, boardOf('icestick'), boardOf('basys3')]) assert.deepEqual(standardOnPin(b, {}, 'led', b?.resources?.find(r => r.name === 'led')?.pins[0]), {});
});

test('the examples\' own UCFs: every pin at its board\'s standard', () => {
  const files = fs.globSync('examples/**/*.ucf', { cwd: new URL('..', import.meta.url) });
  assert.equal(files.length, 23);
  for (const f of files) {
    const text = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), b = boardOf(/ on Digilent (\w+) /.exec(text)[1].toLowerCase()), { assignments } = parseUcf(text);
    for (const [net, a] of Object.entries(assignments)) assert.deepEqual({ iostandard: a.iostandard }, standardOnPin(b, {}, net, a.loc), `${f} ${net}`);
  }
});

test('an example on a chip with no board: its standards kept, but those the chip\'s family has not (a Virtex-6 has no LVCMOS33)', async () => {
  const ex = example('gates-fpga'), text = fs.readFileSync(new URL('../examples/gates-fpga/constraints/gates.ucf', import.meta.url), 'utf8');
  const ports = elaborate(compile(ex.design), ex.project.top).top.ports.map(ucfPort);
  const of = async (part, pkg) => count((await chosenPins({ device: { part, package: pkg, speed: '-1' }, top: 'gates' }, ex.project.device, ports, text)).constraints.assignments);
  assert.deepEqual(await of('xc3s100e', 'cp132'), { LVCMOS33: 6 });
  assert.deepEqual(await of('xc6vlx75t', 'ff484'), { none: 6 });
  assert.deepEqual(await of('ep4ce22', 'f17'), { none: 6 });
});

// a UCF's buses with more than one I/O standard: [[bus, its standards]] (ISE's Place:838)
function mixedBuses(text) {
  const buses = {};
  for (const [, bus, std] of text.matchAll(/^NET "(\w+)<\d+>".*IOSTANDARD = (\w+)/gm)) (buses[bus] ??= new Set()).add(std);
  return Object.entries(buses).filter(([, stds]) => stds.size > 1).map(([bus, stds]) => [bus, [...stds]]);
}

test('the examples whose UCF gives one bus two I/O standards, on the boards the ISE tests build: the Atlys\'s with eight switches, ISE\'s Place:838', async () => {
  const { EXAMPLES, S3E_TARGETS, S6_TARGETS, ATLYS_SW_EXAMPLES, ATLYS_SW_ISE_WARNINGS, exampleUcf, targetName } = await import('./examples-lib.mjs');
  const mixed = [];
  for (const t of [...S3E_TARGETS, ...S6_TARGETS]) for (const name of EXAMPLES) mixed.push(...mixedBuses(exampleUcf(name, t).text).map(m => [name, targetName(t), ...m]));
  assert.deepEqual(mixed, ATLYS_SW_EXAMPLES.map(n => [n, 'atlys', 'sw', ['LVCMOS33', 'LVCMOS18']]));
  assert.deepEqual(ATLYS_SW_ISE_WARNINGS, ['WARNING:Place:838 - An IO Bus with more than one IO standard is found.']);
});

test('#11833 the HLS modules with a blackbox, which the ISE tests build on the same boards: one bus with two I/O standards on the Atlys alone, where ISE\'s Place:838 is expected', async () => {
  const { TARGETS, targetName, ATLYS_SW_ISE_WARNINGS } = await import('./examples-lib.mjs');
  const { DESIGNS, blackboxProject, iseWarningsFor } = await import('./hls-blackbox-lib.mjs');
  const into = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-pin-standards-'));
  try {
    for (const lang of DESIGNS) for (const t of TARGETS) {
      const { dir, project } = await blackboxProject(lang, t, into), mixed = mixedBuses(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
      assert.deepEqual(mixed, t.board === 'atlys' ? [['sw', ['LVCMOS33', 'LVCMOS18']]] : [], `${lang} ${targetName(t)}`);
      assert.deepEqual(iseWarningsFor(t), mixed.length ? ATLYS_SW_ISE_WARNINGS : [], `${lang} ${targetName(t)}`);
    }
  } finally { fs.rmSync(into, { recursive: true, force: true }); }
});

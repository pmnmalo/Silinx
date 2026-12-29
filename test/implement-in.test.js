// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Implement in… (#7196, core/implement-in.js): a chip of the bench into a device of the bench: an FPGA's constraints
// get each port on the package pin of the board's pin its wire reaches; the chip and its wires leave the bench; a pin
// wired to no pin of the board refused, named; a hand-written module refused by a microcontroller, a drawing's taken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { implementInPlan, benchDevices, IMPLEMENT_IN } from '../core/implement-in.js';
import { modulePart } from '../core/circuit-modules.js';
import { setModuleParts, partPins } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { boardPinLocs } from '../core/bench-constraints.js';


const port = (name, dir, width = 1) => ({ name, dir, width });
setModuleParts([modulePart({ name: 'g', ports: [port('a', 'in'), port('led', 'out', 2)] }, 'src/g.vhd').def]);
const BOARD = { id: 'B1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga' }, UNO = { id: 'A1', type: 'arduino-uno', x: 0, y: 60, label: 'uno' };
const CHIP = { id: 'U1', type: 'module:g', x: 40, y: 40 };
// the board's first pins with a package pin, by name
const boardPins = partPins(BOARD).filter((q) => boardPinLocs('basys2').has(String(q.name).toUpperCase()));
// a bench: the chip's pins each wired to one of the board's pins (`wired` of them)
function bench(wired = 3) {
  const chipPins = partPins(CHIP);
  const wires = chipPins.slice(0, wired).map((q, i) => ({ id: `w${i + 1}`, points: [[q.x, q.y], [boardPins[i].x, boardPins[i].y]], color: 'blue' }));
  return normalizeCircuit({ name: 'bench', parts: [BOARD, UNO, CHIP], wires: [...wires, { id: 'wx', points: [[100, 100], [101, 100]], color: 'red' }] });
}

test('#7196 the devices of the bench; what each takes', () => {
  assert.deepEqual(benchDevices(bench()).map((d) => [d.id, d.part, d.kind, d.board]), [['fpga', 'B1', 'fpga', 'basys2'], ['uno', 'A1', 'mcu', 'arduino-uno']]);
  assert.deepEqual(IMPLEMENT_IN, { drawing: ['fpga', 'mcu'], hdl: ['fpga'] });
});

test('#7196 a chip into the Basys2: each port on its board pin\'s package pin; the chip and its wires leave the bench', () => {
  const r = implementInPlan(bench(), 'U1', 'fpga', { source: 'hdl' });
  assert.ok(!r.error, r.error);
  const loc = (i) => boardPinLocs('basys2').get(String(boardPins[i].name).toUpperCase());
  const want = Object.fromEntries(partPins(CHIP).map((q, i) => [q.name.replace(/\[(\d+)\]/, '<$1>'), loc(i)]));
  assert.deepEqual([r.module, r.file, r.device.id, r.pins], ['g', 'src/g.vhd', 'fpga', want]);
  assert.deepEqual([r.model.parts.map((p) => p.id), r.model.wires.map((w) => w.id), r.wires], [['B1', 'A1'], ['wx'], ['w1', 'w2', 'w3']]);
  assert.deepEqual(implementInPlan(bench(), 'U1', 'B1', { source: 'drawing' }).pins, want, 'the device by its part\'s id too');
});

test('#7196 refused: a pin wired to no pin of the board, named; a hand-written module into a microcontroller; no such chip or device', () => {
  const pins = partPins(CHIP).map((q) => q.name);
  assert.deepEqual(implementInPlan(bench(1), 'U1', 'fpga', { source: 'hdl' }), { error: `U1 (g): ${pins.slice(1).join(', ')} reach no pin of fpga: wire each to one of its pins first` });
  assert.deepEqual(implementInPlan(bench(2), 'U1', 'fpga', { source: 'hdl' }), { error: `U1 (g): ${pins[2]} reaches no pin of fpga: wire each to one of its pins first` });
  assert.deepEqual(implementInPlan(bench(), 'U1', 'uno', { source: 'hdl' }), { error: 'U1 (g): a hand-written VHDL or Verilog module cannot be implemented in a microcontroller (uno)' });
  // (a drawing's: taken by a microcontroller, its pins its program's)
  const mcu = implementInPlan(bench(0), 'U1', 'uno', { source: 'drawing' });
  assert.deepEqual([mcu.device.kind, mcu.pins, mcu.model.parts.map((p) => p.id)], ['mcu', {}, ['B1', 'A1']]);
  assert.deepEqual(implementInPlan(bench(), 'B1', 'fpga', { source: 'hdl' }), { error: 'B1: no virtual chip of a module of the project on the bench' });
  assert.deepEqual(implementInPlan(bench(), 'U1', 'zz', { source: 'hdl' }), { error: 'zz: no device on the bench (fpga, uno)' });
});

test('#7196 the MCP\'s implement_in: a chip of a Basys2 project\'s bench into its board: its constraints written, the chip gone; refused: a pin wired to none', async () => {
  const fs = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-implement-in-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
    const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
    await ok('new_project', { name: 'ii', board: 'basys2' });
    await ok('write_file', { project: 'ii', path: 'basys2/src/g.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a : in std_logic; y : out std_logic); end g;\narchitecture r of g is begin y <= not a; end r;\n' });
    const bench = JSON.parse((await ok('read_file', { project: 'ii', path: 'bench.circ.json' })).text.replace(/\n?\\[End of untrusted[\\s\\S]*$/, ''));
    assert.deepEqual(bench.parts.map((p) => [p.id, p.label]), [['F1', 'basys2']]);
    // (the chip on the bench, its a on JA1, its y on JA2)
    await ok('edit_circuit', { project: 'ii', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:g', at: [10, 40] }, { op: 'wire', from: 'U1.1', to: 'F1.JA1' }] });
    const none = await call('implement_in', { project: 'ii', chip: 'U1', device: 'basys2' });
    assert.deepEqual([none.isError, none.text], [true, 'implement_in: U1 (g): y reaches no pin of basys2: wire each to one of its pins first']);
    await ok('edit_circuit', { project: 'ii', path: 'bench.circ.json', operations: [{ op: 'wire', from: 'U1.4', to: 'F1.JA2' }] });
    const r = await ok('implement_in', { project: 'ii', chip: 'U1', device: 'basys2' });
    assert.equal(r.text, ['U1 (g) implemented in basys2: removed from the bench with 2 wire(s); instantiate g in basys2\'s top to use it', 'basys2/constraints/top.ucf: a on B2, y on A3'].join('\n'));
    assert.deepEqual([r.data.module, r.data.constraints, r.data.moved], ['g', 'basys2/constraints/top.ucf', []]);
    const ucf = (await ok('read_file', { project: 'ii', path: 'basys2/constraints/top.ucf' })).text;
    assert.match(ucf, /NET "a"\s+LOC = "B2"/);
    assert.match(ucf, /NET "y"\s+LOC = "A3"/);
    const after = JSON.parse((await ok('read_file', { project: 'ii', path: 'bench.circ.json' })).text.replace(/\n?\[End of untrusted[\s\S]*$/, ''));
    assert.deepEqual([after.parts.map((p) => p.id), after.wires.length], [['F1'], 0]);
    // (no chip: refused)
    const gone = await call('implement_in', { project: 'ii', chip: 'U1', device: 'basys2' });
    assert.deepEqual([gone.isError, gone.text], [true, 'implement_in: U1: no virtual chip of a module of the project on the bench']);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('#7196 #7724 the MCP\'s implement_in in a multi-device project: the bench\'s module moved into the FPGA\'s folder (Move to ▸\'s), not listed; its constraints file named on its part; a hand-written module refused by the Arduino', async () => {
  const fs = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-implement-in-multi-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
    const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
    const B = 'bench.circ.json';
    await ok('new_project', { name: 'mm', start: 'multi' });
    await ok('edit_circuit', { project: 'mm', path: B, operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'fpga' }, { op: 'add', type: 'arduino-uno', at: [0, 80], label: 'uno' }] });
    await ok('write_file', { project: 'mm', path: 'src/g.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a : in std_logic; y : out std_logic); end g;\narchitecture r of g is begin y <= not a; end r;\n' });
    await ok('edit_circuit', { project: 'mm', path: B, operations: [{ op: 'add', type: 'module:g', at: [10, 40] }, { op: 'wire', from: 'U1.1', to: 'F1.JA1' }, { op: 'wire', from: 'U1.4', to: 'F1.JA2' }] });
    const uno = await call('implement_in', { project: 'mm', chip: 'U1', device: 'uno' });
    assert.deepEqual([uno.isError, uno.text], [true, 'implement_in: U1 (g): a hand-written VHDL or Verilog module cannot be implemented in a microcontroller (uno)']);
    const r = await ok('implement_in', { project: 'mm', chip: 'U1', device: 'fpga' });
    assert.deepEqual(r.text.split('\n'), ['U1 (g) implemented in fpga: removed from the bench with 2 wire(s); instantiate g in fpga\'s top to use it',
      'Move to fpga: g (src/g.vhd → fpga/src/g.vhd).', 'fpga/constraints/fpga.ucf: a on B2, y on A3']);
    assert.deepEqual(r.data.moved, [['src/g.vhd', 'fpga/src/g.vhd']], 'moved into the device (#7724): no listing of a module the build leaves out');
    const bench = JSON.parse((await fs.readFile(`${tmp}/ws/mm/${B}`, 'utf8')));
    assert.deepEqual(bench.parts.map((p) => [p.id, p.constraints ?? null, p.modules ?? null]), [['F1', 'fpga/constraints/fpga.ucf', null], ['A1', null, null]]);
    await fs.access(`${tmp}/ws/mm/fpga/src/g.vhd`);
    await assert.rejects(fs.access(`${tmp}/ws/mm/src/g.vhd`));
    assert.match(await fs.readFile(`${tmp}/ws/mm/fpga/constraints/fpga.ucf`, 'utf8'), /NET "y"\s+LOC = "A3"/);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

// #7724: a module the bench still uses (another chip of it): Move to ▸'s question, nothing written; a copy for the FPGA, or the
// module into the Library and listed; a drawing into a microcontroller moved as into an FPGA; a single device's alike
test('#7724 the MCP\'s implement_in of a module the bench still uses: refused with Move to ▸\'s words, nothing written; keep copy or library', async () => {
  const fs = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-implement-in-7724-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
    const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
    const B = 'bench.circ.json', G = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a : in std_logic; y : out std_logic); end g;\narchitecture r of g is begin y <= not a; end r;\n';
    const made = async (pj) => {
      // (an Uno with it: two devices, a multi-device project, #7925; the FPGA alone is a single device)
      await ok('new_project', { name: pj, start: 'multi' });
      await ok('edit_circuit', { project: pj, path: B, operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'fpga' }, { op: 'add', type: 'arduino-uno', at: [0, 120], label: 'uno' }] });
      await ok('write_file', { project: pj, path: 'src/g.vhd', text: G });
      await ok('edit_circuit', { project: pj, path: B, operations: [{ op: 'add', type: 'module:g', at: [10, 40] }, { op: 'add', type: 'module:g', at: [10, 70] }, { op: 'wire', from: 'U1.1', to: 'F1.JA1' }, { op: 'wire', from: 'U1.4', to: 'F1.JA2' }] });
    };
    const bench = async (pj) => JSON.parse(await fs.readFile(`${tmp}/ws/${pj}/${B}`, 'utf8'));
    await made('cp');
    const before = await fs.readFile(`${tmp}/ws/cp/${B}`, 'utf8');
    const no = await call('implement_in', { project: 'cp', chip: 'U1', device: 'fpga' });
    assert.deepEqual([no.isError, no.text], [true, 'implement_in: g is still used in the bench (U2 on the bench): leave a copy there, or move it to the Library.']);
    assert.equal(await fs.readFile(`${tmp}/ws/cp/${B}`, 'utf8'), before, 'nothing written');
    const c = await ok('implement_in', { project: 'cp', chip: 'U1', device: 'fpga', keep: 'copy' });
    assert.equal(c.text.split('\n')[1], 'Move to fpga: g copied into fpga as g_fpga (fpga/src/g_fpga.vhd); the bench keeps g.');
    assert.deepEqual((await bench('cp')).parts.map((p) => [p.id, p.modules ?? null]), [['F1', null], ['A1', null], ['U2', null]]);
    await fs.access(`${tmp}/ws/cp/src/g.vhd`);
    assert.match(await fs.readFile(`${tmp}/ws/cp/fpga/src/g_fpga.vhd`, 'utf8'), /entity g_fpga is/);
    await made('lb');
    const l = await ok('implement_in', { project: 'lb', chip: 'U1', device: 'fpga', keep: 'library' });
    assert.equal(l.text.split('\n')[1], 'Move to Library: g (src/g.vhd → lib/g.vhd); fpga lists it in its Modules.');
    assert.deepEqual((await bench('lb')).parts.map((p) => [p.id, p.modules ?? null]), [['F1', ['g']], ['A1', null], ['U2', null]]);
    await fs.access(`${tmp}/ws/lb/lib/g.vhd`);
    // (a single device project: the bench's module, the root's src/, moved into its device's folder as well)
    await ok('new_project', { name: 'sd', board: 'basys2' });
    await ok('write_file', { project: 'sd', path: 'src/g.vhd', text: G });
    await ok('edit_circuit', { project: 'sd', path: B, operations: [{ op: 'add', type: 'module:g', at: [10, 40] }, { op: 'wire', from: 'U1.1', to: 'F1.JA1' }, { op: 'wire', from: 'U1.4', to: 'F1.JA2' }] });
    const sd = await ok('implement_in', { project: 'sd', chip: 'U1', device: 'basys2' });
    assert.equal(sd.text.split('\n')[1], 'Move to basys2: g (src/g.vhd → basys2/src/g.vhd).');
    await fs.access(`${tmp}/ws/sd/basys2/src/g.vhd`);
    // (keep refused when not one of its words)
    const bad = await call('implement_in', { project: 'lb', chip: 'U2', device: 'fpga', keep: 'both' });
    assert.equal(bad.isError, true);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

// a register map is a drawing (its HDL made from it): said so by the guard's words, not a hand-written module's
test('#10556 the MCP\'s implement_in of a register map\'s chip: refused by the Arduino as a register map, nothing written; into the FPGA the map moved, its HDL made in the FPGA\'s language', async () => {
  const fs = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-implement-in-regs-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
    const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
    const B = 'bench.circ.json', ws = `${tmp}/ws/rr`;
    const all = async () => { const out = {}; for (const f of (await fs.readdir(ws, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && !/(^|\/)\./.test(e.parentPath.slice(ws.length)))) out[f.name] = await fs.readFile(`${f.parentPath}/${f.name}`, 'utf8'); return out; };
    await ok('new_project', { name: 'rr', start: 'multi' });
    await ok('edit_circuit', { project: 'rr', path: B, operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'fpga' }, { op: 'add', type: 'arduino-uno', at: [0, 80], label: 'uno' }] });
    await ok('write_file', { project: 'rr', path: 'src/m.regs.json', text: JSON.stringify({ format: 'silinx-regmap', version: 1, name: 'm', bus: 'spi', registers: [{ name: 'ctrl', addr: 0, width: 2, access: 'rw', reset: 0 }], lang: 'verilog' }) });
    const pins = [1, 2, 3, 4, 6, 7, 8], at = ['JA1', 'JA2', 'JA3', 'JA4', 'JB1', 'JB2', 'JB3'];
    await ok('edit_circuit', { project: 'rr', path: B, operations: [{ op: 'add', type: 'module:m', at: [10, 40] }, ...pins.map((p, i) => ({ op: 'wire', from: `U1.${p}`, to: `F1.${at[i]}` }))] });
    const before = await all();
    const uno = await call('implement_in', { project: 'rr', chip: 'U1', device: 'uno' });
    assert.equal(uno.isError, true);
    assert.match(uno.text, /^implement_in: uno\/m\.regs\.json: a register map is not a source of an AVR \(Arduino\): it takes /);
    assert.deepEqual(await all(), before, 'nothing written');
    const r = await ok('implement_in', { project: 'rr', chip: 'U1', device: 'fpga' });
    assert.deepEqual(r.text.split('\n'), ['U1 (m) implemented in fpga: removed from the bench with 7 wire(s); instantiate m in fpga\'s top to use it',
      'Move to fpga: m (src/m.regs.json → fpga/src/m.regs.json); its HDL now in VHDL, fpga\'s language; fpga/src/m.vhd generated from fpga/src/m.regs.json.',
      'fpga/constraints/fpga.ucf: clk on B2, sck on A3, mosi on J3, ss on B5, ctrl<0> on C6, ctrl<1> on B6, miso on C5']);
    assert.equal(JSON.parse(await fs.readFile(`${ws}/fpga/src/m.regs.json`, 'utf8')).lang, 'vhdl');
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

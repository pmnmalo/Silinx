// The MCP server's check_drawing on a System (server/mcp-bench.js, #4697, #2674; check_system's before, removed #7925): the project's bench checked as Check Bench does, with
// the project's modules (the uart example's top elaborated: its ports' directions) and files (the firmware); the exact
// errors and warnings with their node or link; a file that is not a drawing, a System document of before not migrated (only its
// migration reads one, #7925).
// The System described before its check. A System edited on its bench by edit_circuit (#4700, #6590; edit_system removed, #7925),
// written and checked; an edit refused writes nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { systemFileText, BENCH_PATH } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const system = (over = {}) => ({ format: 'silinx-system', version: 2, name: 'uart_avr', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { rx: 'J3', tx: 'A3' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] },
  ...(over.nodes || []),
], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }, ...(over.links || [])] });
const write = (path, m) => ok('write_file', { project: 'u', path, text: typeof m === 'string' ? m : JSON.stringify(m, null, 2) });
const P = await import('../server/projects.js');
// the System `m` written as the project's bench (#7925: a System document of before is read by its migration alone), its boards
// placed on the circuit `circ` (its parts and wires; an empty bench else), its circuit node the bench's
const EMPTY = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [], wires: [] };
const writeBench = (m, circ = EMPTY) => fs.writeFileSync(path.join(P.projectDir('u'), BENCH_PATH),
  systemFileText(BENCH_PATH, { ...m, nodes: m.nodes.map(n => (n.kind === 'circuit' ? { ...n, circuit: BENCH_PATH } : n)) }, JSON.stringify(circ), { defOf: partDef }));

// (what check_drawing says each device's engine leaves out, its data's `notSimulated`, #5499)
const FPGA_OMITS = { ids: ['fpga'], omits: ['the gates\' and wires\' delays; clocks other than the main one'] };
const UNO_OMITS = { ids: ['uno'], omits: ['SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal'] };
test('check_drawing on a System: a valid System, no warnings; an Arduino at 5 V, its warning; the module\'s ports and the firmware checked', async () => {
  await ok('new_project_from_example', { name: 'u', example: 'uart-fpga' });
  await ok('rename_file', { project: 'u', from: 'basys2', to: 'fpga' });   // (its FPGA's name on this bench: its folder's, #11655)
  writeBench(system());
  const v = await ok('check_drawing', { project: 'u', file: BENCH_PATH });
  const { untrusted: u0, system: sys0, ...data0 } = v.data;
  assert.match(u0.content, /the bench's names/, 'the names quoted: untrusted');
  // (the bench's System: its name the project's, the bench its node)
  assert.deepEqual(sys0.nodes.map(n => n.id), ['fpga', 'term', 'bench']);
  assert.deepEqual([v.isError, v.text], [false, ['Bench u: 2 devices, 1 cable', 'device fpga: FPGA, module uart on basys2-250, in VHDL', '  uart: UART 9600 baud 8N1, TX tx (A3), RX rx (J3)',
    'device term: Serial terminal', '  serial: UART 9600 baud 8N1', 'bench: the bench, circuit bench.circ.json', 'link console: UART term.serial ↔ fpga.uart',
    'console TX: term serial.tx → fpga rx (pin J3)', 'console TX: fpga tx (pin A3) → term serial.rx',   // (its wiring, #5216)
    'Signals at fpga (Digilent Basys2): rx at JA3 (J3), tx at JA2 (A3)',
    'fpga: not simulated: the gates\' and wires\' delays; clocks other than the main one.',   // (its engine's notes, #5499)
    'Process "Check Bench" of bench.circ.json completed successfully.'].join('\n')]);
  const { wires: w0, ports: p0, plan: plan0, ...rest0 } = data0;
  assert.deepEqual(rest0, { project: 'u', file: BENCH_PATH, ok: true, errors: [], warnings: [], signals: { F1: { J3: 'rx', A3: 'tx' } },
    notSimulated: [FPGA_OMITS] });
  // (its build plan, Build Plan's, #5489: its FPGA node not built yet)
  assert.deepEqual(plan0.lines, ['Build plan (the FPGA devices first, then the microcontrollers):',
    '  fpga: not built (no build/nodes/fpga/build/uart.bit yet); built by the Silinx toolchain to build/nodes/fpga/build/uart.bit, programmed over JTAG']);
  // (its wires, the Wiring view's, #5216: each end's pin, package pin, levels and what the board says the pin is)
  assert.deepEqual(w0[0], { link: 'console', kind: 'uart', signal: 'TX', warnings: [],
    from: { node: 'term', pin: 'serial.tx', loc: null, dir: 'out', kind: 'transaction', volts: null, std: null, place: null },
    to: { node: 'fpga', pin: 'rx', loc: 'J3', dir: 'in', kind: 'pin', volts: 3.3, std: 'LVCMOS33', place: 'UART RX on a PmodUSBUART in JA (its TXD, JA3)' } });
  // (each node's typed ports, #5485: a direction, a kind, a level; the terminal's UART a transaction bus's, its level not known)
  assert.deepEqual(p0, {
    fpga: [{ name: 'tx', dir: 'out', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }, { name: 'rx', dir: 'in', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }],
    term: [{ name: 'serial.tx', dir: 'out', kind: 'transaction', volts: null, width: 1, protocol: 'uart', role: null }, { name: 'serial.rx', dir: 'in', kind: 'transaction', volts: null, width: 1, protocol: 'uart', role: null }], bench: [] });
  // the Arduino on the FPGA's UART: its 5 V TX on the FPGA's input; the terminal then joins nothing
  await write('fw/echo.hex', ':00000001FF\n');
  const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }] };
  const m = system({ nodes: [uno] }); m.links[0].a = 'uno.Serial';
  writeBench(m);
  const r = await ok('check_drawing', { project: 'u', file: BENCH_PATH });
  const { untrusted, system: _s, wires, ports, plan: _p, signals, ...data } = r.data;
  assert.deepEqual(signals, { F1: { J3: 'rx', A3: 'tx' } });
  assert.deepEqual(ports.uno.map(p => [p.name, p.dir, p.volts]), [['D1', 'out', 5], ['D0', 'in', 5]], 'the Arduino\'s pins at 5 V');
  assert.deepEqual(wires.map(w => [w.from.node, w.to.node, w.warnings.length]), [['uno', 'fpga', 1], ['fpga', 'uno', 1]]);
  assert.match(untrusted.content, /the bench's names/, 'the names quoted: untrusted');
  assert.deepEqual(data, { project: 'u', file: BENCH_PATH, ok: true, errors: [], warnings: [
    { message: 'console: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider', item: 'console' },
    { message: "console: fpga's tx (pin A3), a 3.3 V output, drives uno's D0, a 5 V input of the Arduino Uno: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter", item: 'console' },
    { message: 'term joins nothing: no link reaches it', item: 'term' }], notSimulated: [FPGA_OMITS, UNO_OMITS] });
  const desc = t => t.split('\n').filter(l => !/^(WARNING|ERROR|Process)/.test(l));
  assert.ok(r.text.includes('console TX: uno D1 → fpga rx (pin J3), 5 V → 3.3 V\n'), r.text);
  assert.equal(r.text, [...desc(r.text), ...data.warnings.map(w => `WARNING: ${w.message}`), 'Process "Check Bench" of bench.circ.json completed successfully with 3 warning(s).'].join('\n'));
  // the module's ports, elaborated: TX and RX crossed; a module not in the project; a firmware not in it
  const bad = system({ nodes: [{ ...uno, firmware: 'fw/none.hex' }, { id: 'f2', kind: 'fpga', module: 'nothing', board: 'nexys2', pins: {}, interfaces: [] }] });
  Object.assign(bad.nodes[0].interfaces[0], { tx: 'rx', rx: 'tx' });
  writeBench(bad);
  const e = await ok('check_drawing', { project: 'u', file: BENCH_PATH });
  assert.deepEqual(e.data.errors, [
    { message: 'fpga.uart: its TX rx is an input of uart: TX and RX crossed?', item: 'fpga' },
    { message: 'fpga.uart: its RX tx is an output of uart: TX and RX crossed?', item: 'fpga' },
    { message: 'uno: no firmware fw/none.hex in the project', item: 'uno' },
    { message: 'f2: no module \'nothing\' in the project', item: 'f2' }]);
  // (two boards on the bench no cable nor wire reaches, #9258; a node with no constraints file yet: no pin, #5581)
  assert.deepEqual(e.data.warnings, [...['uno', 'f2'].map(item => ({ message: `${item} joins nothing: no link reaches it`, item })), { message: 'f2: no constraints file f2/constraints/nothing.ucf yet: its module\'s ports are on no pin of its board (its I/O Pin Planning)', item: 'f2' }]);
  assert.equal(e.data.ok, false);
  assert.equal(e.text, [...desc(e.text), ...e.data.errors.map(w => `ERROR: ${w.message}`), ...e.data.warnings.map(w => `WARNING: ${w.message}`),
    'Process "Check Bench" of bench.circ.json failed (4 error(s), 3 warning(s)).'].join('\n'));
});

test('check_drawing of a System: not a drawing, a System document of before not migrated, not in the project; boards a bench\'s alone (#6590, #7925)', async () => {
  const err = async (args, message) => { const r = await call('check_drawing', args); assert.equal(r.isError, true); assert.equal(r.text, `check_drawing: ${message}`); };
  await err({ project: 'u', file: 'src/uart.vhd' }, '\'src/uart.vhd\' is not an ASM chart, a state diagram, a Petri net, a circuit, a register map, a schematic or a part (.asm.json, .fsm.json, .pn.json, .circ.json, .regs.json, .sch.json, .silinx-part.json)');
  // (a System document of before: never the project's bench, there or not, valid or not; only the migration of a project of
  // before reads one, its errors its, test/bench-migrate.test.js, #7925)
  await err({ project: 'u', file: 'none.sys.json' }, '\'none.sys.json\' is not the project\'s bench (bench.circ.json)');
  await write('x.sys.json', system());
  await err({ project: 'u', file: 'x.sys.json' }, '\'x.sys.json\' is not the project\'s bench (bench.circ.json)');
  await write('x.sys.json', '{"format":"silinx-system","version":9}');
  await err({ project: 'u', file: 'x.sys.json' }, '\'x.sys.json\' is not the project\'s bench (bench.circ.json)');
  await ok('delete_file', { project: 'u', path: 'x.sys.json' });
  await err({ project: 'nope', file: BENCH_PATH }, 'no project \'nope\' in the workspace');   // (the project read first: migrated onto its bench, #6477)
  await err({ project: 'u', file: 'src/none.circ.json', boards: true }, 'boards: the bench only (its devices\' connected boards)');
});

test('#7925 check_system and edit_system removed, no alias: unknown tools, listed nowhere; check_drawing says Check Bench on the bench', async () => {
  await ok('new_project_from_example', { name: 'cs', example: 'uart-avr' });
  for (const name of ['check_system', 'edit_system']) {
    const r = await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: { project: 'cs', file: 'bench.circ.json' } } });
    assert.deepEqual([r.result, r.error?.message], [undefined, `unknown tool '${name}'`]);
  }
  const listed = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools.map(t => t.name);
  assert.deepEqual(['check_system', 'edit_system', 'check_drawing'].map(n => listed.includes(n)), [false, false, true]);
  const d = await ok('check_drawing', { project: 'cs', file: 'bench.circ.json' });
  // (no warning: the example's cable through a level shifter, #5498)
  assert.deepEqual(d.text.split('\n').filter((l) => /^(WARNING|Process)/.test(l)), ['Process "Check Bench" of bench.circ.json completed successfully.']);
});

test('#4700 #6590 a System edited on its bench by edit_circuit: operations in order, written, checked by check_drawing (its warning); one refused writes nothing', async () => {
  await ok('new_project_from_example', { name: 'eb', example: 'uart-avr' });
  const B = 'bench.circ.json', at = path.join(tmp, 'ws', 'eb', B);
  const r = await ok('edit_circuit', { project: 'eb', path: B, operations: [
    { op: 'delete', id: 'serial' }, { op: 'interface', id: 'F1', remove: 'uart' }, { op: 'interface', id: 'F1', add: { kind: 'uart', name: 'uart', tx: 'JA2', rx: 'JA3' } },
    { op: 'add', type: 'arduino-uno', at: [0, 40], label: 'mcu' }, { op: 'cable', a: 'mcu.Serial', b: 'fpga.uart' },
  ] });
  assert.deepEqual(r.text.split('\n'), ['serial deleted', 'F1 (device fpga): fpga.uart removed', 'F1 (device fpga): fpga.uart added', 'A1 (arduino-uno) added', 'mcu: on the bench, its Arduino Uno (A1, labelled mcu)',
    'c1: a cable from mcu.Serial to fpga.uart', 'WARNING: uno (Arduino Uno) joins nothing', 'Process "Check Circuit" of bench.circ.json completed successfully with 1 warning(s).']);
  const warn = "c1: mcu's D1, a 5 V output, drives fpga's rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider";
  const low = "c1: fpga's tx (pin A3), a 3.3 V output, drives mcu's D0, a 5 V input of the Arduino Uno: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter";
  const c = await ok('check_drawing', { project: 'eb', file: B });
  assert.deepEqual(c.text.split('\n').filter(l => /^(device|bench|link|WARNING|Process)/.test(l)), ['device uno: Arduino Uno, firmware uno/build/hello.hex, in assembly', 'device fpga: FPGA, module uart on basys2-250, in VHDL',
    'device mcu: Arduino Uno, firmware (none), in C', 'bench: the bench, circuit bench.circ.json', 'link c1: UART mcu.Serial ↔ fpga.uart', `WARNING: ${warn}`, `WARNING: ${low}`, 'WARNING: uno joins nothing: no link reaches it', 'Process "Check Bench" of bench.circ.json completed successfully with 3 warning(s).']);
  assert.deepEqual(c.data.warnings, [{ message: warn, item: 'c1' }, { message: low, item: 'c1' }, { message: 'uno joins nothing: no link reaches it', item: 'uno' }]);
  // one refused: nothing written, and why
  const before = fs.readFileSync(at, 'utf8');
  const bad = await call('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'delete', id: 'c1' }, { op: 'cable', a: 'mcu.Serial', b: 'nope.x' }] });
  assert.deepEqual([bad.isError, bad.text], [true, "edit_circuit: operation 1 (cable): no device 'nope' on the bench (nothing written)"]);
  const none = await call('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'spin' }] });
  assert.deepEqual([none.isError, none.text], [true, 'edit_circuit: operations[0].op: one of add, move, rotate, mirror, copy, delete, wire, cable, reconnect, reshape, set, interface, wires, template']);
  assert.equal(fs.readFileSync(at, 'utf8'), before, 'nothing written');
});

test('#5488 #6590 a node\'s base language set by edit_circuit, said by check_drawing; one not its kind\'s refused; the bench\'s SPI clock set, described, out of range refused', async () => {
  const B = 'bench.circ.json';
  await ok('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'set', id: 'F1', lang: 'verilog' }, { op: 'set', id: 'A1', lang: 'cpp' }, { op: 'add', type: 'terminal', at: [80, 0] }] });
  const c = await ok('check_drawing', { project: 'eb', file: B });
  assert.deepEqual(c.data.system.nodes.map(n => [n.id, n.lang ?? null]), [['uno', 'c'], ['fpga', 'verilog'], ['mcu', 'cpp'], ['term', null], ['bench', null]]);
  assert.ok(c.text.split('\n').includes('device mcu: Arduino Uno, firmware (none), in C++'), c.text);
  const bad = await call('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'set', id: 'F1', lang: 'c' }] });
  assert.deepEqual([bad.isError, bad.text], [true, "edit_circuit: operation 0 (set): fpga: 'c' is not an FPGA's base language: vhdl, verilog (nothing written)"]);
  const term = await call('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'set', id: 'T1', lang: 'c' }] });
  assert.deepEqual([term.isError, term.text], [true, "edit_circuit: operation 0 (set): T1 (term) has no device setting 'lang' (none) (nothing written)"]);
  // its SPI clock (#5384, #6658): set, described; out of range, refused; emptied (its SPI parts' default)
  assert.equal((await ok('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'set', spiHz: 1e6 }] })).text.split('\n')[0], 'its SPI clock 1000000 Hz');
  assert.ok((await ok('check_drawing', { project: 'eb', file: B })).text.split('\n').includes('bench: the bench, circuit bench.circ.json, its SPI clock 1000000 Hz'));
  const fast = await call('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'set', spiHz: 2e8 }] });
  assert.deepEqual([fast.isError, fast.text], [true, "edit_circuit: operation 0 (set): bench: its SPI clock is a frequency from 1 Hz to 100 MHz, not '200000000' (nothing written)"]);
  assert.equal((await ok('edit_circuit', { project: 'eb', path: B, operations: [{ op: 'set', spiHz: null }] })).text.split('\n')[0], 'its SPI clock the default, 3.125 MHz');
  assert.ok((await ok('check_drawing', { project: 'eb', file: B })).text.split('\n').includes('bench: the bench, circuit bench.circ.json'));
});

test('#4701 simulate of a System (Simulate Bench): an AVR and the uart example\'s FPGA by UART, each wire\'s bytes, the waves\' VCD; what cannot be simulated', async () => {
  const { intelHex, echoProgram } = await import('./avr-asm.mjs');
  await write('fw/echo.hex', intelHex(echoProgram()));
  const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }] };
  const m = system({ nodes: [uno] }); m.links[0].a = 'uno.Serial';
  m.nodes = m.nodes.filter(n => n.id !== 'term');
  writeBench(m);
  const r = await ok('simulate', { project: 'u', top: BENCH_PATH, time_ns: 8e6 });
  const { untrusted, ...data } = r.data;
  assert.match(untrusted.content, /the bytes its devices sent/);
  const text = w => String.fromCharCode(...data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.deepEqual(data.traffic.map(t => [t.wire, t.from, t.to]), [['console_uno', 'uno.D1', 'fpga.rx'], ['console_fpga', 'fpga.tx', 'uno.D0']]);
  assert.equal(text('console_uno').slice(0, 6), 'HiIjJk');
  assert.equal(text('console_fpga').slice(0, 5), 'HiIjJ');
  // (its waves named by its System, the project's bench's: the project's name)
  assert.deepEqual([data.time, data.warnings, data.errors, data.vcd, data.terminals], ['8 ms', [], [], 'build/u.vcd', {}]);
  const lines = r.text.split('\n');
  assert.equal(lines[0], 'Simulate Bench: 8 ms simulated.');
  assert.match(lines[1], /^console_uno \(uno\.D1 → fpga\.rx, 9600 8N1\): \d+ byte\(s\), the first at [\d.]+ µs: "HiIjJk/);
  assert.equal(lines.at(-1), 'The waves: build/u.vcd.');
  const vcd = (await ok('read_file', { project: 'u', path: 'build/u.vcd' })).text;
  assert.match(vcd, /\$scope module u \$end/);
  assert.match(vcd, /\$var wire 1 \S+ console_uno \$end/);
  // a terminal typing to the FPGA, read back
  const t = system({ nodes: [] });
  writeBench(t);
  const e = await ok('simulate', { project: 'u', top: BENCH_PATH, time_ns: 6e6, type: { term: 'OK' } });
  assert.deepEqual(e.data.terminals, { term: 'OK' });
  // the firmware an .elf (avr-gcc's): its bytes read by server/projects.js readFileBytes, the page's read (#5198); the same bytes
  const { avrElf } = await import('./avr-asm.mjs');
  fs.writeFileSync(`${P.projectDir('u')}/fw/echo.elf`, avrElf(echoProgram()));
  writeBench({ ...m, nodes: m.nodes.map(n => (n.id === 'uno' ? { ...n, firmware: 'fw/echo.elf' } : n)) });
  const elf = await ok('simulate', { project: 'u', top: BENCH_PATH, time_ns: 8e6 });
  assert.deepEqual([elf.data.traffic.map(t => t.bytes.map(b => b.byte)), elf.data.warnings], [data.traffic.map(t => t.bytes.map(b => b.byte)), []]);
  // what cannot be simulated: said, nothing run
  const bad = async (args, message) => { const x = await call('simulate', args); assert.deepEqual([x.isError, x.text], [true, `simulate: ${message}`]); };
  writeBench({ ...m, nodes: m.nodes.map(n => (n.id === 'uno' ? { ...n, firmware: null } : n)) });
  await bad({ project: 'u', top: BENCH_PATH }, 'bench.circ.json: uno: no firmware: a .hex or an .elf of the project');
  writeBench(t);   // (the project's one bench: its terminal's System again)
  await bad({ project: 'u', top: BENCH_PATH, type: { nope: 'x' } }, 'type: no terminal \'nope\' on the bench');
  // (a project of one FPGA: no System to type to; the multi-device project's, its bench's with no top given)
  await ok('new_project_from_example', { name: 'ug', example: 'gates-fpga' });
  await bad({ project: 'ug', type: { term: 'x' } }, 'type: the bench\'s terminals (top: the bench)');
  assert.deepEqual((await ok('simulate', { project: 'u', time_ns: 6e6, type: { term: 'OK' } })).data.terminals, { term: 'OK' });
  // (a System document of before, as the top: not the project's bench, only its migration reads one, #7925)
  await bad({ project: 'u', top: 'sim.sys.json', time_ns: 8e6 }, '\'sim.sys.json\' is not the project\'s bench (bench.circ.json)');
  // (the run's time and its nodes: core's refusals, Simulation Properties' and its dialog's, #6257)
  await bad({ project: 'u', top: BENCH_PATH, time_ns: 2e10 }, 'time_ns: its run\'s time: more than 0 and at most 10000 ms (10 s)');
  await bad({ project: 'u', top: BENCH_PATH, time_ns: -1 }, 'time_ns: its run\'s time: more than 0 and at most 10000 ms (10 s)');
  await bad({ project: 'u', top: `${BENCH_PATH}#` }, 'top: no device of u is chosen to run');
});

test('#5561 a UART line rests high while its transmitter is not enabled yet: the FPGA echoes an AVR that enables its USART late, byte for byte', async () => {
  const { intelHex, echoProgram } = await import('./avr-asm.mjs');
  // (its USART enabled after about 0.5 ms: D1 an input with no pull-up until then, the link's source floating)
  await write('fw/late.hex', intelHex(echoProgram({ wait: 10 })));
  const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/late.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }] };
  const m = system({ nodes: [uno] }); m.links[0].a = 'uno.Serial';
  m.nodes = m.nodes.filter(n => n.id !== 'term');
  writeBench(m);
  const r = await ok('simulate', { project: 'u', top: BENCH_PATH, time_ns: 8e6 });
  const text = w => String.fromCharCode(...r.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.equal(text('console_uno').slice(0, 6), 'HiIjJk');
  assert.equal(text('console_fpga').slice(0, 5), 'HiIjJ', 'each byte echoed: no false start bit while D1 floated');
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  assert.ok(r.data.traffic[0].bytes[0].t > 4e8, `its first byte after the wait (${r.data.traffic[0].bytes[0].t} ps)`);
});

test('#5212 simulate of a System with controls (Emulate Bench): BTN0 pressed on the FPGA\'s board, its message in the terminal, what the boards show; the wrong controls refused', async () => {
  // the FPGA node's pins its UCF's: BTN0, LD7..LD0, the display
  const ucf = fs.readFileSync(new URL('../examples/uart-fpga/constraints/uart.ucf', import.meta.url), 'utf8');
  const pins = Object.fromEntries([...ucf.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
  const m = system();
  m.nodes = m.nodes.map((n) => (n.id === 'fpga' ? { ...n, pins } : n));
  writeBench(m);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 60e6, type: { term: 'A' }, controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 5e6 }, { node: 'fpga', control: 'btn0', on: false, at_ns: 30e6 }] });
  assert.equal(r.data.terminals.term, 'AHello from Silinx!\r\n');
  assert.deepEqual(r.data.boards.fpga.leds, [1, 0, 0, 0, 0, 0, 1, 0], 'the last byte received: A');
  const lines = r.text.split('\n');
  assert.equal(lines.at(-2), 'fpga\'s board: LEDs LD0 LD6; display 0141; serial "AHello from Silinx!\\r\\n".');
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  // (with no controls: no board emulated, as before)
  assert.equal((await ok('simulate', { project: 'u', top: BENCH_PATH, time_ns: 2e6 })).data.boards, undefined);
  const bad = async (controls, message) => { const x = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls }); assert.deepEqual([x.isError, x.text], [true, `try_it: ${message}`]); };
  await bad([{ node: 'term', control: 'btn0', on: true }], 'controls[0]: no FPGA \'term\' with a board, a circuit, an Explorer 16/32 nor a PICDEM, on the bench');
  await bad([{ node: 'fpga', control: 'sw3', on: true }], 'controls[0]: no switch or button \'sw3\' of fpga\'s board linked to its module (btn0)');
  await bad([{ node: 'fpga', control: 'btn0', on: true, at_ns: 5e6 }], 'controls[0]: at_ns from 0 to the run\'s time');
});

test('#5215 a circuit of a System, the bench, checked and simulated: the Uno\'s D2 lights its LED and presses the FPGA\'s button; the FPGA\'s LD0 lights the other', async () => {
  const { intelHex, avrAssemble } = await import('./avr-asm.mjs');
  // the Uno: D2 an output, high
  await write('fw/d2.hex', intelHex(avrAssemble(['ldi r16, 0x04', 'out 0x0a, r16', 'out 0x0b, r16', 'loop:', 'rjmp loop'])));
  // the bench: the Uno's D2 to the Basys2's JB1 (the FPGA's btn<0>, C6) and to the LED D1; the Basys2's JB3 (led<0>, C5) to D2
  const circ = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'F1', type: 'fpga-basys2', x: 0, y: 30, label: 'fpga' }, { id: 'D1', type: 'led', x: 20, y: -5, color: 'red' }, { id: 'D2', type: 'led', x: 12, y: 26, color: 'red' }],
    wires: [{ id: 'w1', points: [[16, 0], [9, 30]], color: 'blue' }, { id: 'w2', points: [[16, 0], [20, -5]], color: 'blue' }, { id: 'w3', points: [[21, -5], [3, 0]], color: 'black' },
      { id: 'w5', points: [[11, 30], [12, 26]], color: 'blue' }, { id: 'w6', points: [[13, 26], [4, 30]], color: 'black' }] };
  const m = system({ nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/d2.hex', interfaces: [] }] });
  m.nodes[0].pins = { clk: 'B8', rx: 'J3', tx: 'A3', 'btn<0>': 'C6', 'led<0>': 'C5' };
  // (its circuit node the bench, its boards' settings on its parts, #6590, #7925)
  const bench = { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', x: 300, y: 0 };
  m.nodes.push(bench);
  writeBench(m, circ);
  const HOT = 'bench: uno D2 (uno\'s, 5 V) and fpga JB1 (fpga\'s btn<0>, pin C6, a 3.3 V input) are on one net: if uno D2 drives it, the real board may be damaged; use a level shifter or a divider';
  // checked: described (the circuit node), its 5 V pin on the FPGA's 3.3 V input; the Uno, reached by the circuit, joins something
  const c = await ok('check_drawing', { project: 'u', file: BENCH_PATH });
  assert.ok(c.text.split('\n').includes('bench: the bench, circuit bench.circ.json'), c.text);
  assert.deepEqual(c.text.split('\n').slice(-2), [`WARNING: ${HOT}`, 'Process "Check Bench" of bench.circ.json completed successfully with 1 warning(s).']);
  assert.deepEqual(c.data.warnings, [{ message: HOT, item: 'bench' }]);
  // its SPI clock on the bench (#5384): described
  bench.spiHz = 1e6;
  writeBench(m, circ);
  assert.ok((await ok('check_drawing', { project: 'u', file: BENCH_PATH })).text.split('\n').includes('bench: the bench, circuit bench.circ.json, its SPI clock 1000000 Hz'));
  delete bench.spiHz;
  writeBench(m, circ);
  assert.ok((await ok('check_drawing', { project: 'u', file: BENCH_PATH })).text.split('\n').includes('bench: the bench, circuit bench.circ.json'));
  // simulated: A echoed, then the button's message (pressed by the Uno's D2 through the circuit); both LEDs lit
  const r = await ok('simulate', { project: 'u', top: BENCH_PATH, time_ns: 60e6, type: { term: 'A' } });
  assert.equal(r.data.terminals.term, 'AHello from Silinx!\r\n');
  assert.deepEqual(r.data.circuits, { bench: { D1: { on: true, times: 1 }, D2: { on: true, times: 1 } } });
  const lines = r.text.split('\n');
  assert.deepEqual(lines.slice(3, 8), ['bench_A1_D2 (uno.D2 → bench.A1:D2): 3 change(s)', 'bench_A1_D2_back (bench.A1:D2 → uno.D2): 3 change(s)', 'bench_F1_JB1 (bench.F1:JB1 → fpga.btn): 3 change(s)',
    'bench_F1_JB3 (fpga.led[0] → bench.F1:JB3): 2 change(s)', 'terminal term: "AHello from Silinx!\\r\\n"']);
  assert.equal(lines[8], 'circuit bench: D1 on, lit 1 time(s); D2 on, lit 1 time(s)');
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  // (its circuit the bench itself, #7925: no circuit of another file to be missing)
});

test('#5322 simulate with controls on a circuit, the bench: its switch S1 set at 5 ms presses the FPGA\'s button (its message); what its LEDs show; a wrong control refused', async () => {
  // the bench: the Basys2's JB1 (the FPGA's btn<0>, C6) driven by the logic switch S1, its JB3 (led<0>, C5) lighting D2
  const circ = { format: 'silinx-circuit', version: 1, name: 'emu', lang: 'vhdl',
    parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 30, label: 'fpga' }, { id: 'S1', type: 'logic-switch', x: 8, y: 25 }, { id: 'D2', type: 'led', x: 12, y: 26, color: 'red' }],
    wires: [{ id: 'w1', points: [[8, 25], [9, 30]], color: 'blue' }, { id: 'w5', points: [[11, 30], [12, 26]], color: 'blue' }, { id: 'w6', points: [[13, 26], [4, 30]], color: 'black' }] };
  const m = system({ nodes: [{ id: 'bench', kind: 'circuit', circuit: 'src/emu.circ.json', interfaces: [] }] });
  m.nodes[0].pins = { clk: 'B8', rx: 'J3', tx: 'A3', 'btn<0>': 'C6', 'led<0>': 'C5' };
  writeBench(m, circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 60e6, type: { term: 'A' }, controls: [{ node: 'bench', control: 'S1', on: true, at_ns: 5e6 }] });
  assert.equal(r.data.terminals.term, 'AHello from Silinx!\r\n');
  assert.deepEqual(r.data.boards.bench, { leds: { D2: 'on' }, lcds: {}, oleds: {}, sensors: {}, servos: {}, buzzers: {}, shields: {}, steppers: {}, sds: {}, sonars: {}, pirs: {}, dhts: {}, serials: {}, inputs: { S1: true }, lit: ['D2'] }, 'LD0: the last byte\'s bit 0 (no LCD, OLED, sensor, servo, buzzer, shield, stepper, SD card, ultrasonic, motion, DHT sensor nor serial display: #5345, #5371, #5454, #5456, #5463, #5470, #5476, #5477, #6321, #6504)');
  assert.deepEqual(r.text.split('\n').slice(-3, -1), ['fpga\'s board: LEDs off; serial "AHello from Silinx!\\r\\n".', 'bench\'s circuit: lit D2.'], r.text);
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  const x = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls: [{ node: 'bench', control: 'S9', on: true }] });
  assert.deepEqual([x.isError, x.text], [true, 'try_it: controls[0]: no switch or button \'S9\' in the circuit bench (S1)']);
  const y = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls: [{ node: 'term', control: 'S1', on: true }] });
  assert.deepEqual([y.isError, y.text], [true, 'try_it: controls[0]: no FPGA \'term\' with a board, a circuit, an Explorer 16/32 nor a PICDEM, on the bench']);
});

test('#10511 an LED of the bench lit a quarter of the time: off in `leds`, how bright in `glow`; one lit all the time in `leds` alone', async () => {
  const { intelHex, avrAssemble } = await import('./avr-asm.mjs');
  // the Uno: D3 high, D2 high a quarter of each millisecond (a delay: 256 turns of 3 clock cycles, 48 us at 16 MHz)
  const wait = (n, k) => [`ldi r18, ${n}`, `${k}:`, 'dec r19', `brne ${k}`, 'dec r18', `brne ${k}`];
  await write('fw/dim.hex', intelHex(avrAssemble(['ldi r16, 0x0c', 'ldi r17, 0x08', 'ldi r19, 0', 'out 0x0a, r16', 'loop:', 'out 0x0b, r16', ...wait(5, 'high'), 'out 0x0b, r17', ...wait(15, 'low'), 'rjmp loop'])));
  const circ = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'D1', type: 'led', x: 20, y: -5, color: 'red' }, { id: 'D2', type: 'led', x: 20, y: -9, color: 'red' }],
    wires: [{ id: 'w1', points: [[16, 0], [20, -5]], color: 'blue' }, { id: 'w2', points: [[21, -5], [3, 0]], color: 'black' }, { id: 'w3', points: [[15, 0], [20, -9]], color: 'blue' }, { id: 'w4', points: [[21, -9], [3, 0]], color: 'black' }] };
  writeBench(system({ nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/dim.hex', interfaces: [] }, { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', x: 300, y: 0 }] }), circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 20e6 });
  const { leds, glow, lit } = r.data.boards.bench;
  assert.deepEqual({ leds, lit }, { leds: { D1: 'off', D2: 'on' }, lit: ['D2'] });
  assert.deepEqual(Object.keys(glow), ['D1']);
  assert.ok(Math.abs(glow.D1 - 0.25) <= 0.03, `${glow.D1}`);
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
});

test('#5342 simulate with a control on a circuit\'s temperature sensor: its value (°C) at its time, its OS; a value that is no temperature refused', async () => {
  const uno = (name) => ({ D2: [16, 0], GND: [3, 0], '5V': [5, 19] })[name];
  // the LM75 powered by the Uno, its OS pulled up
  const circ = { format: 'silinx-circuit', version: 1, name: 'temp', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'U1', type: 'lm75', x: 30, y: 25, temp: 25 }, { id: 'R1', type: 'pull-up', x: 36, y: 20 }],
    wires: [{ id: 'v', points: [uno('5V'), [30, 22]], color: 'red' }, { id: 'g', points: [uno('GND'), [33, 25]], color: 'black' }, { id: 'o', points: [[36, 20], [32, 25]], color: 'blue' }] };
  const m = { format: 'silinx-system', version: 2, name: 'temp', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/d2.hex', interfaces: [] },
    { id: 'bench', kind: 'circuit', circuit: 'src/temp.circ.json', interfaces: [] }], links: [] };
  writeBench(m, circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 5e6, controls: [{ node: 'bench', control: 'U1', value: 90, at_ns: 1e6 }] });
  const lines = r.text.split('\n');
  assert.ok(lines.includes('circuit bench: U1 90.0 °C, OS active'), r.text);
  assert.equal(lines.at(-2), 'bench\'s circuit: lit none; U1 90.0 °C.');
  assert.deepEqual(r.data.boards.bench.sensors.U1.temp, 90);
  const x = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls: [{ node: 'bench', control: 'U1', value: 'hot' }] });
  assert.deepEqual([x.isError, x.text], [true, 'try_it: controls[0]: U1\'s value: a temperature (°C)']);
});

test('#5456 simulate with a control on a circuit\'s ultrasonic sensor: its distance (cm) at its time, an Uno measuring it; a distance out of its range refused', async () => {
  const uno = (name) => ({ D8: [9, 0], D7: [11, 0], GND: [3, 0], '5V': [8, 19] })[name];
  const { avrAssemble, intelHex } = await import('./avr-asm.mjs');
  // the Uno's D8 its Trig (1 for about 13 µs after 1 ms), D7 its Echo, waited for and timed by Timer1 at clk/8
  await write('fw/sonar.hex', intelHex(avrAssemble(['ldi r16, 0x01', 'out 0x04, r16', 'ldi r16, 0x02', 'sts 0x81, r16', 'ldi r18, 0', 'wait:', 'ldi r17, 255', 'w1:', 'dec r17', 'brne w1', 'inc r18', 'sbrs r18, 5', 'rjmp wait',
    'ldi r16, 0x01', 'out 0x05, r16', 'ldi r17, 70', 'trig:', 'dec r17', 'brne trig', 'ldi r16, 0x00', 'out 0x05, r16', 'end:', 'rjmp end'])));
  const circ = { format: 'silinx-circuit', version: 1, name: 'son', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'US1', type: 'hc-sr04', x: 30, y: 30, cm: 50 }],
    wires: [{ id: 'v', points: [uno('5V'), [30, 30]], color: 'red' }, { id: 't', points: [uno('D8'), [31, 30]], color: 'blue' }, { id: 'e', points: [uno('D7'), [32, 30]], color: 'blue' }, { id: 'g', points: [uno('GND'), [33, 30]], color: 'black' }] };
  writeBench({ format: 'silinx-system', version: 2, name: 'son', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/sonar.hex', interfaces: [] },
    { id: 'bench', kind: 'circuit', circuit: 'src/son.circ.json', interfaces: [] }], links: [] }, circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 12e6, controls: [{ node: 'bench', control: 'US1', value: 120, at_ns: 0 }] });
  const lines = r.text.split('\n');
  assert.ok(lines.includes('circuit bench: US1 120 cm, its last echo 6997.1 µs'), r.text);
  assert.equal(lines.at(-2), 'bench\'s circuit: lit none; US1 120 cm.');
  assert.deepEqual(r.data.boards.bench.sonars.US1, { cm: 120, measuring: false, echo: 6997.1 });
  const x = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls: [{ node: 'bench', control: 'US1', value: 500 }] });
  assert.deepEqual([x.isError, x.text], [true, 'try_it: controls[0]: US1\'s value: distance (cm) from 2 to 400']);
});

test('#5463 simulate with a control on a circuit\'s motion sensor: someone moving at its time (on, then off), an Uno copying its OUT to D13; its line', async () => {
  const uno = (name) => ({ D2: [16, 0], GND: [3, 0], '5V': [8, 19] })[name];
  const { avrAssemble, intelHex } = await import('./avr-asm.mjs');
  await write('fw/pir.hex', intelHex(avrAssemble(['ldi r16, 0x20', 'out 0x04, r16', 'loop:', 'in r16, 0x09', 'sbrs r16, 2', 'rjmp off', 'ldi r17, 0x20', 'out 0x05, r17', 'rjmp loop', 'off:', 'ldi r17, 0x00', 'out 0x05, r17', 'rjmp loop'])));
  const circ = { format: 'silinx-circuit', version: 1, name: 'pir', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'PIR1', type: 'hc-sr501', x: 30, y: 30 }],
    wires: [{ id: 'v', points: [uno('5V'), [30, 30]], color: 'red' }, { id: 'o', points: [uno('D2'), [31, 30]], color: 'blue' }, { id: 'g', points: [uno('GND'), [32, 30]], color: 'black' }] };
  writeBench({ format: 'silinx-system', version: 2, name: 'pir', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/pir.hex', interfaces: [] },
    { id: 'bench', kind: 'circuit', circuit: 'src/pir.circ.json', interfaces: [] }], links: [] }, circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e9, controls: [{ node: 'bench', control: 'PIR1', on: true, at_ns: 1e6 }, { node: 'bench', control: 'PIR1', on: false, at_ns: 5e8 }] });
  const lines = r.text.split('\n');
  assert.ok(lines.includes('circuit bench: PIR1 sees movement (OUT 1)'), r.text);
  assert.equal(lines.at(-2), 'bench\'s circuit: lit none; PIR1 OUT 1.');
  assert.deepEqual(r.data.boards.bench.pirs.PIR1, { moving: false, out: true, blind: false });
  assert.equal(r.data.boards.uno.pins.D13, 1, 'the Uno lights its LED');
});

test('#5470 simulate with controls on a circuit\'s DHT22: its temperature and humidity by DHT1.temp and DHT1.hum; out of range refused', async () => {
  const uno = (name) => ({ D2: [16, 0], GND: [3, 0], '5V': [8, 19] })[name];
  const circ = { format: 'silinx-circuit', version: 1, name: 'dht', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'DHT1', type: 'dht22', x: 30, y: 30 }, { id: 'R1', type: 'pull-up', x: 31, y: 33 }],
    wires: [{ id: 'v', points: [uno('5V'), [30, 30]], color: 'red' }, { id: 'd', points: [uno('D2'), [31, 30]], color: 'blue' }, { id: 'r', points: [[31, 30], [31, 33]], color: 'blue' }, { id: 'g', points: [uno('GND'), [33, 30]], color: 'black' }] };
  writeBench({ format: 'silinx-system', version: 2, name: 'dht', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/d2.hex', interfaces: [] },
    { id: 'bench', kind: 'circuit', circuit: 'src/dht.circ.json', interfaces: [] }], links: [] }, circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls: [{ node: 'bench', control: 'DHT1.temp', value: -5.5, at_ns: 0 }, { node: 'bench', control: 'DHT1.hum', value: 72.4, at_ns: 1e6 }] });
  const lines = r.text.split('\n');
  assert.ok(lines.includes('circuit bench: DHT1 -5.5 °C, 72.4 %, 0 read(s) answered'), r.text);
  assert.equal(lines.at(-2), 'bench\'s circuit: lit none; DHT1 -5.5 °C 72.4 %.');
  assert.deepEqual(r.data.boards.bench.dhts.DHT1, { temp: -5.5, hum: 72.4, reads: 0 });
  const x = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, controls: [{ node: 'bench', control: 'DHT1.hum', value: 120 }] });
  assert.deepEqual([x.isError, x.text], [true, 'try_it: controls[0]: DHT1.hum\'s value: humidity (%) from 0 to 100']);
});

test('#8799 try_it on a bench: its oscilloscopes\' measurements at the end, on their settings and `scopes`\' view over them; an unknown one refused', async () => {
  // a 50 Hz clock on CH1 beside an Uno, CH2 free
  const circ = { format: 'silinx-circuit', version: 1, name: 'osc', lang: 'vhdl',
    parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'CLK1', type: 'clock', x: 30, y: 30, hz: 50 }, { id: 'OSC1', type: 'oscilloscope', x: 40, y: 50, tdiv: 5e-3 }],
    wires: [{ id: 'c', points: [[30, 30], [40, 50]], color: 'blue' }] };
  writeBench({ format: 'silinx-system', version: 2, name: 'osc', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/d2.hex', interfaces: [] },
    { id: 'bench', kind: 'circuit', circuit: 'src/osc.circ.json', interfaces: [] }], links: [] }, circ);
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 60e6 });
  assert.equal(r.text.split('\n').at(-2), 'bench\'s circuit: lit none; OSC1 CH1 f 50 Hz, T 20 ms, D 50 %, Vpp 5 V, Vavg 2.5 V.', 'CH2\'s lead free: nothing measured');
  const sc = r.data.boards.bench.scopes.OSC1;
  assert.deepEqual([sc.settings.tdiv, sc.m[0].frequency, sc.m[0].vpp, sc.m[1]], [5e-3, 50, 5, null]);
  assert.equal(r.data.boards.bench.scopes.OSC1.ch, undefined, 'its measurements, not its samples');
  // (its view for the run: CH2 off, CH1 on 2 V a division; its file as it was)
  const v = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 60e6, scopes: { OSC1: { on2: false, vdiv: 2 } } });
  assert.equal(v.text.split('\n').at(-2), 'bench\'s circuit: lit none; OSC1 CH1 f 50 Hz, T 20 ms, D 50 %, Vpp 5 V, Vavg 2.5 V; OSC1 CH2 off.');
  assert.deepEqual([v.data.boards.bench.scopes.OSC1.settings.vdiv, v.data.boards.bench.scopes.OSC1.settings.on2], [2, false]);
  const x = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, scopes: { OSC9: { tdiv: 1e-3 } } });
  assert.deepEqual([x.isError, x.text], [true, 'try_it: scopes: no oscilloscope or FPGA \'OSC9\' on the bench (OSC1)']);
  const y = await call('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 2e6, scopes: { OSC1: { pos1: 9 } } });
  assert.deepEqual([y.isError, y.text], [true, 'try_it: scopes: OSC1.pos1: CH1\'s 0 V from 0 to 8 divisions above the screen\'s bottom, by 0.5']);
});

test('#8806 regression: an oscilloscope on the FPGA\'s TX, the terminal\'s cable on it too: Check Bench clean, Try it measures its bits', async () => {
  // (the board's JA2, pin A3: uart's tx, the link console's from the FPGA; CH1's probe on it on the bench)
  const circ = { format: 'silinx-circuit', version: 1, name: 'osc', lang: 'vhdl',
    parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga' }, { id: 'OSC1', type: 'oscilloscope', x: 40, y: 50, tdiv: 1e-3 }],
    wires: [{ id: 'c', points: [[1, 0], [40, 50]], color: 'blue' }] };
  writeBench(system({ nodes: [{ id: 'bench', kind: 'circuit', circuit: 'x', interfaces: [] }] }), circ);
  const c = await ok('check_drawing', { project: 'u', file: BENCH_PATH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // ('U', 0x55: its bits 1 and 0 in turn, 4.8 kHz at 9600 baud; the line idle at 3.3 V between the bytes)
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 20e6, type: { term: 'UUUUUUUU' } });
  assert.equal(r.data.terminals.term, 'UUUUUUUU', 'the cable\'s bytes as before');
  assert.equal(r.text.split('\n').at(-2), 'bench\'s circuit: lit none; OSC1 CH1 f 4.8 kHz, T 208 µs, D 50 %, Vpp 3.3 V, Vavg 3.13 V.');
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
});

test('#8844 regression: an oscilloscope on the FPGA\'s RX too, the pin the terminal\'s cable drives: Check Bench clean, CH2 shows the typed bits', async () => {
  // (CH1 on JA2, uart's tx; CH2 on JA3, pin J3: uart's rx, the link console's to the FPGA; the net of the scope alone reads it)
  const circ = { format: 'silinx-circuit', version: 1, name: 'osc', lang: 'vhdl',
    parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga' }, { id: 'OSC1', type: 'oscilloscope', x: 40, y: 50, tdiv: 1e-3 }],
    wires: [{ id: 'c', points: [[1, 0], [40, 50]], color: 'blue' }, { id: 'd', points: [[2, 0], [41, 50]], color: 'green' }] };
  writeBench(system({ nodes: [{ id: 'bench', kind: 'circuit', circuit: 'x', interfaces: [] }] }), circ);
  const c = await ok('check_drawing', { project: 'u', file: BENCH_PATH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (30 'U's back to back, the line busy all through the screen: each line's bits 1 and 0 in turn, half the time high)
  const r = await ok('try_it', { project: 'u', bench: BENCH_PATH, time_ns: 20e6, type: { term: 'U'.repeat(30) } });
  assert.match(r.data.terminals.term, /^U+$/, 'the cable\'s bytes as before');
  assert.equal(r.text.split('\n').at(-2), 'bench\'s circuit: lit none; OSC1 CH1 f 4.8 kHz, T 208 µs, D 50 %, Vpp 3.3 V, Vavg 1.65 V; OSC1 CH2 f 4.8 kHz, T 208 µs, D 50 %, Vpp 3.3 V, Vavg 1.65 V.');
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  // (a part on the probe's net that may drive it, a button: the circuit drives the RX the cable drives, refused as before)
  const sw = { ...circ, parts: [...circ.parts, { id: 'S1', type: 'button', x: 2, y: 20 }], wires: [...circ.wires, { id: 'e', points: [[2, 0], [2, 20]] }] };
  writeBench(system({ nodes: [{ id: 'bench', kind: 'circuit', circuit: 'x', interfaces: [] }] }), sw);
  const e = await call('check_drawing', { project: 'u', file: BENCH_PATH });
  assert.deepEqual([e.data.errors.map((x) => x.message), e.data.warnings], [['bench: fpga\'s rx is both the link console\'s and the circuit\'s (fpga JA3)'], []]);
});

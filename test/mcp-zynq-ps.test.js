// MCP: a Zynq board's processing system in a System (#4686, part 2; #6590: on its bench, edit_system gone): edit_circuit's set
// gives a Zynq board's part its node's `ps` (its PS's program, in its folder's ps/), writing its starter program when the
// project has none, as the bench's save (#6674), refused on a board with no PS or out of ps/; check_drawing describes the PS
// (its CPU's clock, its UART's MIO pins) and says a program missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-zynq-ps-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const BENCH = 'bench.circ.json';
// a multi-device project, its bench holding a Zybo Z7 (F1, node zybo) and a Basys2 (F2, node b2), both of the module uart
const zynqBench = async (name) => {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: BENCH, operations: [{ op: 'add', type: 'fpga-zybo-z7', at: [0, 0], label: 'zybo' }, { op: 'add', type: 'fpga-basys2', at: [0, 80], label: 'b2' },
    { op: 'set', id: 'F1', module: 'uart', variant: '20' }, { op: 'set', id: 'F2', module: 'uart', variant: '250' }] });
};
const PS_LINE = 'device zybo: FPGA, module uart on zybo-z7-20, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 666.7 MHz, UART1 on MIO 48 (TX) and 49 (RX), FCLK0 50 MHz';

test('#4686 edit_circuit: a Zynq node\'s PS program set, its starter written; check_drawing describes the PS; a program missing said', async () => {
  await zynqBench('z');
  const e = await ok('edit_circuit', { project: 'z', path: BENCH, operations: [{ op: 'set', id: 'F1', ps: 'zybo/ps/main.c' }] });
  assert.deepEqual(e.text.split('\n').slice(0, 2), ['F1 (device zybo): ps "zybo/ps/main.c"', 'zybo/ps/main.c: the PS\'s starter program written']);
  const main = await ok('read_file', { project: 'z', path: 'zybo/ps/main.c' });
  assert.match(main.text, /uart_puts\("Hello from the Cortex-A9 of Digilent Zybo Z7\\n"\);/);
  assert.match(main.text, /#define UART_CR {4}REG\(0xE0001000\)/);
  // (the System's description, its PS's line; no PS problem)
  const c = await ok('check_drawing', { project: 'z', file: BENCH });
  assert.ok(c.text.split('\n').includes(PS_LINE), c.text);
  assert.deepEqual(c.data.errors.filter((x) => /PS/.test(x.message)), []);
  // (edited again: the program kept as it is, no starter over it)
  await ok('write_file', { project: 'z', path: 'zybo/ps/main.c', text: 'int main(void) { for (;;) { } }\n' });
  const again = await ok('edit_circuit', { project: 'z', path: BENCH, operations: [{ op: 'move', id: 'F1', at: [4, 0] }] });
  assert.ok(!/starter/.test(again.text));
  assert.equal((await ok('read_file', { project: 'z', path: 'zybo/ps/main.c' })).text.includes('Hello'), false);
  // (its program deleted: the check says so)
  await ok('delete_file', { project: 'z', path: 'zybo/ps/main.c' });
  const gone = await ok('check_drawing', { project: 'z', file: BENCH });
  assert.deepEqual(gone.data.errors.filter((x) => /PS/.test(x.message)).map((x) => [x.message, x.item]), [['zybo: no PS\'s program zybo/ps/main.c in the project', 'zybo']]);
});

test('#4686 edit_circuit: a PS program refused on a board with no PS and out of the node\'s ps/, nothing written', async () => {
  await zynqBench('r');
  const before = fs.readFileSync(path.join(tmp, 'ws', 'r', BENCH), 'utf8');
  const bad = async (id, ps) => (await call('edit_circuit', { project: 'r', path: BENCH, operations: [{ op: 'set', id, ps }] }));
  const [a, b] = [await bad('F2', 'b2/ps/main.c'), await bad('F1', 'zybo/main.c')];
  assert.deepEqual([a.isError, a.text, b.isError, b.text], [true, 'edit_circuit: operation 0 (set): b2: the board basys2 has no processing system (nothing written)',
    true, 'edit_circuit: operation 0 (set): zybo: its PS\'s program zybo/main.c is not in zybo/ps/ (nothing written)']);
  assert.equal((await call('read_file', { project: 'r', path: 'zybo/main.c' })).isError, true);
  assert.equal(fs.readFileSync(path.join(tmp, 'ws', 'r', BENCH), 'utf8'), before);
});

test('#4686 new_source ps: a single device project on a Zynq board, its PS program in ps/ (the first one its silinx.json\'s `ps`), refused on another board', async () => {
  await ok('new_project', { name: 'zb', board: 'zybo-z7' });
  assert.equal((await ok('new_source', { project: 'zb', type: 'ps', name: 'main' })).text, 'Created PS Program (Zynq) \'zybo_z7/ps/main.c\'.');
  assert.equal((await ok('new_source', { project: 'zb', type: 'ps', name: 'blink' })).text, 'Created PS Program (Zynq) \'zybo_z7/ps/blink.c\'.');
  assert.match((await ok('read_file', { project: 'zb', path: 'zybo_z7/ps/main.c' })).text, /Hello from the Cortex-A9 of Digilent Zybo Z7/);
  // (its PS program its bench part's, format 5, #7892: read as the project is)
  const pj = await (await import('../server/projects.js')).readProject('zb');
  assert.deepEqual([pj.ps, pj.files], ['zybo_z7/ps/main.c', []]);
  await ok('new_project', { name: 'b3', board: 'basys3' });
  const r = await call('new_source', { project: 'b3', type: 'ps', name: 'main' });
  assert.deepEqual([r.isError, r.text], [true, 'new_source: a PS program is a Zynq board\'s (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7): this project\'s board is basys3']);
  assert.equal((await call('read_file', { project: 'b3', path: 'ps/main.c' })).isError, true);
});

test('#4692 edit_circuit: a Zynq node\'s PS program in its board\'s DDR (psMem), check_drawing says it; refused on a board with none described, nothing written', async () => {
  await zynqBench('d');
  await ok('edit_circuit', { project: 'd', path: BENCH, operations: [{ op: 'add', type: 'fpga-arty-z7', at: [0, 160], label: 'arty' }, { op: 'set', id: 'F3', module: 'uart', variant: '20', ps: 'arty/ps/main.c', psMem: 'ddr' }] });
  const part = (id) => JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'd', BENCH), 'utf8')).parts.find((p) => p.id === id);
  assert.equal(part('F3').psMem, 'ddr');
  const lines = async () => (await ok('check_drawing', { project: 'd', file: BENCH })).text.split('\n').filter((l) => l.startsWith('device arty: '));
  assert.match((await lines())[0], /FCLK0 [\d.]+ MHz, in the DDR$/);
  const bad = await call('edit_circuit', { project: 'd', path: BENCH, operations: [{ op: 'set', id: 'F1', psMem: 'ddr' }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (set): zybo: its board\'s DDR is not described in Silinx: its PS program runs in the on-chip memory (nothing written)']);
  assert.equal('psMem' in part('F1'), false);
  await ok('edit_circuit', { project: 'd', path: BENCH, operations: [{ op: 'set', id: 'F3', psMem: '' }] });
  assert.equal('psMem' in part('F3'), false);
  assert.doesNotMatch((await lines())[0], /DDR/);
});

test('#5896 edit_circuit: a Zynq node\'s PS clocks (psClocks, Hz), check_drawing says them; one the PLLs cannot make refused, nothing written', async () => {
  await zynqBench('c');
  await ok('edit_circuit', { project: 'c', path: BENCH, operations: [{ op: 'set', id: 'F1', ps: 'zybo/ps/main.c', psClocks: { cpu: 444444444, fclk0: 100e6 } }] });
  const c = await ok('check_drawing', { project: 'c', file: BENCH });
  assert.ok(c.text.split('\n').includes('device zybo: FPGA, module uart on zybo-z7-20, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 444.4 MHz, UART1 on MIO 48 (TX) and 49 (RX), FCLK0 100 MHz'), c.text);
  const bad = await call('edit_circuit', { project: 'c', path: BENCH, operations: [{ op: 'set', id: 'F1', psClocks: { fclk0: 7e6 } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (set): zybo: FCLK0 at 7 MHz: its IO PLL\'s 1000 MHz divided by two divisors of 1 to 63: the nearest it makes, 6.993 MHz or 7.092 MHz (nothing written)']);
  const bench = JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'c', BENCH), 'utf8'));
  assert.deepEqual(bench.parts.find((p) => p.id === 'F1').psClocks, { cpu: 444444444, fclk0: 100e6 });
});

test('#6100 import_source with ps: a Zynq PS program\'s C, header, assembly and linker script into ps/ (the single device project\'s first .c its program), as Compile PS Program builds them; refused on a board with no PS, another file refused', async () => {
  const path = await import('node:path');
  const ex = path.join(tmp, 'exchange');
  fs.mkdirSync(ex, { recursive: true });
  process.env.SILINX_MCP_FOLDER = ex;
  const put = (f, text) => fs.writeFileSync(path.join(ex, f), text);
  put('main.c', '#include "led.h"\nint main(void) { led(1); for (;;) ; }\n'); put('led.h', 'void led(int on);\n');
  put('startup.S', '.global _start\n_start:\n  b main\n'); put('led.s', '.global led\nled:\n  bx lr\n'); put('ocm.ld', 'SECTIONS { . = 0; .text : { *(.text*) } }\n'); put('top.vhd', '-- x\n');
  await ok('new_project', { name: 'zps', board: 'zybo-z7' });
  const r = await ok('import_source', { project: 'zps', files: ['main.c', 'led.h', 'startup.S', 'led.s', 'ocm.ld'], ps: true });
  assert.deepEqual(r.data.added.map(a => a.path), ['zybo_z7/ps/main.c', 'zybo_z7/ps/led.h', 'zybo_z7/ps/startup.S', 'zybo_z7/ps/led.s', 'zybo_z7/ps/ocm.ld']);
  const P = await import('../server/projects.js');
  const pj = await P.readProject('zps');
  assert.deepEqual([pj.ps, pj.constraints], ['zybo_z7/ps/main.c', 'zybo_z7/constraints/top.xdc']);   // (its constraints its board's, as they were)
  const { psProgram } = await import('../core/zynq-ps-compile.js');
  // (the project's one node, its device's folder, as Compile PS Program takes it, #7200's step 3)
  const { projectBenchModel } = await import('../core/project-bench-model.js');
  const [node] = projectBenchModel(pj).model.nodes;
  assert.equal(node.id, 'zybo_z7');
  const prog = psProgram(node, await P.fileTree('zps'));
  assert.deepEqual([prog.dir, prog.elf], ['zybo_z7/ps', 'out/zybo_z7.elf']);
  assert.deepEqual([prog.units, prog.startup, prog.script], [['zybo_z7/ps/led.s', 'zybo_z7/ps/main.c', 'zybo_z7/ps/startup.S'], 'zybo_z7/ps/startup.S', 'zybo_z7/ps/ocm.ld']);
  const fails = async (args, message) => { const f = await call('import_source', args); assert.deepEqual([f.isError, f.text], [true, `import_source: ${message}`]); };
  await fails({ project: 'zps', files: ['top.vhd'], ps: true }, 'files: top.vhd: not a file of a Zynq\'s PS program (.c, .h, .s, .S, .ld)');
  await ok('new_project', { name: 'nops', board: 'basys2' });
  await fails({ project: 'nops', files: ['main.c'], ps: true }, 'ps: a PS program is a Zynq board\'s (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7): this project\'s board is basys2');
  // a System: its Zynq node's ps/ (its PS program its Properties'), a Basys 2's node refused
  await ok('new_project_from_example', { name: 'zsys', example: 'uart-zynq' });
  const s = await ok('import_source', { project: 'zsys', files: ['led.h'], ps: true, node: 'zybo' });
  assert.deepEqual(s.data.added.map(a => a.path), ['zybo/ps/led.h']);
  await ok('new_project_from_example', { name: 'avrsys', example: 'uart-avr' });
  await fails({ project: 'avrsys', files: ['main.c'], ps: true, node: 'fpga' }, 'ps: fpga has no PS: a Zynq board\'s (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7)');
});

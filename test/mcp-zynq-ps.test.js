// MCP: a Zynq board's processing system in a System (#4686, part 2): edit_system's change_node sets an FPGA node's `ps`
// (its PS's program, in its folder's ps/), writing its starter program when the project has none, refused on a board with
// no PS or out of ps/; check_system describes the PS (its CPU's clock, its UART's MIO pins) and says a program missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

const system = { format: 'silinx-system', version: 2, name: 'zynq', nodes: [
  { id: 'zybo', kind: 'fpga', module: 'uart', board: 'zybo-z7', variant: '20', interfaces: [] },
  { id: 'b2', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', interfaces: [] },
], links: [] };
const PS_LINE = 'node zybo: FPGA, module uart on zybo-z7-20, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 666.7 MHz, UART1 on MIO 48 (TX) and 49 (RX), FCLK0 50 MHz';

test('#4686 edit_system: a Zynq node\'s PS program set, its starter written; check_system describes the PS; a program missing said', async () => {
  await ok('new_project_from_example', { name: 'z', example: 'uart-fpga' });
  await ok('write_file', { project: 'z', path: 'zynq.sys.json', text: JSON.stringify(system, null, 2) });
  const e = await ok('edit_system', { project: 'z', file: 'zynq.sys.json', edits: [{ action: 'change_node', node: 'zybo', fields: { ps: 'zybo/ps/main.c' } }] });
  assert.ok(e.text.split('\n').includes('zybo/ps/main.c: the PS\'s starter program'), e.text);
  const main = await ok('read_file', { project: 'z', path: 'zybo/ps/main.c' });
  assert.match(main.text, /uart_puts\("Hello from the Cortex-A9 of Digilent Zybo Z7\\n"\);/);
  assert.match(main.text, /#define UART_CR {4}REG\(0xE0001000\)/);
  // (the System's description, its PS's line; no PS problem)
  const c = await ok('check_drawing', { project: 'z', file: 'zynq.sys.json' });
  assert.ok(c.text.split('\n').includes(PS_LINE), c.text);
  assert.deepEqual(c.data.errors.filter((x) => /PS/.test(x.message)), []);
  // (edited again: the program kept as it is, no starter over it)
  await ok('write_file', { project: 'z', path: 'zybo/ps/main.c', text: 'int main(void) { for (;;) { } }\n' });
  const again = await ok('edit_system', { project: 'z', file: 'zynq.sys.json', edits: [{ action: 'change_node', node: 'zybo', fields: { x: 40 } }] });
  assert.ok(!/starter/.test(again.text));
  assert.equal((await ok('read_file', { project: 'z', path: 'zybo/ps/main.c' })).text.includes('Hello'), false);
  // (its program deleted: the check says so)
  await ok('delete_file', { project: 'z', path: 'zybo/ps/main.c' });
  const gone = await ok('check_drawing', { project: 'z', file: 'zynq.sys.json' });
  assert.deepEqual(gone.data.errors.filter((x) => /PS/.test(x.message)).map((x) => [x.message, x.item]), [['zybo: no PS\'s program zybo/ps/main.c in the project', 'zybo']]);
});

test('#4686 edit_system: a PS program refused on a board with no PS and out of the node\'s ps/, nothing written', async () => {
  await ok('new_project_from_example', { name: 'r', example: 'uart-fpga' });
  await ok('write_file', { project: 'r', path: 'zynq.sys.json', text: JSON.stringify(system, null, 2) });
  const bad = async (node, ps) => (await call('edit_system', { project: 'r', file: 'zynq.sys.json', edits: [{ action: 'change_node', node, fields: { ps } }] }));
  const [a, b] = [await bad('b2', 'b2/ps/main.c'), await bad('zybo', 'zybo/main.c')];
  assert.deepEqual([a.isError, a.text, b.isError, b.text], [true, 'edit_system: edit 0 (change_node): b2: the board basys2 has no processing system (nothing written)',
    true, 'edit_system: edit 0 (change_node): zybo: its PS\'s program zybo/main.c is not in zybo/ps/ (nothing written)']);
  assert.equal((await call('read_file', { project: 'r', path: 'zybo/main.c' })).isError, true);
});

test('#4686 new_source ps: a Board project on a Zynq board, its PS program in ps/ (the first one its silinx.json\'s `ps`), refused on another board', async () => {
  await ok('new_project', { name: 'zb', board: 'zybo-z7' });
  assert.equal((await ok('new_source', { project: 'zb', type: 'ps', name: 'main' })).text, 'Created PS Program (Zynq) \'ps/main.c\'.');
  assert.equal((await ok('new_source', { project: 'zb', type: 'ps', name: 'blink' })).text, 'Created PS Program (Zynq) \'ps/blink.c\'.');
  assert.match((await ok('read_file', { project: 'zb', path: 'ps/main.c' })).text, /Hello from the Cortex-A9 of Digilent Zybo Z7/);
  const pj = JSON.parse((await ok('read_file', { project: 'zb', path: 'silinx.json' })).text);
  assert.deepEqual([pj.ps, pj.files], ['ps/main.c', []]);
  await ok('new_project', { name: 'b3', board: 'basys3' });
  const r = await call('new_source', { project: 'b3', type: 'ps', name: 'main' });
  assert.deepEqual([r.isError, r.text], [true, 'new_source: a PS program is a Zynq board\'s (the Zybo Z7, the Arty Z7): this project\'s board is basys3']);
  assert.equal((await call('read_file', { project: 'b3', path: 'ps/main.c' })).isError, true);
});

test('#5896 edit_system: a Zynq node\'s PS clocks (fields.psClocks, Hz), check_system says them; one the PLLs cannot make refused, nothing written', async () => {
  await ok('new_project_from_example', { name: 'c', example: 'uart-fpga' });
  await ok('write_file', { project: 'c', path: 'zynq.sys.json', text: JSON.stringify(system, null, 2) });
  await ok('edit_system', { project: 'c', file: 'zynq.sys.json', edits: [{ action: 'change_node', node: 'zybo', fields: { ps: 'zybo/ps/main.c', psClocks: { cpu: 444444444, fclk0: 100e6 } } }] });
  const c = await ok('check_drawing', { project: 'c', file: 'zynq.sys.json' });
  assert.ok(c.text.split('\n').includes('node zybo: FPGA, module uart on zybo-z7-20, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 444.4 MHz, UART1 on MIO 48 (TX) and 49 (RX), FCLK0 100 MHz'), c.text);
  const bad = await call('edit_system', { project: 'c', file: 'zynq.sys.json', edits: [{ action: 'change_node', node: 'zybo', fields: { psClocks: { fclk0: 7e6 } } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_system: edit 0 (change_node): zybo: FCLK0 at 7 MHz: its IO PLL\'s 1000 MHz divided by two divisors of 1 to 63: the nearest it makes, 6.993 MHz or 7.092 MHz (nothing written)']);
  const doc = JSON.parse((await ok('read_file', { project: 'c', path: 'zynq.sys.json' })).text);
  assert.deepEqual(doc.nodes[0].psClocks, { cpu: 444444444, fclk0: 100e6 });
});

test('#6100 import_source with ps: a Zynq PS program\'s C, header, assembly and linker script into ps/ (the Board project\'s first .c its program), as Compile PS Program builds them; refused on a board with no PS, another file refused', async () => {
  const path = await import('node:path');
  const ex = path.join(tmp, 'exchange');
  fs.mkdirSync(ex, { recursive: true });
  process.env.SILINX_MCP_FOLDER = ex;
  const put = (f, text) => fs.writeFileSync(path.join(ex, f), text);
  put('main.c', '#include "led.h"\nint main(void) { led(1); for (;;) ; }\n'); put('led.h', 'void led(int on);\n');
  put('startup.S', '.global _start\n_start:\n  b main\n'); put('led.s', '.global led\nled:\n  bx lr\n'); put('ocm.ld', 'SECTIONS { . = 0; .text : { *(.text*) } }\n'); put('top.vhd', '-- x\n');
  await ok('new_project', { name: 'zps', board: 'zybo-z7' });
  const r = await ok('import_source', { project: 'zps', files: ['main.c', 'led.h', 'startup.S', 'led.s', 'ocm.ld'], ps: true });
  assert.deepEqual(r.data.added.map(a => a.path), ['ps/main.c', 'ps/led.h', 'ps/startup.S', 'ps/led.s', 'ps/ocm.ld']);
  const P = await import('../server/projects.js');
  const pj = await P.readProject('zps');
  assert.deepEqual([pj.ps, pj.constraints], ['ps/main.c', 'constraints/top.xdc']);   // (its constraints its board's, as they were)
  const { psProgram } = await import('../core/zynq-ps-compile.js');
  const prog = psProgram({ implicit: true, board: 'zybo-z7' }, await P.fileTree('zps'));
  assert.deepEqual([prog.units, prog.startup, prog.script], [['ps/led.s', 'ps/main.c', 'ps/startup.S'], 'ps/startup.S', 'ps/ocm.ld']);
  const fails = async (args, message) => { const f = await call('import_source', args); assert.deepEqual([f.isError, f.text], [true, `import_source: ${message}`]); };
  await fails({ project: 'zps', files: ['top.vhd'], ps: true }, 'files: top.vhd: not a file of a Zynq\'s PS program (.c, .h, .s, .S, .ld)');
  await ok('new_project', { name: 'nops', board: 'basys2' });
  await fails({ project: 'nops', files: ['main.c'], ps: true }, 'ps: a PS program is a Zynq board\'s (the Zybo Z7, the Arty Z7): this project\'s board is basys2');
  // a System: its Zynq node's ps/ (its PS program its Properties'), a Basys 2's node refused
  await ok('new_project_from_example', { name: 'zsys', example: 'uart-zynq' });
  const s = await ok('import_source', { project: 'zsys', files: ['led.h'], ps: true, node: 'zybo' });
  assert.deepEqual(s.data.added.map(a => a.path), ['zybo/ps/led.h']);
  await ok('new_project_from_example', { name: 'avrsys', example: 'uart-avr' });
  await fails({ project: 'avrsys', files: ['main.c'], ps: true, node: 'fpga' }, 'ps: fpga has no PS: a Zynq board\'s (the Zybo Z7, the Arty Z7)');
});

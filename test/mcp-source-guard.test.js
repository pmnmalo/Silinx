// The kinds of source each device takes, guarded on every way the MCP puts a source into a device (#7863,
// core/source-guard.js): move_module (a schematic into a PIC24 refused: the regression), move_to_library (a register map),
// make_local_copy (a Library schematic into a PIC24), rename_file (a kind changed, another device's folder, a copy),
// write_file (a new file), add_to_project; project_info says the files a device does not take, left as they are.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-source-guard-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, text); };
const PIC24 = 'it takes .c, .h, .s, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables';

test('#7863 a PIC24 takes no schematic: move_module, make_local_copy refused; a state diagram moved', async () => {
  await ok('new_project_from_example', { name: 'up', example: 'uart-fpga-pic24' });
  await ok('new_source', { project: 'up', type: 'schematic', name: 'blk', node: 'fpga' });
  const before = await P.fileTree('up');
  // (the regression: the old code moved it into pic/)
  await fails('move_module', { project: 'up', module: 'blk', to: 'pic' }, `move_module: pic/blk.sch.json: a schematic is not a source of a PIC24: ${PIC24}`);
  assert.deepEqual(await P.fileTree('up'), before);
  // a Library schematic copied into the PIC24 refused too; into the FPGA taken
  await ok('move_to_library', { project: 'up', module: 'blk' });
  await fails('make_local_copy', { project: 'up', module: 'blk', node: 'pic' }, `make_local_copy: pic/blk_pic.sch.json: a schematic is not a source of a PIC24: ${PIC24}`);
  await ok('make_local_copy', { project: 'up', module: 'blk', node: 'fpga' });
  // a state diagram is a PIC24's: moved (its C made from it)
  await ok('new_source', { project: 'up', type: 'fsm', name: 'seq', node: 'fpga' });
  const m = await ok('move_module', { project: 'up', module: 'seq', to: 'pic' });
  assert.equal(m.text, "Move to pic: seq (fpga/src/seq.vhd → pic/seq.vhd, fpga/src/seq.fsm.json → pic/seq.fsm.json); pic/seq.fsm.json: its device's language is C: its file is now pic/seq.c (pic/seq.vhd removed).");
});

test('#7863 the Library takes no register map: move_to_library and move_module refused', async () => {
  await ok('new_source', { project: 'up', type: 'regmap', name: 'brd', node: 'fpga' });
  const lib = 'it takes .v, .sv, .vh, .vhd, .vhdl, schematics, state diagrams, ASM charts, Petri nets, truth tables and circuits';
  const at = (await P.fileTree('up')).find(f => /brd\.regs\.json$/.test(f));
  await fails('move_to_library', { project: 'up', module: 'brd' }, `move_to_library: lib/brd.regs.json: a register map is not a source of the Library: ${lib}`);
  await fails('move_module', { project: 'up', module: 'brd', to: 'lib' }, `move_module: lib/brd.regs.json: a register map is not a source of the Library: ${lib}`);
  assert.ok((await P.fileTree('up')).includes(at));
});

test('#7863 rename_file: a kind changed, another device\'s folder, a copy; one its device takes renamed', async () => {
  await fails('rename_file', { project: 'up', from: 'pic/lcd_uart.c', to: 'pic/lcd_uart.vhd' }, `rename_file: pic/lcd_uart.vhd: a .vhd file is not a source of a PIC24: ${PIC24}`);
  // (an FPGA's constraints its family's: a Spartan-3E's .ucf, not a .xdc)
  await fails('rename_file', { project: 'up', from: 'fpga/uart.ucf', to: 'fpga/uart.xdc' }, 'rename_file: fpga/uart.xdc: a .xdc file is not a source of an FPGA: it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs');
  await fails('rename_file', { project: 'up', from: 'fpga/debounce.vhd', to: 'pic/deb.vhd', copy: true }, `rename_file: pic/deb.vhd: a .vhd file is not a source of a PIC24: ${PIC24}`);
  // (a folder: the files it carries)
  await fails('rename_file', { project: 'up', from: 'fpga', to: 'pic/fpga' }, `rename_file: pic/fpga/blk_fpga.sch.json: a schematic is not a source of a PIC24: ${PIC24}`);
  assert.equal((await ok('rename_file', { project: 'up', from: 'pic/lcd_uart.c', to: 'pic/lcd.c' })).text, 'Rename: pic/lcd_uart.c → pic/lcd.c (its device on the bench updated).');
});

test('#7863 write_file and add_to_project: a new file its device does not take refused; project_info says one there', async () => {
  await fails('write_file', { project: 'up', path: 'pic/x.vhd', text: 'entity x is end;' }, `write_file: pic/x.vhd: a .vhd file is not a source of a PIC24: ${PIC24}`);
  await fails('write_file', { project: 'up', path: 'lib/x.c', text: 'int x;' }, 'write_file: lib/x.c: a .c file is not a source of the Library: it takes .v, .sv, .vh, .vhd, .vhdl, schematics, state diagrams, ASM charts, Petri nets, truth tables and circuits');
  await ok('write_file', { project: 'up', path: 'pic/x.c', text: 'int x;\n' });
  // a file put there by hand: refused by add_to_project, said by project_info, left as it is
  fs.writeFileSync(path.join(P.projectDir('up'), 'pic', 'stray.vhd'), 'entity stray is end;\n');
  await fails('add_to_project', { project: 'up', path: 'pic/stray.vhd' }, `add_to_project: pic/stray.vhd: a .vhd file is not a source of a PIC24: ${PIC24}`);
  const info = await ok('project_info', { project: 'up' });
  const w = `WARNING: pic/stray.vhd: a .vhd file is not a source of a PIC24: ${PIC24} (left as it is: move it, or remove it from the project)`;
  assert.deepEqual(info.text.split('\n').filter(l => /^WARNING/.test(l)), [w]);
  assert.deepEqual(info.data.misplaced, [w]);
  assert.ok((await P.fileTree('up')).includes('pic/stray.vhd'));
});

test('#7863 a micro:bit takes no drawing (no code of it is made): new_source and write_file refuse a state diagram alike; an STM32 takes one (#7842)', async () => {
  await ok('new_project', { name: 'mb', board: 'microbit-v2' });
  // (the old code made it: new_source let every drawing into a microcontroller)
  await fails('new_source', { project: 'mb', type: 'fsm', name: 'seq' }, 'new_source: microbit/seq.fsm.json: a state diagram is not a source of an nRF52 (micro:bit): it takes .py, .txt and .csv');
  await fails('write_file', { project: 'mb', path: 'microbit/seq.fsm.json', text: '{}' }, 'write_file: microbit/seq.fsm.json: a state diagram is not a source of an nRF52 (micro:bit): it takes .py, .txt and .csv');
  assert.doesNotMatch((await ok('project_info', { project: 'mb' })).text, /WARNING/);
  await ok('new_project_from_example', { name: 'nu', example: 'blinky-nucleo' });
  assert.equal((await ok('new_source', { project: 'nu', type: 'fsm', name: 'seq' })).text.split('\n')[1], 'nucleo/seq.c generated from nucleo/seq.fsm.json');
  await fails('write_file', { project: 'nu', path: 'nucleo/x.py', text: 'x = 1\n' }, 'write_file: nucleo/x.py: a .py file is not a source of an STM32: it takes .c, .h, .s, .S, .hex, state diagrams, ASM charts, Petri nets and truth tables');
  assert.doesNotMatch((await ok('project_info', { project: 'nu' })).text, /WARNING/);
});

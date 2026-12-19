// The MCP server and a register map (#5288, #2674): new_source regmap (the map and its HDL file, the slave), the map
// edited through write_file as its editor saves it (its HDL file made again: the I²C slave at its address), its Check
// (check_drawing: no problems, then an overlap, exact), its header (related_view's header, written where the editor's Header button
// writes it, #8948;
// its refusals: not a map, a map in error), Check Syntax of its HDL clean.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { readRegmap, writeRegmap } from '../core/regmap.js';
import { regmapHeader } from '../core/regmap-c.js';


let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-regmap-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const read = (f) => fs.readFileSync(path.join(tmp, 'ws', 'rm', f), 'utf8');

test('#5288 MCP: a register map made, edited through write_file, checked, its HDL in sync, its header written', async () => {
  await ok('new_project', { name: 'rm' });
  const n = await ok('new_source', { project: 'rm', type: 'regmap', name: 'pwm_regs' });
  assert.equal(n.text, 'Created Register Map \'xc3s250e/src/pwm_regs.regs.json\'.\nxc3s250e/src/pwm_regs.vhd generated from xc3s250e/src/pwm_regs.regs.json');
  assert.match(read('xc3s250e/src/pwm_regs.vhd'), /^entity pwm_regs is$/m);
  // edited as its editor saves it: I²C at 0x21, a second register
  const m = readRegmap(read('xc3s250e/src/pwm_regs.regs.json')).regmap;
  const edited = { ...m, bus: 'i2c', address: 0x21, registers: [...m.registers, { name: 'count', addr: 1, width: 16, access: 'ro' }] };
  await ok('write_file', { project: 'rm', path: 'xc3s250e/src/pwm_regs.regs.json', text: writeRegmap(edited) });
  assert.match(read('xc3s250e/src/pwm_regs.vhd'), /-- Bus {9}: I2C at the address 0x21:/);
  assert.match(read('xc3s250e/src/pwm_regs.vhd'), /count +: in +STD_LOGIC_VECTOR \(15 downto 0\)/);
  assert.deepEqual((await ok('check_drawing', { project: 'rm', file: 'xc3s250e/src/pwm_regs.regs.json' })).text, 'Process "Check Register Map" of pwm_regs.regs.json completed successfully.');
  assert.match((await ok('check_syntax', { project: 'rm', top: 'pwm_regs' })).text, /^Process "Check Syntax" of <pwm_regs> completed successfully \(\d+ signals, \d+ process(es)?\)\.$/);
  // its header (related_view's), written where the editor's Header button writes it, with its message (#8948: a project of
  // one FPGA, no microcontroller's folder: firmware/)
  const h = await ok('related_view', { project: 'rm', path: 'xc3s250e/src/pwm_regs.regs.json', view: 'header' });
  const code = regmapHeader(readRegmap(read('xc3s250e/src/pwm_regs.regs.json')).regmap).code;
  assert.deepEqual([h.data.name, h.data.file, h.data.view], ['pwm_regs.h', 'firmware/pwm_regs.h', 'header']);
  assert.equal(h.data.text, code);
  assert.equal(h.text, `Wrote firmware/pwm_regs.h, the header of pwm_regs.regs.json.\n${code}`);
  assert.equal(read('firmware/pwm_regs.h'), code);
  // an overlap: check_drawing's error; no header then
  await ok('write_file', { project: 'rm', path: 'xc3s250e/src/pwm_regs.regs.json', text: writeRegmap({ ...edited, registers: [...edited.registers, { name: 'mode', addr: 2, width: 8 }] }) });
  const c = await ok('check_drawing', { project: 'rm', file: 'xc3s250e/src/pwm_regs.regs.json' });
  assert.deepEqual([c.text.split('\n'), c.data.ok], [['ERROR: mode and count both at address 2', 'Process "Check Register Map" of pwm_regs.regs.json failed (1 error(s), 0 warning(s)).'], false]);
  const refused = async (args, text) => { const r = await call('related_view', { project: 'rm', view: 'header', ...args }); assert.deepEqual([r.isError, r.text], [true, `related_view: ${text}`]); };
  await refused({ path: 'xc3s250e/src/pwm_regs.regs.json' }, 'pwm_regs.regs.json: mode and count both at address 2: no header written');
  await refused({ path: 'xc3s250e/src/pwm_regs.vhd' }, 'xc3s250e/src/pwm_regs.vhd: a register map (.regs.json) has a header');
});

// #8948: related_view header writes the header where the editor's Header button writes it (core/regmap-header.js): a bench's
// microcontroller's folder (regs-avr: uno/), an AXI4-Lite map's Zynq node's ps/ (regs-zynq: zybo/ps/), its file written
test('#8948 related_view header: written in the bench\'s microcontroller\'s folder, a Zynq node\'s ps/', async () => {
  for (const [ex, map, file, said] of [['regs-avr', 'fpga/pwm_regs.regs.json', 'uno/pwm_regs.h', 'pwm_regs.regs.json'], ['regs-zynq', 'zybo/cnt_regs.regs.json', 'zybo/ps/cnt_regs.h', 'cnt_regs.regs.json']]) {
    await ok('new_project_from_example', { name: ex, example: ex });
    const h = await ok('related_view', { project: ex, path: map, view: 'header' });
    const code = regmapHeader(readRegmap(fs.readFileSync(path.join(tmp, 'ws', ex, map), 'utf8')).regmap).code;
    assert.equal(h.text, `Wrote ${file}, the header of ${said}.\n${code}`);
    assert.deepEqual([h.data.file, h.data.name], [file, file.split('/').pop()]);
    assert.equal(fs.readFileSync(path.join(tmp, 'ws', ex, file), 'utf8'), code);
  }
});

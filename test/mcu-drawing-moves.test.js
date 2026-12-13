// A microcontroller's drawing moved (#7803, core/moved-code.js; Move to ▸, a row dragged, Move to Library, the MCP's
// move_module): over the kinds of devices (a PIC24's C, an AVR's C, a Pico's MicroPython) and of drawings (a state
// diagram, an ASM chart, a Petri net, a Boolean algebra), each moved to the FPGA, back, to the bench, back, to the
// Library: its code made from it in its node removed, its HDL or its code made where it goes (none on the bench, #8219),
// said; nothing left behind.
// A Zynq's drawing (an FPGA's module) to the bench and back. The bench's warnings its own, none of the moves.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcu-drawing-moves-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const ROOT = path.join(import.meta.dirname, '..');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r.text; };
// a drawing of the examples', named `name`, no file of its own yet
const drawing = (src, name) => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', src), 'utf8')); delete d.generatedFile; return JSON.stringify({ ...d, name }, null, 2); };

// (each board's bench's own warnings: the Uno's 5 V into the FPGA, the example's)
const UNO_5V = "WARNING: serial: uno's D1, a 5 V output, drives fpga's rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards";
const BOARDS = [['uart-fpga-pic24', 'pic', 'c', 'C', []], ['uart-avr', 'uno', 'c', 'C', [UNO_5V]], ['uart-fpga-pico', 'pico', 'py', 'MicroPython', []]];
const DRAWINGS = [['fsm', 'traffic-fpga/src/traffic.fsm.json'], ['asm', 'blinky-fpga/src/speed_ctrl.asm.json'], ['pn', 'lock-fpga/src/alarm.pn.json'], ['bool', 'lock-fpga/src/digit_ok.bool.json']];

for (const [example, mcu, ext, language, warnings] of BOARDS) {
  test(`#7803 ${example}: ${mcu}'s drawings of every kind moved to the FPGA, the bench, the Library and back; their code made where they go`, async () => {
    const pj = example.replace(/-/g, '');
    await ok('new_project_from_example', { name: pj, example });
    for (const [kind, src] of DRAWINGS) {
      const m = `m_${kind}`, d = `${m}.${kind}.json`, code = `${mcu}/${m}.${ext}`;
      const move = (to) => ok('move_module', { project: pj, module: m, to });
      const files = async () => (await P.fileTree(pj)).filter((f) => f.split('/').pop().startsWith(`${m}.`)).sort();
      const w = await ok('write_file', { project: pj, path: `${mcu}/${d}`, text: drawing(src, m) });
      assert.deepEqual(w.split('\n').slice(1), [`${code} generated from ${mcu}/${d}`], kind);
      // (to the FPGA: its C or its Python removed, its VHDL made there)
      assert.equal(await move('fpga'), `Move to fpga: ${m} (${mcu}/${d} → fpga/${d}); ${code} removed; fpga/${m}.vhd generated from fpga/${d}.`);
      assert.deepEqual(await files(), [`fpga/${d}`, `fpga/${m}.vhd`]);
      assert.equal(JSON.parse(await P.readFile(pj, `fpga/${d}`)).generatedFile, `fpga/${m}.vhd`);
      // (back: its code again, the VHDL gone)
      const back = (from) => `Move to ${mcu}: ${m} (${from}/${m}.vhd → ${mcu}/${m}.vhd, ${from}/${d} → ${mcu}/${d}); ${mcu}/${d}: its node's language is ${language}: its file is now ${code} (${mcu}/${m}.vhd removed).`;
      assert.equal(await move(mcu), back('fpga'));
      assert.deepEqual(await files(), [code, `${mcu}/${d}`].sort());
      // (to the bench, the root's src/: no HDL file, a module of the bench having none, #8219; back)
      assert.equal(await move('bench'), `Move to the bench: ${m} (${mcu}/${d} → src/${d}); ${code} removed.`);
      assert.deepEqual(await files(), [`src/${d}`]);
      assert.equal(await move(mcu), `Move to ${mcu}: ${m} (src/${d} → ${mcu}/${d}); ${code} generated from ${mcu}/${d}.`);
      assert.deepEqual(await files(), [code, `${mcu}/${d}`].sort());
      // (to the Library: its VHDL in lib/, the microcontroller listing it)
      assert.equal(await move('lib'), `Move to Library: ${m} (${mcu}/${d} → lib/${d}); ${mcu} lists it in its Modules; ${code} removed; lib/${m}.vhd generated from lib/${d}.`);
      assert.deepEqual(await files(), [`lib/${d}`, `lib/${m}.vhd`]);
    }
    // (the bench checked: its own warnings alone, none of the moves)
    const check = await ok('check_drawing', { project: pj, file: 'bench.circ.json' });
    assert.deepEqual(check.split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), warnings);
  });
}

test('#7803 #8219 a Zynq\'s drawing (an FPGA\'s module) to the bench and back: its HDL file removed on the bench, made again in the FPGA', async () => {
  await ok('new_project_from_example', { name: 'zq', example: 'regs-zynq' });
  const w = await ok('write_file', { project: 'zq', path: 'zybo/m_fsm.fsm.json', text: drawing('traffic-fpga/src/traffic.fsm.json', 'm_fsm') });
  assert.deepEqual(w.split('\n').slice(1), ['zybo/m_fsm.vhd generated from zybo/m_fsm.fsm.json']);
  assert.equal(await ok('move_module', { project: 'zq', module: 'm_fsm', to: 'bench' }), 'Move to the bench: m_fsm (zybo/m_fsm.fsm.json → src/m_fsm.fsm.json); zybo/m_fsm.vhd removed: the bench has no HDL.');
  assert.deepEqual((await P.fileTree('zq')).filter((f) => f.includes('m_fsm')).sort(), ['src/m_fsm.fsm.json']);
  assert.equal(JSON.parse(await P.readFile('zq', 'src/m_fsm.fsm.json')).generatedFile, undefined);
  assert.equal(await ok('move_module', { project: 'zq', module: 'm_fsm', to: 'zybo' }), 'Move to zybo: m_fsm (src/m_fsm.fsm.json → zybo/m_fsm.fsm.json); zybo/m_fsm.vhd generated from zybo/m_fsm.fsm.json.');
  assert.deepEqual((await P.fileTree('zq')).filter((f) => f.includes('m_fsm')).sort(), ['zybo/m_fsm.fsm.json', 'zybo/m_fsm.vhd']);
});

test('#8219 a drawing of the bench (no HDL file) moved to the FPGA: its HDL file made there, said; a copy of one given to the FPGA, its HDL made with it', async () => {
  await ok('new_project_from_example', { name: 'bf', example: 'uart-fpga-pic24' });
  const w = await ok('write_file', { project: 'bf', path: 'src/m_fsm.fsm.json', text: drawing('traffic-fpga/src/traffic.fsm.json', 'm_fsm') });
  assert.deepEqual(w.split('\n').slice(1), []);
  const files = async () => (await P.fileTree('bf')).filter((f) => f.includes('m_fsm')).sort();
  assert.deepEqual(await files(), ['src/m_fsm.fsm.json']);
  assert.equal(await ok('move_module', { project: 'bf', module: 'm_fsm', to: 'fpga' }), 'Move to fpga: m_fsm (src/m_fsm.fsm.json → fpga/m_fsm.fsm.json); fpga/m_fsm.vhd generated from fpga/m_fsm.fsm.json.');
  assert.deepEqual(await files(), ['fpga/m_fsm.fsm.json', 'fpga/m_fsm.vhd']);
  assert.equal(JSON.parse(await P.readFile('bf', 'fpga/m_fsm.fsm.json')).generatedFile, 'fpga/m_fsm.vhd');
  // (a copy of a bench's drawing given to the FPGA: its HDL file made with it)
  await ok('write_file', { project: 'bf', path: 'src/n_fsm.fsm.json', text: drawing('traffic-fpga/src/traffic.fsm.json', 'n_fsm') });
  assert.equal(await ok('copy_module', { project: 'bf', module: 'n_fsm', to: 'fpga', as: 'duplicate' }), 'Move to fpga: n_fsm copied into fpga as n_fsm_fpga (fpga/n_fsm_fpga.fsm.json); the bench keeps n_fsm.');
  assert.deepEqual((await P.fileTree('bf')).filter((f) => f.includes('n_fsm')).sort(), ['fpga/n_fsm_fpga.fsm.json', 'fpga/n_fsm_fpga.vhd', 'src/n_fsm.fsm.json']);
});

// A drawing's new HDL or code is never made over a file already in the project, its name in another case included
// (core/drawing-sync.js: src/big.vhd for a drawing whose module is BIG, one file to a case-insensitive disk, macOS's and
// Windows'): said, in VHDL, Verilog, SystemVerilog and C; a drawing put in another language too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, P, D;
before(async () => { tmp = await scratchEnv('silinx-hdl-taken-'); P = await import('../server/projects.js'); D = await import('../core/drawing-sync.js'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MODEL = { version: 1, name: 'BIG', lang: 'vhdl', clock: 'clk', inputs: [{ name: 'go' }], outputs: [{ name: 'on1' }], initial: 's0',
  states: [{ id: 's0', name: 'IDLE', x: 100, y: 100, outputs: {} }, { id: 's1', name: 'RUN', x: 300, y: 100, outputs: { on1: '1' } }], transitions: [{ id: 't1', from: 's0', to: 's1', cond: 'go' }] };
const TEXT = '-- another file\n';
let n = 0;
// a project with `file` (its text TEXT) and the drawing BIG.fsm.json next to it; its folder's reader
async function project(template, file, model) {
  const name = `taken${++n}`;
  await P.createProject({ name, template });
  const at = f => path.join(P.projectDir(name), f), drawing = `${path.posix.dirname(file)}/BIG.fsm.json`;
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), TEXT);
  fs.writeFileSync(at(drawing), JSON.stringify({ ...MODEL, ...model }));
  return { name, drawing, read: f => fs.readFileSync(at(f), 'utf8') };
}

test('a drawing with no HDL yet, a file of its HDL\'s name in another case there: not replaced, said', async () => {
  for (const [template, file, model, said] of [
    ['traffic-fpga', 'basys2/src/big.vhd', {}, /^WARNING: basys2\/src\/BIG\.fsm\.json has no HDL file: basys2\/src\/BIG\.vhd exists already and holds something else\./],
    ['traffic-fpga', 'basys2/src/big.v', { lang: 'verilog' }, /^WARNING: basys2\/src\/BIG\.fsm\.json has no HDL file: basys2\/src\/BIG\.v exists already and holds something else\./],
    ['traffic-fpga', 'basys2/src/big.sv', { lang: 'verilog', verilogStandard: 'sv' }, /^WARNING: basys2\/src\/BIG\.fsm\.json has no HDL file: basys2\/src\/BIG\.sv exists already and holds something else\./],
    ['uart-avr', 'uno/big.c', {}, /^WARNING: uno\/BIG\.fsm\.json has no C file: uno\/BIG\.c exists already$/],
  ]) {
    const p = await project(template, file, model), r = await D.adoptDrawing(P, p.name, p.drawing, { deleted: true });
    assert.equal(r.written, null, file);
    assert.equal(r.messages.length, 1);
    assert.match(r.messages[0], said);
    assert.equal(p.read(file), TEXT);
  }
});

test('a drawing put in another language, a file of its new HDL\'s name in another case there: neither file touched, said', async () => {
  const p = await project('traffic-fpga', 'basys2/src/other.txt', {});
  assert.equal((await D.adoptDrawing(P, p.name, p.drawing)).written, 'basys2/src/BIG.vhd');
  const hdl = p.read('basys2/src/BIG.vhd'), at = f => path.join(P.projectDir(p.name), f);
  fs.writeFileSync(at('basys2/src/big.v'), TEXT);
  fs.writeFileSync(at(p.drawing), JSON.stringify({ ...JSON.parse(p.read(p.drawing)), lang: 'verilog' }));
  const r = await D.syncDrawing(P, p.name, p.drawing);
  assert.deepEqual(r.messages, ['WARNING: the HDL of basys2/src/BIG.fsm.json is not made in Verilog: basys2/src/BIG.v exists already']);
  assert.deepEqual([r.written, r.removed, p.read('basys2/src/big.v'), p.read('basys2/src/BIG.vhd')], [null, null, TEXT, hdl]);
});

test('no such file: the drawing\'s HDL is made as before', async () => {
  const p = await project('traffic-fpga', 'basys2/src/bigger.vhd', {});
  const r = await D.adoptDrawing(P, p.name, p.drawing);
  assert.equal(r.written, 'basys2/src/BIG.vhd');
  assert.equal(p.read('basys2/src/bigger.vhd'), TEXT);
});

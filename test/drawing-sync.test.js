// A drawing's HDL file kept in sync with it on the server (#2674, server/drawing-sync.js). The reference: the HDL files
// of the repository's drawings, written by the interface's editors; made again on the server, each is the same, byte
// for byte (nothing written). Then a change, a drawing with errors (stale), the drawings in a language and back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratchEnv } from './server-helpers.js';
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
import { drawingBefore6820 } from './drawing-before-6820.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-drawing-sync-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const D = await import('../server/drawing-sync.js');
const read = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');

// the examples and test designs with a drawing linked to its HDL file
const linked = ['examples', 'test-designs'].flatMap(dir => fs.readdirSync(path.join(ROOT, dir)).filter(n => fs.existsSync(path.join(ROOT, dir, n, 'silinx.json'))))
  .filter(n => [P.EXAMPLES_DIR, P.TEST_DESIGNS_DIR].some(d => fs.existsSync(path.join(d, n)) && JSON.stringify(fs.readdirSync(path.join(d, n), { recursive: true })).match(/\.(sch|asm|fsm|tt|bool|pn)\.json"/)));

test('the repository\'s drawings: their HDL made again is the interface\'s, byte for byte', async () => {
  let checked = 0;
  for (const n of linked) {
    await P.createProject({ name: `c_${n}`, template: n });
    for (const f of (await P.fileTree(`c_${n}`)).filter(f => /\.(sch|asm|fsm|tt|bool|pn)\.json$/.test(f))) {
      const r = await D.syncDrawing(P, `c_${n}`, f);
      if (!r) continue;
      assert.deepEqual(r, { target: r.target, written: null, removed: null, stale: null, messages: [] }, `${n}/${f}`);
      checked++;
    }
    assert.deepEqual(await D.staleDrawings(P, `c_${n}`), [], n);
  }
  // (blinky's ASM chart, gates' schematic, traffic's state diagram and truth table at least)
  assert.ok(checked >= 4, `${checked} drawings`);
});

test('syncDrawing: a change written into the HDL file; a drawing with errors leaves it, stale; not a drawing', async () => {
  await P.createProject({ name: 'tr', template: 'traffic-fpga' });
  const tt = JSON.parse(read('tr', 'basys2/src/lamps.bool.json'));
  const before = read('tr', 'basys2/src/lamps.vhd');
  tt.table.car_g = `10${tt.table.car_g.slice(2)}`;
  await P.writeFile('tr', 'basys2/src/lamps.bool.json', JSON.stringify(tt, null, 2));
  assert.deepEqual(await D.syncDrawing(P, 'tr', 'basys2/src/lamps.bool.json'), { target: 'basys2/src/lamps.vhd', written: 'basys2/src/lamps.vhd', removed: null, stale: null, messages: ['basys2/src/lamps.vhd updated from basys2/src/lamps.bool.json'] });
  assert.notEqual(read('tr', 'basys2/src/lamps.vhd'), before);
  const fsm = JSON.parse(read('tr', 'basys2/src/traffic.fsm.json'));
  fsm.transitions[0].to = 's99';
  await P.writeFile('tr', 'basys2/src/traffic.fsm.json', JSON.stringify(fsm, null, 2));
  const hdl = read('tr', 'basys2/src/traffic.vhd');
  const why = 'A transition starts or ends at a state that does not exist';
  assert.deepEqual(await D.syncDrawing(P, 'tr', 'basys2/src/traffic.fsm.json'), { target: 'basys2/src/traffic.vhd', written: null, removed: null, stale: why, messages: [`WARNING: basys2/src/traffic.vhd not updated: basys2/src/traffic.fsm.json has errors: ${why}`] });
  assert.equal(read('tr', 'basys2/src/traffic.vhd'), hdl);
  assert.deepEqual(await D.staleDrawings(P, 'tr'), [{ target: 'basys2/src/traffic.vhd', from: 'basys2/src/traffic.fsm.json', why: `it has errors: ${why}` }]);
  assert.equal(await D.syncDrawing(P, 'tr', 'basys2/src/top.vhd'), null);
  assert.equal(await D.syncDrawing(P, 'tr', 'basys2/constraints/traffic.ucf'), null);
});

test('drawingsInLanguage / setSourceLanguage: the drawings in Verilog, their HDL files with them; one of its own kept', async () => {
  await P.createProject({ name: 'tl', template: 'traffic-fpga' });
  assert.equal(await D.drawingLanguage(P, 'tl', 'basys2/src/traffic.fsm.json'), 'vhdl');
  // ('vhdl': VHDL-93, as before #6147; the example's VHDL-2008, #6841: the drawing put in it, its HDL the same, no process)
  const own = await D.setSourceLanguage(P, 'tl', 'basys2/src/lamps.bool.json', 'vhdl');
  assert.deepEqual(own, { changed: true, language: 'vhdl', id: 'vhdl-93', messages: [] });
  assert.deepEqual((await P.readProject('tl')).sourceLanguage, { 'basys2/src/lamps.bool.json': 'vhdl-93' });
  await P.updateProject('tl', p => ({ ...p, preferredLanguage: 'verilog' }));
  const r = await D.drawingsInLanguage(P, 'tl', 'verilog');
  assert.deepEqual(r, { changed: ['basys2/src/traffic.fsm.json'], messages: ['basys2/src/traffic.fsm.json: its HDL is now in Verilog, basys2/src/traffic.v (basys2/src/traffic.vhd removed)'] });
  assert.ok(!fs.existsSync(path.join(P.projectDir('tl'), 'basys2/src/traffic.vhd')));
  assert.equal(JSON.parse(read('tl', 'basys2/src/traffic.fsm.json')).generatedFile, 'basys2/src/traffic.v');
  assert.match(read('tl', 'basys2/src/traffic.v'), /^\s*module traffic/m);
  // its own back to the project's: Verilog now
  const back = await D.setSourceLanguage(P, 'tl', 'basys2/src/lamps.bool.json', '');
  assert.deepEqual(back, { changed: true, language: 'verilog', id: 'verilog', messages: ['basys2/src/lamps.bool.json: its HDL is now in Verilog, basys2/src/lamps.v (basys2/src/lamps.vhd removed)'] });
  assert.equal((await P.readProject('tl')).sourceLanguage, undefined);
});

test('#6272 drawingsInLanguage / setSourceLanguage with the interface\'s hooks: its editor saved first, given the drawing in its language, its HDL made by the interface\'s sync', async () => {
  await P.createProject({ name: 'tlh', template: 'traffic-fpga' });
  const calls = [];
  const hooks = {
    before: async f => { calls.push(['before', f]); },
    written: async (f, m, text) => { calls.push(['written', f, m.lang ?? 'vhdl', JSON.parse(text).generatedFile, text === read('tlh', f)]); },
    sync: async f => { calls.push(['sync', f]); return D.syncDrawing(P, 'tlh', f); },
  };
  await P.updateProject('tlh', p => ({ ...p, preferredLanguage: 'verilog' }));
  const r = await D.drawingsInLanguage(P, 'tlh', 'verilog', { only: f => f.endsWith('traffic.fsm.json'), ...hooks });
  assert.deepEqual(r, { changed: ['basys2/src/traffic.fsm.json'], messages: ['basys2/src/traffic.fsm.json: its HDL is now in Verilog, basys2/src/traffic.v (basys2/src/traffic.vhd removed)'] });
  assert.deepEqual(calls, [['before', 'basys2/src/traffic.fsm.json'], ['written', 'basys2/src/traffic.fsm.json', 'verilog', 'basys2/src/traffic.vhd', true], ['sync', 'basys2/src/traffic.fsm.json']]);
  // (one in its language already: saved first, nothing written nor made)
  calls.length = 0;
  assert.deepEqual(await D.drawingsInLanguage(P, 'tlh', 'verilog', { only: f => f.endsWith('traffic.fsm.json'), ...hooks }), { changed: [], messages: [] });
  assert.deepEqual(calls, [['before', 'basys2/src/traffic.fsm.json']]);
  // Source Properties' choice through them too
  calls.length = 0;
  const own = await D.setSourceLanguage(P, 'tlh', 'basys2/src/lamps.bool.json', 'verilog', hooks);
  assert.deepEqual([own.changed, own.id, calls.map(c => c[0])], [true, 'verilog', ['before', 'written', 'sync']]);
});

test('adoptDrawing: a drawing whose HDL file is in the way says why, a design project\'s naming its module (#4693)', async () => {
  const same = { kind: 'same', path: 'src/m.sch.json', module: 'm', target: 'src/m.vhd', file: 'src/m.vhd' };
  const other = { kind: 'other', path: 'src/m.sch.json', module: 'm', target: 'src/m.vhd', file: 'src/m.vhd', free: 'src/m_sch.vhd' };
  const drawn = { ...same, kind: 'drawn', other: 'src/n.sch.json' };
  assert.deepEqual([same, other, drawn].map(c => D.clashWarning(c)), [
    'WARNING: src/m.sch.json has no HDL file: src/m.vhd exists already and defines its module m. Generate HDL File… (its right-click menu in the Design pane), or the drawing written with "generatedFile": "src/m.vhd", replaces src/m.vhd with the HDL generated from it.',
    'WARNING: src/m.sch.json has no HDL file: src/m.vhd exists already and holds something else. Generate HDL File… (its right-click menu in the Design pane) writes its HDL to src/m_sch.vhd.',
    'WARNING: src/m.sch.json has no HDL file: its module m is the module of src/n.sch.json (src/m.vhd). Rename one of them.',
  ]);
  assert.deepEqual([same, other, drawn].map(c => D.clashWarning(c, true)), [
    'WARNING: src/m.sch.json: Not made: another file of the project folder defines its module m. Make Module… (right-click), or the drawing written with "generatedFile": "src/m.vhd", replaces it with the drawing\'s.',
    'WARNING: src/m.sch.json: Not made: another file of the project folder has its name. Make Module… (right-click) makes it under another name.',
    'WARNING: src/m.sch.json: Not made: its module m is the module of src/n.sch.json. Rename one of them.',
  ]);
  // on a project: the HDL file left as it was, the drawing not linked
  await P.createProject({ name: 'clash' });
  const hand = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity maj is\n  port (a, b, c : in std_logic; f : out std_logic);\nend maj;\narchitecture rtl of maj is\nbegin\n  f <= a;\nend rtl;\n';
  await P.writeFile('clash', 'xc3s250e/src/maj.vhd', hand);
  await P.updateProject('clash', pj => ({ ...pj, files: [...pj.files, { path: 'xc3s250e/src/maj.vhd', lang: 'vhdl', role: 'design' }] }));
  await P.writeFile('clash', 'xc3s250e/src/maj.bool.json', JSON.stringify({ version: 1, name: 'maj', inputs: ['a', 'b', 'c'], outputs: ['f'], table: { f: '00010111' }, exprs: {}, notes: '', form: 'sop', lang: 'vhdl' }));
  const r = await D.adoptDrawing(P, 'clash', 'xc3s250e/src/maj.bool.json');
  assert.deepEqual({ ...r, messages: r.messages.length }, { target: null, written: null, removed: null, stale: null, clash: { kind: 'same', path: 'xc3s250e/src/maj.bool.json', module: 'maj', target: 'xc3s250e/src/maj.vhd', file: 'xc3s250e/src/maj.vhd' }, messages: 1 });
  assert.equal(read('clash', 'xc3s250e/src/maj.vhd'), hand);
  assert.equal(JSON.parse(read('clash', 'xc3s250e/src/maj.bool.json')).generatedFile, undefined);
});

// #5764: a drawing whose generatedFile is not there (written or imported with it, its HDL file never made, or deleted) is
// one without it, as the interface's (#231): its HDL file made, saying which file it had; one whose file is still in the
// project folder but removed from the project: not replaced, said, as the interface says it; one linked: syncDrawing's
test('#5764 adoptDrawing: a drawing whose generatedFile is missing gets its HDL file, said; removed from the project: said', async () => {
  await P.createProject({ name: 'lost' });
  const table = (name, extra = {}) => JSON.stringify({ version: 1, name, inputs: ['a', 'b', 'c'], outputs: ['f'], table: { f: '00010111' }, exprs: {}, notes: '', form: 'sop', lang: 'vhdl', ...extra });
  await P.writeFile('lost', 'xc3s250e/src/maj.bool.json', table('maj', { generatedFile: 'xc3s250e/src/maj.vhd' }));
  assert.deepEqual(await D.syncDrawing(P, 'lost', 'xc3s250e/src/maj.bool.json'), null);
  assert.deepEqual(await D.adoptDrawing(P, 'lost', 'xc3s250e/src/maj.bool.json'), { target: 'xc3s250e/src/maj.vhd', written: 'xc3s250e/src/maj.vhd', removed: null, stale: null, messages: ['xc3s250e/src/maj.vhd generated from xc3s250e/src/maj.bool.json (its HDL file xc3s250e/src/maj.vhd is no longer in the project folder)'] });
  assert.match(read('lost', 'xc3s250e/src/maj.vhd'), /f <= \(b and c\) or \(a and c\) or \(a and b\);/);
  assert.ok((await P.readProject('lost')).files.some(f => f.path === 'xc3s250e/src/maj.vhd'));
  // linked now: adoptDrawing leaves it to syncDrawing
  assert.equal(await D.adoptDrawing(P, 'lost', 'xc3s250e/src/maj.bool.json'), null);
  // a generatedFile of another name: the HDL file its module's, the old name said
  await P.writeFile('lost', 'xc3s250e/src/min.bool.json', table('min', { generatedFile: 'xc3s250e/src/old_min.vhd' }));
  assert.deepEqual((await D.adoptDrawing(P, 'lost', 'xc3s250e/src/min.bool.json')).messages, ['xc3s250e/src/min.vhd generated from xc3s250e/src/min.bool.json (its HDL file xc3s250e/src/old_min.vhd is no longer in the project folder)']);
  assert.equal(JSON.parse(read('lost', 'xc3s250e/src/min.bool.json')).generatedFile, 'xc3s250e/src/min.vhd');
  // its HDL file removed from the project, still in its folder: left as it is, said as the interface says it
  await P.updateProject('lost', pj => ({ ...pj, files: pj.files.filter(f => f.path !== 'xc3s250e/src/maj.vhd') }));
  const hdl = read('lost', 'xc3s250e/src/maj.vhd');
  const r = await D.adoptDrawing(P, 'lost', 'xc3s250e/src/maj.bool.json');
  assert.deepEqual(r, { target: null, written: null, removed: null, stale: null, clash: { kind: 'removed', path: 'xc3s250e/src/maj.bool.json', module: 'maj', target: 'xc3s250e/src/maj.vhd', file: 'xc3s250e/src/maj.vhd' },
    messages: ['WARNING: xc3s250e/src/maj.bool.json has no HDL file: its HDL file xc3s250e/src/maj.vhd was removed from the project (it is still in the project folder). Generate HDL File… (its right-click menu in the Design pane) makes it again from xc3s250e/src/maj.bool.json; Add to Project (Files) brings it back as it is.'] });
  assert.equal(read('lost', 'xc3s250e/src/maj.vhd'), hdl);
  assert.equal(D.clashWarning(r.clash, true), 'WARNING: xc3s250e/src/maj.bool.json: Not made: its module was removed from the project. Make Module… (right-click) makes it again from the drawing.');
  // a drawing with errors: no HDL file, saying why (#5799)
  await P.writeFile('lost', 'xc3s250e/src/bad.bool.json', table('bad', { generatedFile: 'xc3s250e/src/bad.vhd', outputs: [] , table: {} }));
  assert.deepEqual(await D.adoptDrawing(P, 'lost', 'xc3s250e/src/bad.bool.json'), { target: null, written: null, removed: null, stale: 'a truth table has at least 1 output',
    messages: ['WARNING: xc3s250e/src/bad.bool.json has no HDL file yet: it has errors: a truth table has at least 1 output'] });
  assert.ok(!(await P.fileTree('lost')).includes('xc3s250e/src/bad.vhd'));
});

test('#6836 checkDrawings: a VHDL-2008 project\'s drawings from before #6820 put in VHDL-2008, process(all); its VHDL-93 one, its Verilog one kept', async () => {
  // (a project made VHDL-2008 before #6820: its standard, its drawings' models without it, their HDL with lists)
  const before6820 = async name => {
    await P.createProject({ name, template: 'traffic-fpga' });
    for (const [d, h] of [['basys2/src/traffic.fsm.json', 'basys2/src/traffic.vhd'], ['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd']]) {
      const b = await drawingBefore6820(d, read(name, d));
      fs.writeFileSync(path.join(P.projectDir(name), d), b.drawing);
      fs.writeFileSync(path.join(P.projectDir(name), h), b.hdl);
    }
  };
  await before6820('tl08');
  const lists = t => t.split('\n').filter(l => /\bprocess\s*\(/.test(l) && !/^\s*--/.test(l)).map(l => l.replace(/^.*?process\s*/, '').trim());
  assert.ok(!lists(read('tl08', 'basys2/src/traffic.vhd')).includes('(all)'));
  const r = await D.checkDrawings(P, 'tl08');
  assert.deepEqual(r.messages, ['basys2/src/traffic.fsm.json is in VHDL-2008, its project\'s: its HDL made in it (process(all))', 'basys2/src/traffic.vhd updated from basys2/src/traffic.fsm.json']);
  assert.deepEqual(r.written, ['basys2/src/lamps.bool.json', 'basys2/src/traffic.fsm.json', 'basys2/src/traffic.vhd']);
  assert.equal(JSON.parse(read('tl08', 'basys2/src/traffic.fsm.json')).vhdlStandard, '2008');
  assert.deepEqual(lists(read('tl08', 'basys2/src/traffic.vhd')).filter(l => l === '(all)').length, 2);
  // (the Boolean equations have no process: in VHDL-2008, nothing said, their HDL the same; a second check: nothing)
  assert.equal(JSON.parse(read('tl08', 'basys2/src/lamps.bool.json')).vhdlStandard, '2008');
  assert.deepEqual(await D.checkDrawings(P, 'tl08'), { results: [], written: [], messages: [] });
  // one of its own in VHDL-93 kept; the project in VHDL-93 with a drawing of its own in VHDL-2008: that one
  await before6820('tl93');
  await P.updateProject('tl93', p => { delete p.vhdlStandard; return { ...p, sourceLanguage: { 'basys2/src/traffic.fsm.json': 'vhdl-2008' } }; });
  assert.deepEqual((await D.checkDrawings(P, 'tl93')).messages, ['basys2/src/traffic.fsm.json is in VHDL-2008, its own: its HDL made in it (process(all))', 'basys2/src/traffic.vhd updated from basys2/src/traffic.fsm.json']);
  await P.updateProject('tl08', p => ({ ...p, sourceLanguage: { 'basys2/src/traffic.fsm.json': 'vhdl-93' } }));
  const t = read('tl08', 'basys2/src/traffic.fsm.json');
  fs.writeFileSync(path.join(P.projectDir('tl08'), 'basys2/src/traffic.fsm.json'), JSON.stringify({ ...JSON.parse(t), vhdlStandard: undefined }, null, 2));
  assert.ok(!(await D.checkDrawings(P, 'tl08')).messages.some(m => /is in VHDL-2008/.test(m)));
  // a Verilog project with a legacy 'vhdl' drawing of its own: VHDL-93 (the project's standard), kept
  await before6820('tlv');
  await P.updateProject('tlv', p => { delete p.vhdlStandard; return { ...p, preferredLanguage: 'verilog', sourceLanguage: { 'basys2/src/traffic.fsm.json': 'vhdl' } }; });
  assert.deepEqual((await D.checkDrawings(P, 'tlv')).results, []);
});

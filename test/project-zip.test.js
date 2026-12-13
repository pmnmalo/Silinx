// A whole project as a zip, out and in (#2674, server/project-zip.js: out of server/xise-routes.js's export.zip and
// import-zip routes, which call it): the two kinds of export of the examples (a schematic as an ISE schematic, a C
// source as its HDL), an import of each, and an import's error through the caller's bad().
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { escRegExp } from '../core/escape.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-project-zip-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { exportProjectZip, importProjectEntries, sourcesOf } = await import('../server/project-zip.js');
const { gateEntries, gateZip } = await import('../core/import-gate.js');
const { readZip } = await import('../core/zip.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
const names = async zip => (await readZip(zip, NODE_CODEC)).map(e => e.path).sort();

test('exportProjectZip: a Xilinx ISE project (the schematic as an ISE schematic), a Silinx one as it is', async () => {
  await P.createProject({ name: 'gates', template: 'gates-fpga' });
  const x = await exportProjectZip(P, 'gates');
  assert.equal(x.file, 'gates.zip');
  assert.deepEqual(x.warnings, []);
  const xn = await names(x.zip);
  assert.ok(xn.includes('gates.xise') && xn.some(n => /\.sch$/.test(n)), xn.join());
  assert.ok(!xn.includes('silinx.json') && !xn.includes('basys2/src/gates.sch.json'));
  const s = await exportProjectZip(P, 'gates', 'silinx');
  assert.equal(s.file, 'gates-silinx.zip');
  assert.deepEqual(await names(s.zip), ['basys2/constraints/gates.ucf', 'basys2/sim/tb_gates.vhd', 'basys2/src/gates.sch.json', 'basys2/src/gates.vhd', 'bench.circ.json', 'silinx.json']);
  assert.deepEqual(Object.keys(await sourcesOf(P, 'gates', await P.readProject('gates'))).sort(), ['basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd']);
});

test('exportProjectZip: a C source goes out as its HDL', async () => {
  await P.createProject({ name: 'fir', template: 'fir' });
  const n = await names((await exportProjectZip(P, 'fir')).zip);
  assert.ok(n.includes('fir.xise') && n.some(f => /\.c\.vhd$/.test(f)) && !n.some(f => /\.c$/.test(f)), n.join());
});

// #6567: what test/ise/xise-interop.test.js expects of lock-fpga's round trip, without ISE: its C and C++ sources go out
// as their HDL only (#2320), which the import takes back as design sources of their own, the C left behind
test('#6567 exportProjectZip: lock-fpga\'s HLS sources as their HDL; imported back, that HDL a design source, no C', async () => {
  await P.createProject({ name: 'lock', template: 'lock-fpga' });
  const project = await P.readProject('lock');
  const x = await exportProjectZip(P, 'lock');
  // (the export's notes: the schematic's blocks that are the project's own modules, as the ISE test expects them; the
  // synchroniser's schematic, its 4-bit FD not a symbol of the Xilinx library's, #8042)
  assert.deepEqual(x.warnings, [...['digit_ok', 'lock', 'alarm', 'timer'].map(m => `basys2/src/control.sch: '${m}': project module — ISE uses its HDL source and the ${m}.sym symbol (or regenerate it with Create Schematic Symbol)`),
    'basys2/src/sync.sch: ISE symbols not in the Xilinx library: xl_fd_i0_w4 — add the returned HDL (.vhd) and .sym files to the ISE project']);
  const n = await names(x.zip);
  assert.ok(n.includes('basys2/src/penalty.c.vhd') && n.includes('basys2/src/typed.cpp.vhd'), n.join());
  assert.ok(!n.includes('basys2/src/penalty.c') && !n.includes('basys2/src/typed.cpp'), n.join());
  const xml = Buffer.from((await readZip(x.zip, NODE_CODEC)).find(e => e.path === 'lock.xise').data).toString('utf8');
  for (const f of ['basys2/src/penalty.c.vhd', 'basys2/src/typed.cpp.vhd']) assert.match(xml, new RegExp(`<file xil_pn:name="${escRegExp(f)}" xil_pn:type="FILE_VHDL">`), f);
  const b = await importProjectEntries(P, 'lock_x', await gateZip(x.zip, NODE_CODEC), m => new Error(m));
  assert.deepEqual([b.project.top, b.missing, b.warnings], [project.top, [], []]);
  const list = files => files.map(f => `${f.path} ${f.lang} ${f.role}`).sort();
  // (the 4-bit FD's HDL, written by the export for ISE, back as a design source too)
  assert.deepEqual(list(b.project.files), list([...project.files, ...['basys2/src/penalty.c.vhd', 'basys2/src/typed.cpp.vhd', 'basys2/src/xl_fd_i0_w4.vhd'].map(p => ({ path: p, lang: 'vhdl', role: 'design' }))]));
  const tree = await P.fileTree('lock_x');
  assert.ok(!tree.includes('basys2/src/penalty.c') && !tree.includes('basys2/src/typed.cpp'), tree.join());
});

// #6870: XST does not parse VHDL-2008's process(all) (#6869): the ISE project's VHDL with its sensitivity lists written
// out, on the same lines, as the ISE build gives it to XST; the project's own files and the Silinx zip as they are
test('#6870 exportProjectZip: a VHDL-2008 project (traffic-fpga) goes to ISE with no process(all), its lists written out', async () => {
  await P.createProject({ name: 'traffic', template: 'traffic-fpga' });
  const own = await P.readFile('traffic', 'basys2/src/traffic.vhd');
  assert.match(own, /next_state_logic : process \(all\)/);
  const x = await exportProjectZip(P, 'traffic');
  assert.deepEqual(x.warnings, []);
  const text = f => Buffer.from(f.data).toString('utf8');
  const entries = await readZip(x.zip, NODE_CODEC);
  const vhdl = entries.filter(e => /\.vhdl?$/.test(e.path));
  assert.deepEqual(vhdl.filter(e => /process\s*\(\s*all\s*\)/i.test(text(e))).map(e => e.path), []);
  const t = text(entries.find(e => e.path === 'basys2/src/traffic.vhd'));
  assert.match(t, /next_state_logic : process \(state_reg, night, req, done\)/);
  assert.match(t, /output_logic : process \(state_reg\)/);
  assert.equal(t.split('\n').length, own.split('\n').length);
  // (the other VHDL files as they are: the project's own)
  for (const e of vhdl) if (e.path !== 'basys2/src/traffic.vhd') assert.equal(text(e), await P.readFile('traffic', e.path), e.path);
  assert.equal(await P.readFile('traffic', 'basys2/src/traffic.vhd'), own);
  const s = await readZip((await exportProjectZip(P, 'traffic', 'silinx')).zip, NODE_CODEC);
  assert.equal(text(s.find(e => e.path === 'basys2/src/traffic.vhd')), own);
});

test('importProjectEntries: the two exports back as projects; no project in the entries: bad()', async () => {
  const back = async (from, to, kind) => importProjectEntries(P, to, await gateZip((await exportProjectZip(P, from, kind)).zip, NODE_CODEC), m => new Error(m));
  const x = await back('gates', 'gates_x', 'xilinx');
  assert.deepEqual([x.project.top, x.project.simTop, x.missing, x.warnings], ['gates', 'tb_gates', [], []]);
  const s = await back('gates', 'gates_s', 'silinx');
  assert.deepEqual([s.project.top, s.project.board, s.missing, s.warnings], ['gates', 'basys2', [], []]);
  assert.ok(s.extra.includes('basys2/src/gates.sch.json'));
  await assert.rejects(importProjectEntries(P, 'none', gateEntries([{ path: 'a.txt', data: new Uint8Array(1) }]), m => Object.assign(new Error(m), { mine: true })),
    { mine: true, message: 'the zip contains no .xise (ISE project) and no silinx.json' });
  // entries that did not pass the import gate (#2830): refused
  await assert.rejects(importProjectEntries(P, 'none', [{ path: 'silinx.json', data: new Uint8Array(2) }], m => new Error(m)),
    { message: 'importProjectEntries: the entries must pass the import gate (core/import-gate.js)' });
});

// #4276 regression: a new project's constraints file, not written yet, is not listed in the .xise; imported back with
// no warning, its constraints file not written either; once written, listed and imported back with it
test('#4276 #7317 exportProjectZip: a constraints file not written yet left out of the .xise; imported back with no warnings, in its device\'s folder', async () => {
  await P.createProject({ name: 'fresh', board: 'basys2' });
  await P.writeFile('fresh', 'basys2/src/top.vhd', 'entity top is end;\narchitecture a of top is begin end;\n');
  await P.updateProject('fresh', pj => ({ ...pj, top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl', role: 'design' }] }));
  assert.equal((await P.readProject('fresh')).constraints, 'basys2/constraints/top.ucf');
  const xml = async () => Buffer.from((await readZip((await exportProjectZip(P, 'fresh')).zip, NODE_CODEC)).find(e => e.path === 'fresh.xise').data).toString('utf8');
  const back = async to => importProjectEntries(P, to, await gateZip((await exportProjectZip(P, 'fresh')).zip, NODE_CODEC), m => new Error(m));
  assert.doesNotMatch(await xml(), /FILE_UCF/);
  const b = await back('fresh_x');
  // (the project imported: a new project's constraints path, its file not written, as the one exported)
  assert.deepEqual([b.project.top, b.project.constraints, b.missing, b.warnings], ['top', 'basys2/constraints/top.ucf', [], []]);
  assert.ok(!(await P.fileTree('fresh_x')).includes('basys2/constraints/top.ucf'));
  await P.writeFile('fresh', 'basys2/constraints/top.ucf', 'NET "a" LOC = "B8";\n');
  assert.match(await xml(), /<file xil_pn:name="basys2\/constraints\/top\.ucf" xil_pn:type="FILE_UCF">/);
  const u = await back('fresh_u');
  assert.deepEqual([u.project.constraints, u.missing, u.warnings], ['basys2/constraints/top.ucf', [], []]);
});

// #4288 regression: a new project's Silinx zip (its constraints file not written yet, its path in silinx.json) imported
// back with no warning: the constraints path is not a file the project lists, not missing; in its device's folder too (#7308)
test('#4288 exportProjectZip silinx: a new project with no constraints file written imported back, nothing missing, no warnings', async () => {
  await P.createProject({ name: 'freshs', board: 'basys2' });
  await P.writeFile('freshs', 'basys2/src/top.vhd', 'entity top is end;\narchitecture a of top is begin end;\n');
  await P.updateProject('freshs', pj => ({ ...pj, top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl', role: 'design' }] }));
  // (#7308: its default constraints in its device's folder, not written yet)
  assert.equal((await P.readProject('freshs')).constraints, 'basys2/constraints/top.ucf');
  assert.ok(!(await P.fileTree('freshs')).includes('basys2/constraints/top.ucf'));
  const x = await exportProjectZip(P, 'freshs', 'silinx');
  assert.deepEqual(x.warnings, []);
  assert.deepEqual((await readZip(x.zip, NODE_CODEC)).map(e => e.path).sort(), ['basys2/src/top.vhd', 'bench.circ.json', 'silinx.json']);
  const b = await importProjectEntries(P, 'freshs_x', await gateZip(x.zip, NODE_CODEC), m => new Error(m));
  assert.deepEqual([b.project.top, b.project.constraints, b.missing, b.warnings], ['top', 'basys2/constraints/top.ucf', [], []]);
  assert.ok(!(await P.fileTree('freshs_x')).includes('basys2/constraints/top.ucf'));
  // (a listed file not in the zip is still missing)
  await P.updateProject('freshs', pj => ({ ...pj, files: [...pj.files, { path: 'basys2/src/gone.vhd', lang: 'vhdl', role: 'design' }] }));
  const g = await importProjectEntries(P, 'freshs_g', await gateZip((await exportProjectZip(P, 'freshs', 'silinx')).zip, NODE_CODEC), m => new Error(m));
  assert.deepEqual([g.missing, g.warnings], [['basys2/src/gone.vhd'], []]);
});

// #4356 regression: a constraints file not in the zip is missing, but the device's default (a new project's, not
// written yet, #4288): constraints/top.ucf on a Spartan-3E, constraints/top.pcf on an iCE40
test('#4356 importProjectEntries: a constraints file of its own not in the zip is missing; the device\'s default path is not', async () => {
  const S3E = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
  const ICE = { family: 'ice40', part: 'up5k', package: 'sg48', speed: '' };
  const enc = s => new TextEncoder().encode(s);
  let n = 0;
  const imp = async (pj, more = []) => importProjectEntries(P, `cons${n++}`, gateEntries([{ path: 'silinx.json', data: enc(JSON.stringify({ name: 'c', top: '', files: [], ...pj })) }, ...more]), m => new Error(m));
  for (const [pj, missing] of [
    [{ device: S3E, constraints: 'constraints/board.ucf' }, ['constraints/board.ucf']],
    [{ device: S3E, constraints: 'constraints/top.ucf' }, []],
    [{ device: S3E, constraints: 'constraints/top.pcf' }, ['constraints/top.pcf']],
    [{ device: ICE, constraints: 'constraints/top.pcf' }, []],
    [{ device: ICE, constraints: 'constraints/top.ucf' }, ['constraints/top.ucf']],
    // (in its device's folder, #7013, #7308)
    [{ device: S3E, constraints: 'basys2/constraints/top.ucf' }, []],
    [{ device: S3E, constraints: 'basys2/constraints/board.ucf' }, ['basys2/constraints/board.ucf']],
    [{ device: S3E, constraints: 'basys2/constraints/top.pcf' }, ['basys2/constraints/top.pcf']],
    [{ device: ICE, constraints: 'up5k/constraints/top.pcf' }, []],
    // (its top's, not written until its I/O Pin Planning is saved, #8302, #8347; another module's is missing)
    [{ device: S3E, top: 'counter', constraints: 'basys2/constraints/counter.ucf' }, []],
    [{ device: S3E, top: 'counter', constraints: 'basys2/constraints/other.ucf' }, ['basys2/constraints/other.ucf']],
    [{ device: S3E, top: 'counter', constraints: 'basys2/constraints/counter.pcf' }, ['basys2/constraints/counter.pcf']],
    [{ device: ICE, top: 'counter', constraints: 'up5k/constraints/counter.pcf' }, []],
  ]) {
    const r = await imp(pj);
    assert.deepEqual([r.project.constraints, r.missing, r.warnings], [pj.constraints, missing, []], JSON.stringify(pj));
  }
  // (in the zip: not missing; listed among the files too: named once)
  assert.deepEqual((await imp({ device: S3E, constraints: 'constraints/board.ucf' }, [{ path: 'constraints/board.ucf', data: enc('NET "a" LOC = "P11";\n') }])).missing, []);
  assert.deepEqual((await imp({ device: S3E, constraints: 'constraints/board.ucf', files: [{ path: 'constraints/board.ucf', lang: 'ucf', role: 'constraints' }] })).missing, ['constraints/board.ucf']);
});

// #4760: a listed file missing, a schematic not read: said in the export's warnings, not left out silently (an
// import's silinx.json that is not JSON: #4755's)
test('#4760 exportProjectZip: a file left out said, a schematic not read said', async () => {
  await P.createProject({ name: 'gz', template: 'gates-fpga' });
  await P.updateProject('gz', p => ({ ...p, files: [...p.files, { path: 'basys2/src/gone.vhd' }] }));
  fs.writeFileSync(`${P.projectDir('gz')}/basys2/src/broken.sch.json`, '{ not json');
  const x = await exportProjectZip(P, 'gz');
  assert.deepEqual(x.warnings, ['basys2/src/gone.vhd: not read (not found): left out of the export', 'basys2/src/broken.sch.json: not read (not JSON): no ISE schematic made of it']);
  assert.ok((await names(x.zip)).includes('gz.xise'));
});

// #5253 regression: a Silinx zip's sources were counted among its other files too ("3 source file(s), 3 other file(s)"
// for 3 files): its other files are those that are neither its sources nor its constraints, as an ISE import's
test('#5253 importProjectEntries: the other files are neither the sources nor the constraints, a Silinx zip\'s, a folder\'s and an ISE zip\'s', async () => {
  await P.createProject({ name: 'cnt5253', template: 'gates-fpga' });
  fs.writeFileSync(`${P.projectDir('cnt5253')}/notes.txt`, 'notes\n');
  const back = async (to, kind) => importProjectEntries(P, to, await gateZip((await exportProjectZip(P, 'cnt5253', kind)).zip, NODE_CODEC), m => new Error(m));
  const count = r => [r.project.files.map(f => f.path).sort(), r.project.constraints, r.extra.sort(), r.missing, r.warnings];
  assert.deepEqual(count(await back('cnt5253_s', 'silinx')), [['basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd'], 'basys2/constraints/gates.ucf', ['basys2/src/gates.sch.json', 'bench.circ.json', 'notes.txt'], [], []]);
  // (a project folder: its files as its zip's)
  const dir = P.projectDir('cnt5253');
  const folder = (await P.fileTree('cnt5253')).concat('silinx.json').map(p => ({ path: `cnt5253/${p}`, data: new Uint8Array(fs.readFileSync(`${dir}/${p}`)) }));
  assert.deepEqual(count(await importProjectEntries(P, 'cnt5253_f', gateEntries(folder), m => new Error(m))), [['basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd'], 'basys2/constraints/gates.ucf', ['basys2/src/gates.sch.json', 'bench.circ.json', 'notes.txt'], [], []]);
  // (an ISE zip: its schematic made a Silinx one again, its HDL a source; the ISE schematic copied as it is)
  assert.deepEqual(count(await back('cnt5253_x', 'xilinx')), [['basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd'], 'basys2/constraints/gates.ucf', ['basys2/src/gates.sch', 'notes.txt'], [], []]);
});

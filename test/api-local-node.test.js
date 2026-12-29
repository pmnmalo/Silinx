// An FPGA device of the bench implemented in the browser edition (#7984, web/js/api-local-device.js), its flow a stand-in
// (the Silinx toolchain in the page is the UI test's, test/ui/bench-fpga-browser): the project of #7984 (a Basys2 alone
// on the bench of a project that says it is a System) built as the local server builds it: its lines, its project (its
// module the top, its board's device, its constraints file, its folder's files alone), its outputs in build/nodes/<id>/,
// the record of what it was built from the local server's (server/bench-plan.js takeBuildRecord, the reference), its
// reports; a flow that fails: its ERROR line, no bitstream left, no record; a device with no constraints file: no pins,
// refused; the refusals (no such device, no System, one already running), the local server's messages.
// A Library drawing listed by a Verilog device (#7837): built in Verilog, its .v in place of the .vhd, as the local server does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { localNodeImplement, localNodeReports } from '../web/js/api-local-device.js';
import { benchConstraintsPaths, benchFpgaModel, benchFpgaNodes } from '../core/bench-fpga-build.js';
import { fpgaSources } from '../core/bench-plan.js';
import { loneBasys2System } from './bench-lone-system.mjs';
import { memStorage } from './fixtures/mem-storage.js';

globalThis.localStorage ??= memStorage();

let tmp, P;
before(async () => {
  tmp = await scratchEnv('silinx-api-local-node-');
  await writeConfig({ mode: 'silinx' });
  P = await import('../server/projects.js');
  await loneBasys2System(P, 'lone');
  await P.createProject({ name: 'ua', template: 'uart-avr' });
  await P.createProject({ name: 'solo', template: 'blinky-fpga', board: 'basys2' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// the project as the browser edition's store reads it: { json, files: { path: text } } (`drop`: paths left out)
async function load(name, drop = []) {
  const files = {};
  for (const f of (await P.fileTree(name)).filter((x) => !drop.includes(x))) files[f] = await P.readFile(name, f);
  return { json: await P.readProject(name), files };
}
const BIT = Uint8Array.from([0xff, 0xff, 0xaa, 0x99, 0x55, 0x66]);

// the implement of api-local's with its own jobs, build, writes and flow (`flow(o)`: the stand-in's result)
function setup({ flow = () => ({ ok: true }), drop = [] } = {}) {
  const jobs = new Map(), builds = new Map(), written = {}, runs = [];
  let seq = 0;
  const implement = localNodeImplement({
    load: (n) => load(n, drop), sources: (n) => P.readSources(n), addJob: (j) => { jobs.set(j.id, j); return j; }, jobId: () => `local-${++seq}`,
    buildOf: (n) => { if (!builds.has(n)) builds.set(n, { files: {}, report: null, view: null }); return builds.get(n); },
    writeFile: async (n, p, t) => { written[`${n}:${p}`] = t; }, reportsOf: (pj, r) => ({ generatedAt: 'T', top: pj.top, device: pj.device, ...r }),
    run: async (o) => {
      runs.push(o);
      await o.gate;
      o.onLine('Silinx toolchain: the stand-in\'s line');
      const r = await flow(o);
      if (r.ok) { o.onWrite(`build/${o.project.top}.bit`, BIT); o.onReport({ bit: { bytes: BIT.length } }); }
      return r;
    },
  });
  const done = async (id) => { const j = jobs.get(id); for (let t = Date.now(); j.status === 'running' && Date.now() - t < 10000;) await new Promise((r) => setTimeout(r, 5)); return j; };
  return { implement, jobs, builds, written, runs, done };
}

test('#7984 the project of #7984: its Basys2 built as the local server builds it, its bitstream in build/nodes/basys2/, its record the local server\'s', async () => {
  const s = setup();
  // (a bitstream of before: gone, a failure leaves none)
  s.builds.set('lone', { files: { 'build/nodes/basys2/build/old.bit': BIT }, report: null, view: null });
  const j = await s.done((await s.implement('lone', { node: 'basys2' })).job);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines, ['basys2: its module top on basys2 (250), its constraints basys2/constraints/top.ucf, built in build/nodes/basys2/.',
    'Silinx toolchain: the stand-in\'s line', 'basys2: done.']);
  assert.deepEqual(j.result, { nodes: ['basys2'] });
  // (its project: its module the top, its board's device, its constraints file, its folder's files alone)
  const { project, files } = s.runs[0];
  // (#11281: a run whose Check Syntax has not said the design's warnings, #11158: the flow says them)
  assert.equal(s.runs[0].checked, false);
  assert.deepEqual([project.top, project.board, project.device.part, project.device.package, project.constraints], ['top', 'basys2', 'xc3s250e', 'cp132', 'basys2/constraints/top.ucf']);
  assert.ok(project.files.length && project.files.every((f) => f.path.startsWith('basys2/')), project.files.map((f) => f.path).join(', '));
  assert.ok(Object.keys(files).every((f) => f.startsWith('basys2/')) && files['basys2/src/top.vhd'] && files['basys2/constraints/top.ucf'], Object.keys(files).join(', '));
  assert.ok(!('bench.circ.json' in files));
  assert.deepEqual(Object.keys(s.builds.get('lone').files), ['build/nodes/basys2/build/top.bit']);
  // (its record: the local server's for the same sources, its reference)
  const pj = await P.readProject('lone'), paths = await P.fileTree('lone'), texts = { 'bench.circ.json': await P.readFile('lone', 'bench.circ.json') };
  const m = benchFpgaModel(pj, 'lone', { files: paths, texts }).model;
  const node = benchFpgaNodes(pj, m, { files: paths, texts, constraints: Object.fromEntries(await Promise.all(benchConstraintsPaths(m, paths).map(async (f) => [f, await P.readFile('lone', f)]))) })[0];
  const { takeBuildRecord } = await import('../server/bench-plan.js');
  assert.deepEqual(Object.keys(s.written), ['lone:build/nodes/basys2/built-from.json']);
  assert.deepEqual(JSON.parse(s.written['lone:build/nodes/basys2/built-from.json']), JSON.parse(JSON.stringify(await takeBuildRecord('lone', node, fpgaSources(paths, 'basys2')))));
  // (its reports: this session's, with its node, module and folder)
  assert.deepEqual(await localNodeReports(s.builds.get('lone'), 'basys2', async () => null), { generatedAt: 'T', top: 'top', device: project.device, bit: { bytes: 6 }, node: 'basys2', module: 'top', dir: 'build/nodes/basys2/build' });
  assert.deepEqual(await localNodeReports(null, 'basys2', async () => '{"top":"top","summary":{}}'), { top: 'top', summary: {}, node: 'basys2', module: 'top', dir: 'build/nodes/basys2/build' });
  assert.deepEqual(await localNodeReports(null, 'basys2', async () => undefined), { available: false, node: 'basys2', module: null, dir: 'build/nodes/basys2/build' });
});

test('#7984 a flow that fails: its ERROR line, the job\'s error the local server\'s, no bitstream, no record', async () => {
  const s = setup({ flow: () => ({ ok: false, error: 'the design does not fit' }) });
  const j = await s.done((await s.implement('lone', { node: 'basys2', checked: true })).job);
  assert.equal(s.runs[0].checked, true);   // (said by its Check Syntax, #11281)
  assert.equal(j.status, 'error');
  assert.equal(j.error, 'the device(s) basys2 failed');
  assert.deepEqual(j.lines.slice(-1), ['ERROR: basys2: Silinx toolchain failed: the design does not fit']);
  assert.deepEqual(Object.keys(s.builds.get('lone').files), []);
  assert.deepEqual(s.written, {});
});

test('#10853 a workspace folder whose build of before cannot be removed: a WARNING line, as its bitstream stays there; none when it can', async () => {
  const { folderStore, removeOldOutputs } = await import('../web/js/project-store.js');
  const { fakeDirectory } = await import('./fixtures/fs-access-fake.js');
  const { failing } = await import('./fixtures/fs-access-failing.js');
  localStorage.setItem('silinx.lang', 'pt');   // (read as the dictionary loads)
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const root = fakeDirectory('ws'), store = folderStore(root), { json, files } = await load('lone'), bit = 'build/nodes/basys2/build/top.bit';
  await store.create('lone', json, files);
  const run = async () => {
    const jobs = [];
    const implement = localNodeImplement({ load: async () => ({ json, files }), sources: (n) => P.readSources(n), addJob: (j) => { jobs.push(j); return j; }, jobId: () => 'l1', buildOf: () => ({ files: {} }), folder: () => store,
      writeFile: async () => {}, reportsOf: (pj, r) => r, run: async () => ({ ok: false, error: 'no' }) });
    await implement('lone', { node: 'basys2', steps: ['synth'] });
    for (let k = Date.now(); jobs[0].status === 'running' && Date.now() - k < 10000;) await new Promise((r) => setTimeout(r, 5));
    return jobs[0].lines.filter((l) => /WARNING/.test(l));
  };
  await store.writeBuild('lone', bit, BIT);
  const undo = failing(root, 'removeEntry', (dir, name) => name === 'basys2');
  try { assert.deepEqual(await run(), ['WARNING: build/nodes/basys2, of the build before, was not removed from the workspace folder: NoModificationAllowedError']); } finally { undo(); }
  assert.ok(await store.readBinary('lone', bit), 'the bitstream of before is there');
  assert.deepEqual(await run(), []);
  assert.equal(await store.readBinary('lone', bit), null);
  // (a project's own outputs: each that stays, one that is not there never)
  await store.writeBuild('lone', 'build/top.bit', BIT);
  const said = [], undo2 = failing(root, 'removeEntry', (dir, name) => name === 'top.bit');
  try { await removeOldOutputs(store, 'lone', ['build/top.bit', 'build/top.bin'], (l) => said.push(l)); } finally { undo2(); }
  assert.deepEqual(said, ['WARNING: build/top.bit, of the build before, was not removed from the workspace folder: NoModificationAllowedError']);
  assert.equal(t(said[0].slice(9)), 'build/top.bit, da compilação anterior, não foi removido da pasta da área de trabalho: NoModificationAllowedError');
});

test('#9827 a flow that fails after a good one: the record of before emptied, so that no model it left is said up to date', async () => {
  const at = 'build/nodes/basys2/built-from.json';
  await P.writeFile('lone', at, '{"node":{},"sources":{}}\n');
  const files = { ...(await load('lone')).files, [at]: '{"node":{},"sources":{}}\n' }, json = await P.readProject('lone');
  const written = [], jobs = [];
  const implement = localNodeImplement({ load: async () => ({ json, files }), sources: (n) => P.readSources(n), addJob: (j) => { jobs.push(j); return j; }, jobId: () => 'l1', buildOf: () => ({ files: {} }),
    writeFile: async (n, p, t) => { written.push([p, t]); }, reportsOf: (pj, r) => r, run: async () => ({ ok: false, error: 'no' }) });
  await implement('lone', { node: 'basys2', steps: ['synth', 'postsynth'] });
  for (let t = Date.now(); jobs[0].status === 'running' && Date.now() - t < 10000;) await new Promise((r) => setTimeout(r, 5));
  assert.equal(jobs[0].status, 'error');
  assert.deepEqual(written, [[at, '{}\n']]);
  fs.rmSync(P.safeJoin(P.projectDir('lone'), 'build'), { recursive: true, force: true });
});

test('#7984 a System example\'s FPGA node: every one (*), its constraints file\'s; with none, one made from its pins', async () => {
  const s = setup();
  const j = await s.done((await s.implement('ua', { node: '*', steps: ['synth'] })).job);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.lines[0], 'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.');
  // (its record, a run to a netlist model or the synthesis alone too, #9827: its models out of date by it)
  assert.deepEqual(Object.keys(s.written), ['ua:build/nodes/fpga/built-from.json']);
  assert.deepEqual(Object.keys(JSON.parse(s.written['ua:build/nodes/fpga/built-from.json']).sources).filter((f) => /\.(vhd|ucf)$/.test(f)), fpgaSources(await P.fileTree('ua'), 'fpga').filter((f) => /\.(vhd|ucf)$/.test(f)));
  // (its constraints file gone: its pins none, run as a device alone's, its constraints made with no pin, #11281; Build All refuses it)
  const t = setup({ drop: ['fpga/uart.ucf'] });
  const k = await t.done((await t.implement('ua', { node: 'fpga' })).job);
  assert.deepEqual([k.status, k.error, k.lines], ['ok', null, k.lines]);
  assert.match(k.lines[0], /^fpga: its module uart on basys2 \(250\), its constraints fpga\.ucf from its pins, built in build\/nodes\/fpga\/\.$/);
  assert.deepEqual([t.runs.length, Object.keys(t.runs[0].files).includes('fpga.ucf'), /^NET/m.test(t.runs[0].files['fpga.ucf'])], [1, true, false]);
});

test('#7984 refused, the local server\'s messages: no such device, no System, one already running', async () => {
  const s = setup();
  await assert.rejects(s.implement('lone', { node: 'nope' }), { message: 'no FPGA \'nope\' on the bench of \'lone\' (basys2)' });
  await assert.rejects(s.implement('solo', { node: 'basys2' }), { message: 'the project \'solo\' has no device on its bench: implement its FPGA' });
  let open;
  const held = new Promise((r) => { open = r; });
  const w = setup({ flow: async () => { await held; return { ok: true }; } });
  const first = await w.implement('lone', { node: 'basys2' });
  await assert.rejects(w.implement('lone', { node: 'basys2' }), { message: `an implementation of 'lone' is already running (job ${first.job}); wait for it or cancel it` });
  open();
  assert.equal((await w.done(first.job)).status, 'ok');
});

test('#7837 a Library drawing listed by a Verilog device: built in Verilog, its .v in place of the .vhd, as the local server builds it; lib/ untouched', async () => {
  const { drawingInLanguage } = await import('../core/view-hdl.js');
  await P.createProject({ name: 'tw', template: 'uart-two-fpga' });
  const fsm = JSON.parse(fs.readFileSync(new URL('../test-designs/det1011/src/det1011.fsm.json', import.meta.url), 'utf8'));
  const vhd = drawingInLanguage('lib/det1011.fsm.json', JSON.stringify({ ...fsm, lang: 'verilog', generatedFile: 'lib/det1011.v' }), 'vhdl-93').hdl;
  await P.writeFile('tw', 'lib/det1011.fsm.json', JSON.stringify({ ...fsm, generatedFile: 'lib/det1011.vhd' }, null, 2));
  await P.writeFile('tw', 'lib/det1011.vhd', vhd);
  const bench = JSON.parse(await P.readFile('tw', 'bench.circ.json'));
  Object.assign(bench.parts.find((p) => p.id === 'F2'), { lang: 'verilog', modules: ['uart_rx', 'sevenseg', 'det1011'] });
  delete bench.parts.find((p) => p.id === 'F2').vhdlStandard;
  await P.writeFile('tw', 'bench.circ.json', JSON.stringify(bench, null, 1));
  const s = setup();
  const j = await s.done((await s.implement('tw', { node: 'receiver', steps: ['synth'] })).job);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(0, 2), ['receiver: its Library modules: lib/uart_rx.vhd, lib/sevenseg.vhd, lib/det1011.v',
    'receiver: det1011 (lib/det1011.fsm.json) made in Verilog, its language: lib/det1011.v in place of lib/det1011.vhd']);
  const { project, files } = s.runs[0];
  assert.match(files['lib/det1011.v'], /^module det1011/m);
  assert.ok(!('lib/det1011.vhd' in files));
  assert.deepEqual(project.files.filter((f) => f.path.startsWith('lib/')).map((f) => [f.path, f.lang]), [['lib/uart_rx.vhd', 'vhdl'], ['lib/sevenseg.vhd', 'vhdl'], ['lib/det1011.v', 'verilog']]);
  assert.equal(await P.readFile('tw', 'lib/det1011.vhd'), vhd);
});

test('#9245 a Zynq device with its PS\'s EMIO lines in the browser edition: built from Silinx\'s top, the lines\' pins in its build\'s constraints, as the local server builds it', async () => {
  await P.createProject({ name: 'zy', template: 'uart-zynq' });
  const bench = JSON.parse(await P.readFile('zy', 'bench.circ.json'));
  bench.parts.find((p) => p.id === 'F1').psEmio = { 0: 'led6_rgb[0]', 1: 'sw[3]' };
  await P.writeFile('zy', 'bench.circ.json', JSON.stringify(bench, null, 1));
  const s = setup(), j = await s.done((await s.implement('zy', { node: 'zybo' })).job);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.lines[1], "zybo: its PL's top leds_zynq (zybo/leds_zynq.vhd), written by Silinx: the PS7, its GPIO's EMIO 0 on led6_rgb[0], 1 on sw[3], and leds.");
  const { project, files } = s.runs[0], xdc = await P.readFile('zy', 'zybo/leds.xdc');
  assert.equal(project.top, 'leds_zynq');
  assert.ok(project.files.some((f) => f.path === 'zybo/leds_zynq.vhd') && /emio_0\s*:\s*out\s+STD_LOGIC/.test(files['zybo/leds_zynq.vhd']), files['zybo/leds_zynq.vhd']);
  assert.ok(files['zybo/leds.xdc'].startsWith(xdc));
  assert.deepEqual(files['zybo/leds.xdc'].slice(xdc.length).split('\n').filter((l) => /^set_property/.test(l)),
    ['set_property -dict { PACKAGE_PIN V16 IOSTANDARD LVCMOS33 } [get_ports {emio_0}]', 'set_property -dict { PACKAGE_PIN T16 IOSTANDARD LVCMOS33 } [get_ports {emio_1}]']);
  assert.ok('build/nodes/zybo/build/leds_zynq.bit' in s.builds.get('zy').files);
});

test('#9657 a Zynq device with no module of its own in the browser edition: Silinx\'s top alone, its constraints its lines\', the file left of its module not read', async () => {
  await P.createProject({ name: 'zn', template: 'uart-zynq' });
  const bench = JSON.parse(await P.readFile('zn', 'bench.circ.json')), p = bench.parts.find((x) => x.id === 'F1');
  delete p.module;
  p.psEmio = { 0: 'led[0]', 1: 'sw[0]' };
  await P.writeFile('zn', 'bench.circ.json', JSON.stringify(bench, null, 1));
  const s = setup(), j = await s.done((await s.implement('zn', { node: 'zybo' })).job);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(0, 2), ['zybo: no module of its own on zybo-z7 (20), its constraints zybo.xdc from its EMIO lines, built in build/nodes/zybo/.',
    "zybo: its PL's top zybo_zynq (zybo/zybo_zynq.vhd), written by Silinx: the PS7 and its GPIO's EMIO 0 on led[0], 1 on sw[0]; the device has no module of its own."]);
  const { project, files } = s.runs[0];
  assert.equal(project.top, 'zybo_zynq');
  assert.deepEqual(files['zybo.xdc'].split('\n').filter((l) => /^set_property/.test(l)),
    ['set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports {emio_0}]', 'set_property -dict { PACKAGE_PIN G15 IOSTANDARD LVCMOS33 } [get_ports {emio_1}]']);
  assert.ok('build/nodes/zybo/build/zybo_zynq.bit' in s.builds.get('zn').files);
});

test('#11288 a Library module used and not listed: listed on the bench, said, built with it, as the local server does', async () => {
  await P.createProject({ name: 'used', template: 'blinky-fpga', board: 'basys2' });
  await P.writeFile('used', 'lib/gate.v', 'module gate(input a, output y);\n  assign y = ~a;\nendmodule\n');
  await P.writeFile('used', 'basys2/src/top.v', 'module gtop(input a, output y);\n  gate u(.a(a), .y(y));\nendmodule\n');
  const pj = await P.readProject('used');
  await P.updateProject('used', (x) => ({ ...x, files: [...pj.files, { path: 'basys2/src/top.v', lang: 'verilog', role: 'design' }, ...(pj.files.some((f) => f.path === 'lib/gate.v') ? [] : [{ path: 'lib/gate.v', lang: 'verilog', role: 'design' }])] }));
  const bench = JSON.parse(await P.readFile('used', 'bench.circ.json')), fpga = bench.parts.find((p) => p.label === 'basys2');
  fpga.module = 'gtop';
  bench.parts.push({ id: 'A1', type: 'arduino-uno', x: 0, y: 300, label: 'uno' });
  await P.writeFile('used', 'bench.circ.json', JSON.stringify(bench, null, 2));
  const s = setup(), j = await s.done((await s.implement('used', { node: 'basys2' })).job);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(0, 2), ['basys2: gate (lib/gate.v) used and not in its Modules: added', 'basys2: its Library modules: lib/gate.v']);
  assert.ok(s.runs[0].files['lib/gate.v']);
  assert.deepEqual(JSON.parse(s.written['used:bench.circ.json']).parts.find((p) => p.label === 'basys2').modules, ['gate']);
});

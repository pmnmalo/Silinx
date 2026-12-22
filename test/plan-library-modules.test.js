// The Library modules a device lists in its build plan (#9572, core/bench-plan.js): their files are among its sources, and in its
// build's record. The plan of every kind of device: an FPGA's listed modules' files; the drawings of each processor whose program is
// compiled, and a micro:bit's; not an assembly program's, whose build makes none; a module it does not list, or its test
// bench, not. On the uart-avr example, its Basys2 and its Uno (a sketch) each listing one, on the local server and in the
// browser edition alike: up to date once built (the Uno was always out of date: "lib/traffic.fsm.json was removed since its
// last build"), and out of date, that device alone, after an edit of the module it lists (the Basys2 stayed up to date); another
// Library module edited, both as they were. No warnings but the build's own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { scratchEnv, waitJob, writeConfig } from './server-helpers.js';
import { buildRecord, fpgaBuildSources, listsLibrary, planLine, systemBuildPlan } from '../core/bench-plan.js';

let tmp, P, jobs, readBuildPlan, startSystemBuild, localBuildAll;
before(async () => {
  tmp = await scratchEnv('silinx-plan-library-');
  await writeConfig({ mode: 'silinx' });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ readBuildPlan } = await import('../server/bench-plan.js'));
  ({ startSystemBuild } = await import('../server/bench-build-all.js'));
  ({ localBuildAll } = await import('../web/js/api-local-build.js'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const LIB = ['lib/traffic.fsm.json', 'lib/traffic.vhd', 'lib/other.fsm.json', 'lib/other.vhd', 'lib/sim/tb_traffic.vhd'];
const MODULES = [{ name: 'traffic', file: 'lib/traffic.vhd' }, { name: 'other', file: 'lib/other.vhd' }, { name: 'tb_traffic', file: 'lib/sim/tb_traffic.vhd' }, { name: 'top', file: 'f/top.vhd' }];

test('#9572 the plan\'s sources: the Library modules each kind of device lists, no other', () => {
  const kinds = [[{ board: 'arduino-uno', lang: 'c' }, 'd/d.ino', 'avr-gcc'], [{ board: 'explorer-1632', lang: 'c' }, 'd/main.c', 'xc16'], [{ board: 'nucleo-f401re', lang: 'c' }, 'd/main.c', 'stm32'],
    [{ board: 'msp-exp430g2et', lang: 'c' }, 'd/main.c', 'msp430'], [{ board: 'pico', lang: 'c' }, 'd/main.c', 'rp2040'], [{ board: 'microbit-v2' }, 'd/main.py', 'microbit-hex']];
  for (const [n, file, build] of kinds) {
    const node = { id: 'd', kind: 'mcu', modules: ['Traffic', 'gone'], ...n }, files = [file, ...LIB];
    const [e] = systemBuildPlan({ nodes: [node] }, { files }).nodes;
    assert.deepEqual([e.build, e.sources], [build, [file, 'lib/traffic.fsm.json']], n.board);
    assert.deepEqual(systemBuildPlan({ nodes: [{ ...node, modules: undefined }] }, { files }).nodes[0].sources, [file], n.board);
  }
  const asm = systemBuildPlan({ nodes: [{ id: 'd', kind: 'mcu', board: 'arduino-uno', modules: ['traffic'] }] }, { files: ['d/d.asm', ...LIB] }).nodes[0];
  assert.deepEqual([asm.build, asm.sources], ['avr-asm', ['d/d.asm']]);
  const f = { id: 'f', kind: 'fpga', board: 'basys2', module: 'top', constraints: 'f/top.ucf', pins: { a: 'P11' }, modules: ['traffic', 'top'] }, files = ['f/top.vhd', 'f/top.ucf', ...LIB];
  assert.deepEqual(fpgaBuildSources(files, f, MODULES), ['f/top.ucf', 'f/top.vhd', 'lib/traffic.vhd']);
  assert.deepEqual([listsLibrary({ nodes: [f] }), listsLibrary({ nodes: [{ ...f, modules: [] }, { id: 'u', kind: 'mcu', modules: ['traffic'] }] }), listsLibrary(null)], [true, false, false]);
  // its state: built, the module edited, the module no longer listed
  const hashes = Object.fromEntries(files.map((x) => [x, 'h'])), bit = 'build/nodes/f/build/top.bit';
  const line = (node, h = hashes) => planLine(systemBuildPlan({ nodes: [node] }, { files, hashes: h, modules: MODULES, exists: [...files, bit], records: { f: buildRecord(f, fpgaBuildSources(files, f, MODULES), hashes) } }).nodes[0]).split(';')[0];
  assert.deepEqual([line(f), line(f, { ...hashes, 'lib/other.vhd': 'x' }), line(f, { ...hashes, 'lib/traffic.vhd': 'x' }), line({ ...f, modules: ['top'] }), line({ ...f, modules: ['traffic', 'other'] })],
    ['f: up to date', 'f: up to date', 'f: out of date (lib/traffic.vhd changed since its last build)', 'f: out of date (lib/traffic.vhd was removed since its last build)', 'f: out of date (lib/other.vhd is new since its last build)']);
});

const HDL = (name) => `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${name} is\n  port (a : in std_logic; y : out std_logic);\nend ${name};\n\narchitecture rtl of ${name} is\nbegin\n  y <= not a;\nend rtl;\n`;
const FSM = fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8');

test('#9572 a Basys2 and an Uno that list Library modules: up to date once built, out of date after an edit of their own, on the server and in the page', { timeout: 300000 }, async () => {
  const name = 'libs';
  await P.createProject({ name, template: 'uart-avr' });
  const put = (f, t) => P.writeFile(name, f, t);
  await put('uno/hello.ino', 'void setup() {}\nvoid loop() {}\n');
  await put('lib/inverter.vhd', HDL('inverter'));
  await put('lib/spare.vhd', HDL('spare'));
  await put('lib/traffic.fsm.json', JSON.stringify({ ...JSON.parse(FSM), generatedFile: null }));
  const bench = JSON.parse(await P.readFile(name, 'bench.circ.json')), part = (id) => bench.parts.find((p) => p.label === id);
  part('fpga').modules = ['inverter'];
  part('uno').modules = ['traffic'];
  await put('bench.circ.json', JSON.stringify(bench, null, 2));
  // the page on the same files, each build a stand-in that ends well
  const files = {}, build = {}, all = new Map();
  for (const f of await P.fileTree(name)) files[f] = await P.readFile(name, f);
  const json = await P.readProject(name);
  let seq = 0;
  const page = localBuildAll({
    device: { load: async () => ({ json, files }), sources: async () => (await P.readSources(name)).map((s) => ({ ...s, text: files[s.path] ?? s.text })), addJob: (j) => { all.set(j.id, j); return j; }, jobId: () => `local-${++seq}`,
      buildOf: () => ({ files: build }), writeFile: async (n, f, t) => { files[f] = t; }, reportsOf: (pj, r) => r, run: async (o) => { o.onWrite('build/uart.bit', new Uint8Array(4)); return { ok: true }; } },
    readFile: async (n, f) => files[f], writeFile: async (n, f, t) => { files[f] = t; }, buildFile: async (n, f) => build[f],
    tools: { avrGcc: async () => ({ buildSketch: async () => ({ ok: true, log: '', hex: ':00000001FF\n', size: 0 }) }) },
  });
  const states = async () => [await readBuildPlan(name), await page.buildPlan(name)].map((p) => p.nodes.map((e) => planLine(e).split(';')[0]));
  const both = (l) => [l, l];
  const s = await waitJob(jobs, (await startSystemBuild(name, { node: '*' })).id, { timeoutMs: 240000 });
  assert.equal(s.status, 'ok', s.lines.slice(-15).join('\n'));
  const j = all.get((await page.buildSystem(name, '*')).job);
  for (const t = Date.now(); j.status === 'running' && Date.now() - t < 20000;) await new Promise((r) => setTimeout(r, 5));
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.ok(j.lines.includes('fpga: its Library modules: lib/inverter.vhd') && s.lines.includes('fpga: its Library modules: lib/inverter.vhd'));
  for (const f of ['build/nodes/fpga/built-from.json', 'build/nodes/uno/firmware/built-from.json']) assert.deepEqual(JSON.parse(files[f]), JSON.parse(await P.readFile(name, f)), f);
  assert.deepEqual(await states(), both(['fpga: up to date', 'uno: up to date']));
  const edit = async (f, t) => { files[f] = t; await put(f, t); };
  await edit('lib/spare.vhd', `${HDL('spare')}-- edited\n`);
  assert.deepEqual(await states(), both(['fpga: up to date', 'uno: up to date']));
  await edit('lib/inverter.vhd', `${HDL('inverter')}-- edited\n`);
  assert.deepEqual(await states(), both(['fpga: out of date (lib/inverter.vhd changed since its last build)', 'uno: up to date']));
  await edit('lib/traffic.fsm.json', `${files['lib/traffic.fsm.json']}\n`);
  assert.deepEqual(await states(), both(['fpga: out of date (lib/inverter.vhd changed since its last build)', 'uno: out of date (lib/traffic.fsm.json changed since its last build)']));
});

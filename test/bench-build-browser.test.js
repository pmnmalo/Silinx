// The browser edition's build plan and Build All (#7988, web/js/api-local-build.js) against the local server's on the same
// projects: the same plan, order and lines, for a success, for a device that fails (the others go on) and once built (up to
// date); an edit marks its device alone; a device this browser cannot build (a micro:bit with no MicroPython firmware here, an
// FPGA of a family with no back end) said why, the others built; Stop while an FPGA and while a program is built: nothing of it
// written, no other started; two FPGAs one after another, never both; the refusals the local server's. The Silinx toolchain in
// the page is a stand-in here (its real run: test/ui/bench-build-browser). No warnings. The plan's image each family's
// bitstream (.bit, .bin, .fs, .rbf).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './ui/core-hooks.js';
import { scratchEnv, waitJob, writeConfig } from './server-helpers.js';
import { planLine, systemBuildPlan } from '../core/bench-plan.js';

process.env.SILINX_MICROBIT_CACHE ??= path.join(os.tmpdir(), 'silinx-microbit');
let tmp, P, jobs, readBuildPlan, startSystemBuild, localBuildAll, pageFlowRefusal;
before(async () => {
  tmp = await scratchEnv('silinx-build-browser-');
  await writeConfig({ mode: 'silinx' });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ readBuildPlan } = await import('../server/bench-plan.js'));
  ({ startSystemBuild } = await import('../server/bench-build-all.js'));
  ({ localBuildAll } = await import('../web/js/api-local-build.js'));
  ({ pageFlowRefusal } = await import('../web/js/api-local-device.js'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const BIT = Uint8Array.from([0xff, 0xff, 0xaa, 0x99]);
// the page's edition on the server's project `name` as it is now, its files its own from here on (`flow(o)`: the FPGA flow's result)
async function page(name, { flow = async () => ({ ok: true }), tools = {} } = {}) {
  const files = {};
  for (const f of await P.fileTree(name)) files[f] = await P.readFile(name, f);
  const json = await P.readProject(name), all = new Map(), build = { files: {} }, flows = { now: 0, most: 0, tops: [] };
  let seq = 0;
  const sources = async () => (await P.readSources(name)).map((s) => ({ ...s, text: files[s.path] ?? s.text }));
  const api = localBuildAll({
    device: { load: async () => ({ json, files }), sources, addJob: (j) => { all.set(j.id, j); return j; }, jobId: () => `local-${++seq}`, buildOf: () => build,
      writeFile: async (n, f, t) => { files[f] = t; }, reportsOf: (pj, r) => r,
      run: async (o) => {
        flows.most = Math.max(flows.most, ++flows.now); flows.tops.push(o.project.top);
        try {
          const r = await flow(o);
          if (r.ok) o.onWrite(`build/${o.project.top}.bit`, BIT);
          return r;
        } finally { flows.now--; }
      } },
    readFile: async (n, f) => { if (!(f in files)) throw new Error(`file '${f}' not found`); return files[f]; },
    writeFile: async (n, f, t) => { files[f] = t; },
    buildFile: async (n, f) => build.files[f],
    running: () => [...all.values()].find((j) => j.status === 'running') ?? null, tools,
  });
  const ended = async (id) => { const j = all.get(id); for (const t = Date.now(); j.status === 'running' && Date.now() - t < 60000;) await new Promise((r) => setTimeout(r, 2)); return j; };
  return { files, build, flows, jobs: all, api, ended, run: async (node = '*') => ended((await api.buildSystem(name, node)).job), lines: async () => (await api.buildPlan(name)).nodes.map(planLine) };
}
const serverRun = async (name) => waitJob(jobs, (await startSystemBuild(name, { node: '*' })).id, { timeoutMs: 300000 });
const serverLines = async (name) => (await readBuildPlan(name)).nodes.map(planLine);
// (the run's lines but the toolchain's own, between its device's first and `built`)
const own = (j) => j.lines.filter((l) => /^(Build|Memory|  |ERROR: |WARNING: |[a-z]\w*: )/.test(l) && !/^ {2}(Flash|RAM|Number of) /.test(l) && !/^WARNING:Silinx/.test(l));
const PLAN = 'Build plan (the FPGA devices first, then the microcontrollers):';
const FPGA = 'built by the Silinx toolchain to build/nodes/fpga/build/uart.bit, programmed over JTAG';
const UNO = 'assembled by Silinx\'s AVR assembler to uno/build/hello.hex, programmed by avrdude (arduino-cli upload)';
// a flow that ends only by Stop (`started`: once it runs)
function held() {
  let go;
  const started = new Promise((r) => { go = r; });
  return { started, flow: ({ signal }) => new Promise((ok, no) => { go(); signal.addEventListener('abort', () => no(Object.assign(new Error('cancelled by user'), { cancelled: true }))); }) };
}
const stop = (j) => { j.cancelled = true; j.cancel(); };

test('#7988 the page\'s plan and Build All are the local server\'s: the same order and lines, then up to date; an edit; a device that fails', { timeout: 300000 }, async () => {
  await P.createProject({ name: 'ua', template: 'uart-avr' });
  const w = await page('ua');
  assert.deepEqual(await w.lines(), [`fpga: not built (no build/nodes/fpga/build/uart.bit yet); ${FPGA}`, `uno: not built (no uno/build/hello.hex yet); ${UNO}`]);
  assert.deepEqual(await w.lines(), await serverLines('ua'));
  const [j, s] = [await w.run(), await serverRun('ua')];
  assert.deepEqual([j.status, s.status], ['ok', 'ok'], s.lines.join('\n'));
  assert.deepEqual(j.result, { built: ['fpga', 'uno'], failed: [], skipped: [] });
  assert.deepEqual(j.result, s.result);
  assert.deepEqual(own(j).slice(0, 5), [PLAN, `  fpga: not built (no build/nodes/fpga/build/uart.bit yet); ${FPGA}`, `  uno: not built (no uno/build/hello.hex yet); ${UNO}`,
    'fpga: building (not built).', 'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.']);
  assert.equal(j.lines.at(-1), 'Build: 2 device(s) built (fpga, uno), 0 failed, 0 left as they were.');
  assert.deepEqual(own(j), own(s));
  assert.deepEqual([j, s].map((x) => x.lines.filter((l) => /^(ERROR|WARNING)/.test(l))), [[], []], 'no warning');
  // (their firmware and their records alike)
  for (const f of ['uno/build/hello.hex', 'build/nodes/uno/firmware/built-from.json', 'build/nodes/fpga/built-from.json']) {
    assert.equal(w.files[f], fs.readFileSync(path.join(P.projectDir('ua'), f), 'utf8'), f);
  }
  // again: up to date, nothing built
  assert.deepEqual(await w.lines(), [`fpga: up to date; ${FPGA}`, `uno: up to date; ${UNO}`]);
  const [j2, s2] = [await w.run(), await serverRun('ua')];
  assert.deepEqual(j2.lines, [PLAN, `  fpga: up to date; ${FPGA}`, `  uno: up to date; ${UNO}`, 'Build: 0 device(s) built, 0 failed, 2 left as they were (fpga, uno).']);
  assert.deepEqual(j2.lines, s2.lines);
  assert.equal(w.flows.tops.length, 1);
  // the .asm broken: the uno alone out of date; its build fails, its .hex and its mark of before kept
  const bad = `${w.files['uno/hello.asm']}\n  bogus r1\n`, hex = w.files['uno/build/hello.hex'];
  w.files['uno/hello.asm'] = bad;
  await P.writeFile('ua', 'uno/hello.asm', bad);
  const stale = [`fpga: up to date; ${FPGA}`, `uno: out of date (uno/hello.asm changed since its last build); ${UNO}`];
  assert.deepEqual([await w.lines(), await serverLines('ua')], [stale, stale]);
  const [j3, s3] = [await w.run(), await serverRun('ua')];
  assert.deepEqual([j3.status, j3.error], ['error', 'the device(s) uno failed']);
  assert.deepEqual([s3.status, s3.error], [j3.status, j3.error]);
  assert.deepEqual(j3.lines, s3.lines);
  assert.equal(j3.lines.at(-1), 'ERROR: the device(s) uno failed');
  assert.equal(j3.lines.at(-2), 'Build: 0 device(s) built, 1 failed (uno), 1 left as they were (fpga).');
  assert.ok(j3.lines.some((l) => /^ERROR: .*uno\/hello\.asm/.test(l)), j3.lines.join('\n'));
  assert.equal(w.files['uno/build/hello.hex'], hex);
  assert.deepEqual([await w.lines(), await serverLines('ua')], [stale, stale]);
  // an FPGA that fails: said, the uno (mended) built after it, no bitstream left
  w.files['uno/hello.asm'] = bad.replace('bogus r1', 'nop');
  w.files['fpga/uart.vhd'] += '\n-- edited\n';
  const f = await page('ua', { flow: async () => ({ ok: false, error: 'the design does not fit' }) });
  Object.assign(f.files, w.files); Object.assign(f.build.files, w.build.files);
  const j4 = await f.run();
  assert.deepEqual([j4.status, j4.error], ['error', 'the device(s) fpga failed']);
  assert.deepEqual(own(j4).filter((l) => /^(ERROR|Build:|uno: b)/.test(l)), ['ERROR: fpga: Silinx toolchain failed: the design does not fit', 'uno: building (out of date).', 'uno: built, uno/build/hello.hex.',
    'Build: 1 device(s) built (uno), 1 failed (fpga), 0 left as they were.', 'ERROR: the device(s) fpga failed']);
  assert.deepEqual(await f.lines(), [`fpga: not built (no build/nodes/fpga/build/uart.bit yet); ${FPGA}`, `uno: up to date; ${UNO}`]);
});

test('#7988 a device this browser cannot build is said, with why, and the others go on; a micro:bit\'s .hex up to date once made', { timeout: 120000 }, async () => {
  await P.createProject({ name: 'mb', template: 'uart-avr' });
  const bench = JSON.parse(await P.readFile('mb', 'bench.circ.json'));
  bench.parts.push({ id: 'M1', type: 'microbit-v2', x: 700, y: 0, label: 'mb' });
  await P.writeFile('mb', 'bench.circ.json', JSON.stringify(bench, null, 2));
  await P.writeFile('mb', 'mb/main.py', 'from microbit import *\n\ndisplay.show("7")\n');
  const why = 'MicroPython\'s firmware for the micro:bit is the local server\'s (HTTP 404)';
  const w = await page('mb', { tools: { microbitFirmware: async () => { throw new Error(why); } } });
  const j = await w.run();
  assert.deepEqual([j.status, j.error], ['error', 'the device(s) mb failed'], j.lines.join('\n'));
  assert.ok(j.lines.includes(`ERROR: mb: mb: its .hex needs MicroPython's firmware: ${why}`), j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(-2), ['Build: 2 device(s) built (fpga, uno), 1 failed (mb), 0 left as they were.', 'ERROR: the device(s) mb failed']);
  // (the firmware there: made, its record kept)
  const { microbitFirmwareText } = await import('../server/microbit-firmware.js');
  const v = await page('mb', { tools: { microbitFirmware: microbitFirmwareText } });
  assert.equal((await v.run('mb')).status, 'ok');
  assert.match((await v.lines()).find((l) => l.startsWith('mb: ')), /^mb: up to date; made of its program/);
  v.files['mb/main.py'] += '# edited\n';
  assert.match((await v.lines()).find((l) => l.startsWith('mb: ')), /^mb: out of date \(mb\/main\.py changed since its last build\)/);
  // an FPGA of a family the page has no back end for: its refusal, the project's own flow's
  assert.equal(pageFlowRefusal({ part: 'xc3s200', package: 'ft256' }), 'the Silinx toolchain does not implement the XC3S200 (Spartan-3), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation');
  assert.match(pageFlowRefusal({ part: 'ep4ce22', package: 'f17' }), /^the EP4CE22 \(Cyclone IV E, an experimental family\) has no implementation flow yet/);
  assert.deepEqual([{ part: 'xc3s250e', package: 'cp132' }, { part: 'xc6slx16', package: 'csg324' }, { part: 'xc7a35t', package: 'cpg236' }, { part: 'up5k', package: 'sg48' }].map(pageFlowRefusal), [null, null, null, null]);
});

test('#7988 Stop: the device being built ends, nothing of it written, no other started; a second build refused meanwhile', async () => {
  const h = held(), w = await page('mb', { flow: h.flow }), before = Object.keys(w.files);
  const { job } = await w.api.buildSystem('mb', '*');
  await h.started;
  await assert.rejects(w.api.buildSystem('mb', '*'), { message: `a build of 'mb' is already running (job ${job}); wait for it or cancel it` });
  stop(w.jobs.get(job));
  const j = await w.ended(job);
  assert.deepEqual([j.status, j.error], ['error', 'cancelled by user']);
  assert.equal(own(j).at(-1), 'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.');
  assert.deepEqual([Object.keys(w.files), w.build.files], [before, {}]);
  assert.ok((await w.lines()).every((l) => /: not built /.test(l)), 'nothing built');
  // (while a sketch compiles: stopped at once, its .hex not written though its compiler ends later)
  await P.createProject({ name: 'sk', template: 'uart-avr' });
  await P.writeFile('sk', 'uno/hello.ino', 'void setup() {}\nvoid loop() {}\n');
  let compiling, end;
  const started = new Promise((r) => { compiling = r; });
  const s = await page('sk', { tools: { avrGcc: async () => ({ buildSketch: () => { compiling(); return new Promise((r) => { end = r; }); } }) } });
  const id = (await s.api.buildSystem('sk', 'uno')).job;
  await started;
  stop(s.jobs.get(id));
  assert.equal((await s.ended(id)).error, 'cancelled by user');
  end({ ok: false, log: '' });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(!('uno/build/hello.hex' in s.files));
});

test('#7988 two FPGAs: built one after another, never both at a time; the refusals the local server\'s', async () => {
  await P.createProject({ name: 'two', template: 'uart-two-fpga' });
  const w = await page('two', { flow: async () => { await new Promise((r) => setTimeout(r, 10)); return { ok: true }; } });
  assert.deepEqual(await w.lines(), await serverLines('two'));
  const j = await w.run();
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual([w.flows.tops.length, w.flows.most], [2, 1]);
  assert.deepEqual(j.result.built, (await readBuildPlan('two')).nodes.map((e) => e.id));
  await P.createProject({ name: 'solo', template: 'blinky-fpga', board: 'basys2' });
  const solo = await page('solo');
  for (const [name, node, edition] of [['two', 'nope', w], ['solo', '*', solo]]) {
    const said = await startSystemBuild(name, { node }).then(() => null, (e) => e.message);
    assert.ok(said);
    await assert.rejects(edition.api.buildSystem(name, node), { message: said });
  }
});

test('#9571 the plan\'s image is its family\'s bitstream: the iCE40\'s .bin, the Gowin\'s .fs, the Cyclone V\'s .rbf, the others\' .bit', () => {
  const image = (board) => systemBuildPlan({ nodes: [{ id: 'f', kind: 'fpga', board, module: 'top', pins: { led: 'P1' }, constraints: 'f/top.x' }] }, { files: ['f/top.v'] }).nodes[0].image;
  assert.deepEqual(['basys2', 'nexys3', 'basys3', 'ulx3s', 'gatemate-evb', 'icebreaker', 'tangnano9k', 'de10-nano'].map(image).map((f) => f.replace('build/nodes/f/build/', '')),
    ['top.bit', 'top.bit', 'top.bit', 'top.bit', 'top.bit', 'top.bin', 'top.fs', 'top.rbf']);
});

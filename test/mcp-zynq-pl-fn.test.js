// A Zynq device's function in the PL (#9246, step 2: its `psFn`, core/zynq-ps-map.js), with the MCP server: edit_circuit sets
// and removes it, refused with its reason; check_drawing describes it and says its problems; the build plan out of date once
// it changes; simulate runs it beside the regs-zynq example's register map, its terminal's text the program's all in the PS;
// its Implement builds counter_zynq with the function's module, in VHDL and in Verilog, no error, no warning, nothing
// written into the project; the browser edition's Implement given the same files.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import '../server/zynq-ps-spawn.js';
import { moveToPl } from '../core/zynq-partition.js';
import { builtTopName, psFnError, psFnProblems, psFnSummary } from '../core/zynq-ps-map.js';
import { systemBuildPlan, buildRecord } from '../core/bench-plan.js';
import { localNodeImplement } from '../web/js/api-local-device.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-zynq-pl-fn-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const BENCH = 'bench.circ.json';
const N = { id: 'zybo', kind: 'fpga', module: 'counter', board: 'zybo-z7', variant: '20', lang: 'vhdl', ps: 'zybo/ps/main.c' };
// (8 bits, no divider: its build a short one)
const PROGRAM = `#include <stdint.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
uint8_t gcd(uint8_t a, uint8_t b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }
int main(void) {
  UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14;
  *(volatile uint32_t *)0x43C00000u = 1;
  put('A' + gcd(48, 36)); put('A' + gcd(35, 14)); put('A' + gcd(255, 254)); put('\\n');
  return 0;
}
`;
/** regs-zynq as `name`, its program PROGRAM; `lang`: its gcd moved into the PL. */
async function project(name, lang = null) {
  await ok('new_project_from_example', { example: 'regs-zynq', name });
  const m = lang ? moveToPl(PROGRAM, 'gcd', { lang }) : null;
  assert.deepEqual(m?.errors ?? [], []);
  await rewrite(ok, { project: name, path: 'zybo/ps/main.c', text: m?.program ?? PROGRAM });
  if (!m) return;
  await ok('write_file', { project: name, path: 'zybo/gcd.c', text: m.hls });
  await set(name, { psFn: 'zybo/gcd.c' });
}
const part = (name) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), BENCH), 'utf8')).parts.find((p) => p.label === 'zybo');
const trySet = (name, fields) => call('edit_circuit', { project: name, path: BENCH, operations: [{ op: 'set', id: part(name).id, ...fields }] });
const set = async (name, fields) => { const r = await trySet(name, fields); assert.equal(r.isError, false, r.text); };

test('#9246 a device\'s function in the PL: its place, its problems, its summary, its bitstream\'s name', () => {
  assert.deepEqual(['zybo/gcd.c', 'zybo/src/gcd.c', 'b2/gcd.c', 'zybo/ps/gcd.c', 'zybo/gcd.v', 'zybo/2x.c'].map((p) => psFnError(p, 'zybo')), [null, null,
    'its PL function\'s source b2/gcd.c is not in zybo/', 'its PL function\'s source zybo/ps/gcd.c is in the PS\'s program\'s folder: the program would define the function twice',
    'its PL function\'s source zybo/gcd.v is not a .c named as its function (gcd.c)', 'its PL function\'s source zybo/2x.c is not a .c named as its function (gcd.c)']);
  const F = { ...N, psFn: 'zybo/gcd.c' };
  assert.deepEqual([psFnProblems(N), psFnProblems(F), psFnProblems(F, ['zybo/gcd.c'])], [[], [], []]);
  assert.deepEqual(psFnProblems({ ...F, board: 'basys2', variant: '250', ps: undefined }, ['zybo/a.c']), ['zybo: the board basys2 has no processing system (its PL function zybo/gcd.c)',
    'zybo: no PL function\'s source zybo/gcd.c in the project', 'zybo: its PL function zybo/gcd.c has no PS program to call it']);
  assert.deepEqual([psFnSummary(N), psFnSummary(F), psFnSummary({ ...F, psMap: 'zybo/m.regs.json' })], [null,
    'its PL built as counter_zynq: the PS7 and counter; its program\'s function gcd in the PL (zybo/gcd.c)', 'its program\'s function gcd in the PL (zybo/gcd.c)']);
  assert.deepEqual([builtTopName(N), builtTopName(F)], ['counter', 'counter_zynq']);
});

test('#9246 the build plan: the device out of date once its function in the PL changes', () => {
  const plan = (n, records) => systemBuildPlan({ nodes: [{ ...N, pins: { a: 'M14' }, interfaces: [], ...n }], links: [] }, { files: [], hashes: {}, records, exists: new Set(['build/nodes/zybo/build/counter_zynq.bit']), sketch: () => null }).nodes[0];
  const was = { zybo: buildRecord({ ...N, psFn: 'zybo/gcd.c' }, []) };
  assert.equal(plan({ psFn: 'zybo/gcd.c' }, was).state, 'up to date');
  const now = plan({ psFn: 'zybo/lcm.c' }, was);
  assert.deepEqual([now.state, now.reason], ['out of date', 'its PL function changed since its last build']);
});

test('#9246 edit_circuit sets the function and removes it, refused with its reason; check_drawing describes it, and says one missing', async () => {
  await project('e', 'vhdl');
  assert.equal(part('e').psFn, 'zybo/gcd.c');
  assert.match((await trySet('e', { psFn: 'zybo/ps/main.c' })).text, /zybo: its PL function's source zybo\/ps\/main\.c is in the PS's program's folder/);
  assert.equal(part('e').psFn, 'zybo/gcd.c', 'a refused edit changes nothing');
  const check = async () => { const c = await ok('check_drawing', { project: 'e', file: BENCH }); return { text: c.text, said: [c.data.errors.map((x) => x.message), c.data.warnings.map((x) => x.message)] }; };
  let c = await check();
  assert.deepEqual(c.said, [[], []]);
  assert.match(c.text, /and counter; its program's function gcd in the PL \(zybo\/gcd\.c\)/);
  await set('e', { psFn: 'zybo/lcm.c' });
  assert.deepEqual((await check()).said, [['zybo: no PL function\'s source zybo/lcm.c in the project'], []]);
  await set('e', { psFn: '' });
  assert.equal('psFn' in part('e'), false);
  c = await check();
  assert.deepEqual(c.said, [[], []]);
  assert.doesNotMatch(c.text, /in the PL/);
});

test('#9246 simulate: the function in the PL beside the register map, the terminal\'s text the program\'s all in the PS; no warning; a source of another function refused', async () => {
  const text = `${['A'.charCodeAt(0) + 12, 'A'.charCodeAt(0) + 7, 'A'.charCodeAt(0) + 1].map((c) => String.fromCharCode(c)).join('')}\n`;
  for (const [name, lang] of [['ps', null], ['pl', 'vhdl']]) {
    await project(name, lang);
    const s = await ok('simulate', { project: name, time_ns: 1e6 });
    assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { term: text }], name);
  }
  await rewrite(ok, { project: 'pl', path: 'zybo/gcd.c', text: 'int f(int a) { return a; }\n' });
  const r = await call('simulate', { project: 'pl', time_ns: 1e6 });
  assert.equal(r.isError, true);
  assert.match(r.text, /zybo: its PL function's source zybo\/gcd\.c: it defines no function gcd/);
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9246 the device's Implement in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: its top with the function's module, synthesized with no error and no warning; nothing written into the project`, { timeout: 600000 }, async () => {
    const name = `s_${lang}`, ext = lang === 'vhdl' ? 'vhd' : 'v';
    await project(name, lang);
    // (its language in the bench's file: edit_circuit refuses it with a PS's program in the folder, #9670)
    const at = path.join(P.projectDir(name), BENCH), bench = JSON.parse(fs.readFileSync(at, 'utf8'));
    bench.parts.find((p) => p.label === 'zybo').lang = lang;
    fs.writeFileSync(at, JSON.stringify(bench, null, 2));
    const before = await P.fileTree(name);
    const r = await ok('run_process', { project: name, process: 'synthesize', node: 'zybo' });
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
    assert.ok(r.text.includes(`zybo: its PL's top counter_zynq (zybo/counter_zynq.${ext}), written by Silinx: the PS7, its M_AXI_GP0 on the registers of zybo/cnt_regs.regs.json, its program's function gcd (zybo/gcd.c), and counter.`), r.text);
    const dir = path.join(P.projectDir(name), 'build/nodes/zybo/zybo');
    assert.match(fs.readFileSync(path.join(dir, `counter_zynq.${ext}`), 'utf8'), /func/);
    assert.match(fs.readFileSync(path.join(dir, `gcd_hls.${ext}`), 'utf8'), /gcd_core/);
    assert.deepEqual((await P.fileTree(name)).filter((f) => !f.startsWith('build/')), before.filter((f) => !f.startsWith('build/')));
  });
}

test('#9246 the browser edition\'s Implement: its flow given the top and the function\'s HDL, the same texts', async () => {
  await project('b', 'vhdl');
  const files = {};
  for (const f of await P.fileTree('b')) files[f] = await P.readFile('b', f);
  let run = null;
  const jobs = [];
  const implement = localNodeImplement({ load: async () => ({ json: await P.readProject('b'), files }), sources: () => P.readSources('b'), addJob: (j) => { jobs.push(j); return j; }, jobId: () => 'local-1',
    buildOf: () => ({ files: {}, report: null, view: null }), writeFile: async () => {}, reportsOf: (pj, r) => ({ ...r }), run: async (o) => { run = o; return { ok: false, error: 'the stand-in stops here' }; } });
  await implement('b', { node: 'zybo', steps: ['synthesize'] });
  for (let i = 0; i < 200 && !run; i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(run, JSON.stringify(jobs[0]?.log ?? jobs));
  const paths = ['zybo/gcd_hls.vhd', 'zybo/counter_zynq.vhd'];
  assert.deepEqual(run.project.files.map((f) => f.path).filter((p) => paths.includes(p)), paths);
  assert.equal(run.project.top, 'counter_zynq');
  assert.match(run.files[paths[0]], /entity gcd is/i);
  assert.match(run.files[paths[1]], /func : entity work\.gcd/);
});

// ---- a Zynq device alone on its project's bench (#9683): its function the project's own build's
/** `name`: project(name, lang)'s with no terminal, its register map kept or not. */
async function alone(name, lang, { map = false } = {}) {
  await project(name, lang);
  const at = path.join(P.projectDir(name), BENCH), b = JSON.parse(fs.readFileSync(at, 'utf8')), zybo = b.parts.find((p) => p.label === 'zybo');
  b.parts = b.parts.filter((p) => p.type !== 'terminal');
  delete b.cables;
  zybo.lang = lang;
  if (lang === 'verilog') delete zybo.vhdlStandard;
  if (!map) delete zybo.psMap;
  await P.writeFile(name, BENCH, JSON.stringify(b, null, 2));
}

test('#9246 a lone Zynq device with a function in the PL: read from its part, never written in silinx.json; its top\'s name; its problems, exact', async () => {
  const { builtTop, psTopped } = await import('../core/project-devices.js');
  await alone('l', 'vhdl');
  const pj = await P.readProject('l');
  assert.deepEqual([pj.psFn, pj.psMap, psTopped(pj), builtTop(pj)], ['zybo/gcd.c', undefined, true, 'counter_zynq']);
  await P.updateProject('l', (x) => ({ ...x, psFn: 'zybo/other.c' }));
  assert.equal('psFn' in JSON.parse(fs.readFileSync(path.join(P.projectDir('l'), 'silinx.json'), 'utf8')), false);
  assert.equal(part('l').psFn, 'zybo/gcd.c');
  const said = async () => { const c = await ok('check_drawing', { project: 'l', file: BENCH }); return [c.data.errors.map((x) => x.message), c.data.warnings.map((x) => x.message)]; };
  assert.deepEqual(await said(), [[], []]);
  await set('l', { psFn: 'zybo/lcm.c' });
  assert.deepEqual(await said(), [['zybo: no PL function\'s source zybo/lcm.c in the project'], []]);
  const { prepare } = await import('../server/lone-zynq.js');
  await assert.rejects(prepare({ log() {} }, 'l', await P.readProject('l'), ['synth']), { message: 'zybo: no PL function\'s source zybo/lcm.c in the project' });
  const { loneToolchainRefusal } = await import('../core/zynq-pl-build.js');
  assert.equal(loneToolchainRefusal(await P.readProject('l'), 'vivado'), 'the PL\'s top Silinx writes for a register map, a PL function or EMIO lines is built by the Silinx toolchain, for now, not by AMD Vivado');
});

test('#9246 a lone Zynq device\'s run: its function in the PL, no warning', async () => {
  await alone('lr', 'vhdl', { map: true });
  // (what it waits for told apart from the program all in the PS: its hardware never ends, said)
  await rewrite(ok, { project: 'lr', path: 'zybo/gcd.c', text: (await P.readFile('lr', 'zybo/gcd.c')).replace(/while \(a != b\)/, 'while (a == a)') });
  const s = await ok('simulate', { project: 'lr', top: BENCH, time_ns: 1e6 });
  assert.deepEqual(s.data.errors, []);
  assert.equal(s.data.warnings.length, 1, s.text);
  assert.match(s.data.warnings[0], /gcd, in the PL, had not finished when the run ended: /);
  await alone('lq', 'vhdl', { map: true });
  const q = await ok('simulate', { project: 'lq', top: BENCH, time_ns: 1e6 });
  assert.deepEqual([q.data.errors, q.data.warnings], [[], []]);
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9246 a lone Zynq device's build in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: the top and the function's HDL in build/zynq/, synthesized with no error and no warning`, { timeout: 600000 }, async () => {
    const name = `ls_${lang}`, ext = lang === 'vhdl' ? 'vhd' : 'v';
    await alone(name, lang, { map: lang === 'vhdl' });
    const r = await ok('run_process', { project: name, process: 'synthesize' });
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []], r.text);
    const top = `build/zynq/zybo/counter_zynq.${ext}`;
    assert.ok(r.text.includes(`zybo: its PL's top counter_zynq (${top}), written by Silinx: the PS7, ${lang === 'vhdl' ? 'its M_AXI_GP0 on the registers of zybo/cnt_regs.regs.json, ' : ''}its program's function gcd (zybo/gcd.c), and counter.`), r.text);
    // (that file, not the HDL a project's own C source gives)
    assert.ok(r.text.includes(`file "build/zynq/zybo/gcd_hls.${ext}"`), r.text);
    assert.match(await P.readFile(name, top), /func/);
    assert.match(await P.readFile(name, `build/zynq/zybo/gcd_hls.${ext}`), /gcd_core/);
    assert.equal((await P.fileTree(name)).includes(`zybo/gcd_hls.${ext}`), false, 'not in the project');
  });
}

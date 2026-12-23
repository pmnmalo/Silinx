// A Zynq device alone on its project's bench with a PS program and EMIO lines and no HDL module of its own (#9657):
// gpio-zynq's Zybo Z7 with its module deleted. Built by the Silinx toolchain in VHDL and in Verilog from Silinx's top alone,
// <device>_zynq, no error and no warning, its constraints its lines' (the file left of its module not read), its reports and
// its bitstream by that top's name; checked and tried. What still needs a top module, said as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import '../server/zynq-ps-spawn.js';
import { builtTop, flowTop } from '../core/project-devices.js';
import { loneBuild } from '../core/zynq-pl-build.js';
import { moveToPl } from '../core/zynq-partition.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-alone-no-module-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const I = await import('../server/impl-routes.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { ok: !r.isError, text: r.content[0].text, data: unlabelled(r.structuredContent) };
};
const ok = async (name, args) => { const r = await call(name, args); assert.ok(r.ok, r.text); return r; };
const BENCH = 'bench.circ.json';
async function setPart(p, change) { const b = JSON.parse(await P.readFile(p, BENCH)); change(b.parts.find((x) => x.id === 'F1')); await P.writeFile(p, BENCH, JSON.stringify(b, null, 1)); }
async function project(name, lang = 'vhdl') {
  await ok('new_project_from_example', { name, example: 'gpio-zynq' });
  await ok('delete_file', { project: name, path: 'zybo/blink.vhd' });
  if (lang === 'verilog') await setPart(name, (p) => { p.lang = 'verilog'; delete p.vhdlStandard; });
}
const PINS = ['set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports {emio_0}]', 'set_property -dict { PACKAGE_PIN G15 IOSTANDARD LVCMOS33 } [get_ports {emio_1}]'];
const pinLines = (t) => t.split('\n').filter((l) => /PACKAGE_PIN/.test(l));

test('#9657 what the flow builds: the top module\'s, else its one device\'s with a program and lines; none otherwise', () => {
  const pj = { top: '', ps: 'zybo/ps/main.c', psEmio: { 0: 'led[0]' }, onBench: [{ id: 'F1', kind: 'fpga', board: 'zybo-z7' }] };
  assert.deepEqual([builtTop(pj), flowTop(pj)], ['zybo_zynq', 'zybo_zynq']);
  assert.deepEqual([builtTop({ ...pj, ps: 'cpu_/ps/main.c' }), flowTop({ ...pj, ps: 'a__b/ps/main.c' })], ['cpu_zynq', 'a_b_zynq']);   // (names VHDL refuses in a longer one)
  assert.deepEqual([builtTop({ ...pj, top: 'blink' }), flowTop({ ...pj, top: 'blink' })], ['blink_zynq', 'blink']);
  for (const x of [{ ps: null }, { psEmio: null }, { psMap: 'zybo/r.regs.json' }, { onBench: null }, { onBench: [...pj.onBench, { id: 'T1', kind: 'instrument' }] }]) assert.ok(!flowTop({ ...pj, ...x }), JSON.stringify(x));
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9657 built in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: no error, no warning; its bitstream, constraints and reports by Silinx's top`, { timeout: 900000 }, async () => {
    const name = `m_${lang}`, dir = P.projectDir(name), top = `build/zynq/zybo/zybo_zynq.${lang === 'vhdl' ? 'vhd' : 'v'}`;
    await project(name, lang);
    assert.ok(fs.existsSync(path.join(dir, 'zybo/blink.xdc')), 'its module\'s constraints file is left');
    const r = await ok('run_process', { project: name, process: 'bitstream' });
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []], r.text);
    assert.ok(r.text.includes(`zybo: its PL's top zybo_zynq (${top}), written by Silinx: the PS7 and its GPIO's EMIO 0 on led[0], 1 on sw[0]; the device has no module of its own.`), r.text);
    assert.ok(fs.existsSync(path.join(dir, top)));
    const xdc = fs.readdirSync(path.join(dir, 'build/zynq'), { recursive: true }).map(String).filter((f) => f.endsWith('.xdc'));
    assert.equal(xdc.length, 1);
    assert.deepEqual(pinLines(fs.readFileSync(path.join(dir, 'build/zynq', xdc[0]), 'utf8')), PINS);
    assert.deepEqual([(await I.bitInfo(name)).available, (await I.bitInfo(name)).path], [true, 'build/zybo_zynq.bit']);
    assert.equal((await ok('get_report', { project: name, report: 'summary' })).data.summary.top, 'zybo_zynq');
    const syn = await ok('get_report', { project: name, report: 'synthesis' });
    assert.deepEqual([syn.data.available, syn.data.path], [true, 'build/open/zybo_zynq_stat.txt']);
  });
}

test('#9657 checked, no error and no warning; tried, SW0 on LD0; simulated as its bench', { timeout: 300000 }, async () => {
  await project('t');
  const c = await ok('check_drawing', { project: 't', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  for (const on of [false, true]) {
    const r = await ok('try_it', { project: 't', bench: true, time_ns: 200000, controls: on ? [{ node: 'zybo', control: 'sw0', on: true, at_ns: 1000 }] : [] });
    assert.equal(r.data.boards.zybo.leds[0] > 0.5, on, r.text);
  }
  const s = await ok('simulate', { project: 't', top: BENCH, time_ns: 100000 });
  assert.deepEqual([s.data.errors ?? [], s.data.warnings ?? []], [[], []], s.text);
});

test('#9657 its build in the browser edition, core/zynq-pl-build.js loneBuild: the same top and lines, its left constraints file not read', async () => {
  await project('b');
  const pj = await P.readProject('b'), read = [];
  const b = await loneBuild(pj, { benchText: await P.readFile('b', BENCH), files: await P.fileTree('b'), ports: async () => assert.fail('no module'), read: async (f) => { read.push(f); return ''; } });
  assert.deepEqual([b.project.top, read], ['zybo_zynq', []]);
  assert.deepEqual(pinLines(b.texts[b.project.constraints]), PINS);
});

test('#9657 what needs a top module, said as before: a simulation model, a device with no EMIO line', async () => {
  await project('n');
  assert.equal((await call('run_process', { project: 'n', process: 'post_synthesis_model' })).text, "run_process: the project 'n' has no top module");
  await assert.rejects(I.startImplementation('n', { steps: ['synth', 'postsynth'] }), /set the top module of the project before implementing/);
  await setPart('n', (p) => { delete p.psEmio; });
  assert.equal((await call('run_process', { project: 'n', process: 'bitstream' })).text, "run_process: the project 'n' has no top module");
  await assert.rejects(I.startImplementation('n', { steps: ['synth'] }), /set the top module of the project before implementing/);
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9657 its program's function in the PL too, in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: synthesized with the top, no error and no warning`, { timeout: 600000 }, async () => {
    const name = `f_${lang}`, m = moveToPl(`#include <stdint.h>
uint8_t gcd(uint8_t a, uint8_t b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }
int main(void) { *(volatile uint32_t *)0xE000A048u = gcd(48, 36); for (;;) { } }
`, 'gcd', { lang });
    assert.deepEqual(m.errors ?? [], []);
    await project(name, lang);
    await rewrite(ok, { project: name, path: 'zybo/ps/main.c', text: m.program });
    await ok('write_file', { project: name, path: 'zybo/gcd.c', text: m.hls });
    await setPart(name, (p) => { p.psFn = 'zybo/gcd.c'; });
    const r = await ok('run_process', { project: name, process: 'synthesize' });
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []], r.text);
    assert.match(r.text, /zybo_zynq\.\w+\), written by Silinx: the PS7 and its program's function gcd \(zybo\/gcd\.c\), its GPIO's EMIO 0 on led\[0\], 1 on sw\[0\]; the device has no module of its own\./);
  });
}

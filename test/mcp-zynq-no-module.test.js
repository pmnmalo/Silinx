// A Zynq device with a PS program and EMIO lines and no HDL module of its own (#9657, core/project-devices.js psAlone),
// beside a terminal on the bench: its PL is Silinx's top alone (core/zynq-pl-top.js), <device>_zynq, the PS7 and the lines.
// The top in VHDL and in Verilog, compiled and elaborated with no message; through the MCP, its bench checked, tried,
// simulated and built, no error and no warning, a constraints file left of its module not read. What still needs a module,
// said as before: no EMIO line, no program, a register map.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import '../server/zynq-ps-spawn.js';
import { psAlone, psAloneName } from '../core/project-devices.js';
import { fnErrors } from '../core/zynq-pl-slaves.js';
import { nodePlTop } from '../core/zynq-pl-build.js';
import { builtTopName } from '../core/zynq-ps-map.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { moveToPl } from '../core/zynq-partition.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-zynq-no-module-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const BENCH = 'bench.circ.json', EMIO = { 0: 'led[0]', 1: 'sw[0]' };
const N = { id: 'zybo', kind: 'fpga', module: null, board: 'zybo-z7', variant: '20', ps: 'zybo/ps/main.c', psEmio: EMIO };
const PROGRAM = fs.readFileSync(new URL('../examples/gpio-zynq/zybo/ps/main.c', import.meta.url), 'utf8');   // (LD0 follows SW0)
const edit = (name, op) => ok('edit_circuit', { project: name, path: BENCH, operations: [{ op: 'set', id: 'F1', ...op }] });
const check = async (name) => (await ok('check_drawing', { project: name, file: BENCH }));
// the uart-zynq example, its Zybo's module deleted and unset, its constraints file left
async function project(name, lang = 'vhdl') {
  await ok('new_project_from_example', { example: 'uart-zynq', name });
  await rewrite(ok, { project: name, path: 'zybo/ps/main.c', text: PROGRAM });
  await ok('delete_file', { project: name, path: 'zybo/leds.vhd' });
  await edit(name, { module: '', psEmio: EMIO });
  if (lang !== 'verilog') return;
  // (written on the bench: edit_circuit refuses it with a PS program, #9670)
  const bench = JSON.parse(await P.readFile(name, BENCH)), p = bench.parts.find((x) => x.id === 'F1');
  p.lang = 'verilog';
  delete p.vhdlStandard;
  await P.writeFile(name, BENCH, JSON.stringify(bench, null, 1));
}

test('#9657 a device that needs no module: a PS program and EMIO lines, no register map', () => {
  assert.equal(psAlone(N), true);
  for (const x of [{ module: 'leds' }, { ps: null }, { psEmio: {} }, { psEmio: null }, { psMap: 'zybo/m.regs.json' }]) assert.equal(psAlone({ ...N, ...x }), false, JSON.stringify(x));
  assert.equal(psAlone(null), false);
  assert.deepEqual([builtTopName(N), builtTopName({ ...N, module: 'leds' })], ['zybo_zynq', 'leds_zynq']);
});

test('#9657 a device whose name VHDL refuses in a longer one (cpu_, a__b): its top\'s name is legal in VHDL and in Verilog, the same everywhere', async () => {
  for (const [dev, top] of [['cpu_', 'cpu_zynq'], ['a__b', 'a_b_zynq'], ['a___b__', 'a_b_zynq'], ['Z7_a', 'Z7_a_zynq']]) for (const [lang, ext] of [['vhdl', 'vhd'], ['verilog', 'v']]) {
    const n = { ...N, id: dev, ps: `${dev}/ps/main.c`, lang }, t = await nodePlTop(n, {});
    assert.deepEqual([t.top, t.file, builtTopName(n)], [top, `${dev}/${top}.${ext}`, top]);
    const lib = compile([...primitiveSources([t]), { path: t.file, text: t.text }]), d = elaborate(lib, top);
    assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), [], `${dev}, ${lang}`);
  }
  // (a function in the PL of that very name refused, another taken)
  const own = (name) => fnErrors({ name, aw: 6, base: 0x43C10000 }, { name: psAloneName({ ps: 'cpu_/ps/main.c' }), ports: [], none: true }, null);
  assert.deepEqual(own('cpu_zynq'), ['the function cpu_zynq in the PL makes a module cpu_zynq, the name of the device\'s own: rename one of them']);
  assert.deepEqual(own('scale'), []);
});

test('#9657 the constraints made for a device: the pins of any other with no module kept, a Zynq\'s that needs none left out', () => {
  const locs = (n) => nodeConstraints(n, [{ name: 'y', dir: 'out', width: 1 }]).text.split('\n').filter((l) => /LOC|PACKAGE_PIN/.test(l));
  // (an FPGA whose module was just moved into its folder: its pins its part's, its module not set yet)
  const fpga = locs({ id: 'fpga', kind: 'fpga', module: null, board: 'basys2', variant: '250', pins: { y: 'A3' } });
  assert.equal(fpga.length, 1, fpga.join('\n'));
  assert.match(fpga[0], /NET "y"\s+LOC = "A3"/);
  const zynq = { ...N, pins: { y: 'M14' } };
  assert.match(locs({ ...zynq, psEmio: null }).join('\n'), /PACKAGE_PIN M14/);
  assert.deepEqual(locs(zynq), []);
});

for (const lang of ['vhdl', 'verilog']) {
  const L = lang === 'vhdl' ? 'VHDL' : 'Verilog', ext = lang === 'vhdl' ? 'vhd' : 'v';
  test(`#9657 its top in ${L}: the PS7 and the lines, no module in it, its ports not asked for; compiled and elaborated with no message`, async () => {
    const t = await nodePlTop({ ...N, lang }, { ports: async () => assert.fail('no module to read'), read: async () => assert.fail('no map to read') });
    assert.equal(t.said, `zybo: its PL's top zybo_zynq (zybo/zybo_zynq.${ext}), written by Silinx: the PS7 and its GPIO's EMIO 0 on led[0], 1 on sw[0]; the device has no module of its own.`);
    assert.deepEqual([t.top, t.file, t.extra], ['zybo_zynq', `zybo/zybo_zynq.${ext}`, []]);
    const top = { path: t.file, text: t.text };
    assert.match(top.text, /emio_0/);
    assert.match(top.text, /emio_1/);
    const lib = compile([...primitiveSources([top]), top]), d = elaborate(lib, 'zybo_zynq');
    assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), []);
  });

  test(`#9657 implemented in ${L} by the Silinx toolchain: no error, no warning; its constraints its lines' alone, the file left of its module not read`, { timeout: 900000 }, async () => {
    const name = `b_${lang}`, at = (f) => path.join(P.projectDir(name), 'build/nodes/zybo', f);
    await project(name, lang);
    assert.ok(fs.existsSync(path.join(P.projectDir(name), 'zybo/leds.xdc')), 'its constraints file is left');
    const r = await ok('run_process', { project: name, process: 'bitstream', node: 'zybo' });
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
    assert.match(r.text, /zybo: no module of its own on zybo-z7 \(20\), its constraints zybo\.xdc from its EMIO lines, built in build\/nodes\/zybo\//);
    assert.ok(fs.existsSync(at('build/zybo_zynq.bit')), 'its bitstream');
    assert.deepEqual(fs.readFileSync(at('zybo.xdc'), 'utf8').split('\n').filter((l) => /PACKAGE_PIN/.test(l)), [
      'set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports {emio_0}]', 'set_property -dict { PACKAGE_PIN G15 IOSTANDARD LVCMOS33 } [get_ports {emio_1}]']);
    assert.equal(fs.existsSync(path.join(P.projectDir(name), 'zybo.xdc')), false, 'not written into the project');
  });
}

test('#9657 its bench: complete, no error and no warning; tried and simulated, SW0 on LD0 through the program', { timeout: 300000 }, async () => {
  await project('t');
  const c = await check('t');
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.match(c.text, /its PL built as zybo_zynq: the PS7, no module of its own; its PS's GPIO over EMIO: line 0 on led\[0\] \(an output\), line 1 on sw\[0\] \(an input\)/);
  for (const on of [false, true]) {
    const r = await ok('try_it', { project: 't', bench: true, time_ns: 200000, controls: on ? [{ node: 'zybo', control: 'sw0', on: true, at_ns: 1000 }] : [] });
    assert.equal(r.data.boards.zybo.leds[0] > 0.5, on, r.text);
  }
  const s = await ok('simulate', { project: 't', time_ns: 100000 });
  assert.deepEqual([s.data.errors ?? [], s.data.warnings ?? []], [[], []], s.text);
});

test('#9657 what needs a module, said as before: no EMIO line, no program, a register map', async () => {
  await project('n');
  const errors = async () => (await check('n')).data.errors.map((e) => e.message);
  assert.deepEqual(await errors(), []);
  await edit('n', { psEmio: null });
  const none = await errors();
  assert.equal(none.length, 1, none.join('\n'));
  assert.match(none[0], /zybo: an FPGA node with no module/);
  const b = await call('run_process', { project: 'n', process: 'implement', node: 'zybo' });
  assert.equal(b.isError, true, b.text);
  await edit('n', { psEmio: EMIO, ps: '' });
  assert.ok((await errors()).some((m) => /zybo: an FPGA node with no module/.test(m)));
});

// (LD0 lit while SW0 is on, once gcd(48, 36), in the PL, has given 12)
const WITH_GCD = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(0xE000A000u + (a)))
uint8_t gcd(uint8_t a, uint8_t b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }
int main(void) {
  REG(0x284) = 1; REG(0x288) = 1;
  uint32_t good = gcd(48, 36) == 12;
  for (;;) REG(0x48) = good & (REG(0x68) >> 1);
}
`;
for (const lang of ['vhdl', 'verilog']) {
  test(`#9657 its program's function in the PL too, in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: checked, run and synthesized, no error and no warning`, { timeout: 600000 }, async () => {
    const name = `f_${lang}`, m = moveToPl(WITH_GCD, 'gcd', { lang });
    assert.deepEqual(m.errors ?? [], []);
    await project(name, lang);
    await rewrite(ok, { project: name, path: 'zybo/ps/main.c', text: m.program });
    await ok('write_file', { project: name, path: 'zybo/gcd.c', text: m.hls });
    await edit(name, { psFn: 'zybo/gcd.c' });
    const c = await check(name);
    assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
    for (const on of [false, true]) {
      const r = await ok('try_it', { project: name, bench: true, time_ns: 400000, controls: on ? [{ node: 'zybo', control: 'sw0', on: true, at_ns: 1000 }] : [] });
      assert.equal(r.data.boards.zybo.leds[0] > 0.5, on, r.text);
    }
    const b = await ok('run_process', { project: name, process: 'synthesize', node: 'zybo' });
    assert.deepEqual([b.data.errors, b.data.warnings], [[], []], b.text);
    assert.match(b.text, /written by Silinx: the PS7 and its program's function gcd \(zybo\/gcd\.c\), its GPIO's EMIO 0 on led\[0\], 1 on sw\[0\]; the device has no module of its own\./);
  });
}

// A Zynq device alone on its project's bench (#9683): its register map and its PS's EMIO lines checked, built, simulated
// and tried as beside a terminal, by the local server, the MCP and the browser edition; its PS's folder never Silinx HLS's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-alone-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { ok: !r.isError, text: r.content[0].text, data: r.structuredContent };
};
const benchOf = async (p) => JSON.parse(await P.readFile(p, 'bench.circ.json'));
// regs-zynq as a project of a Zybo Z7 alone: its terminal and its cable taken off, nothing else changed
async function alone(name) {
  await call('new_project_from_example', { name, example: 'regs-zynq' });
  const b = await benchOf(name);
  b.parts = b.parts.filter((x) => x.type !== 'terminal');
  delete b.cables;
  await P.writeFile(name, 'bench.circ.json', JSON.stringify(b));
}
const setPart = async (p, over) => { const b = await benchOf(p); Object.assign(b.parts[0], over); await P.writeFile(p, 'bench.circ.json', JSON.stringify(b)); };

test('its register map and lines read from its part, never written in silinx.json, kept by a save', async () => {
  await alone('read');
  await setPart('read', { psEmio: { 0: 'led[3]' } });
  const pj = await P.readProject('read');
  assert.equal(pj.psMap, 'zybo/cnt_regs.regs.json');
  assert.deepEqual(pj.psEmio, { 0: 'led[3]' });
  await P.updateProject('read', (x) => ({ ...x, psMap: 'other.regs.json', psEmio: {}, impl: { ...x.impl, optLevel: 2 } }));
  const json = JSON.parse(fs.readFileSync(path.join(P.projectDir('read'), 'silinx.json'), 'utf8')), part = (await benchOf('read')).parts[0];
  assert.ok(!('psMap' in json) && !('psEmio' in json));
  assert.deepEqual([part.psMap, part.psEmio, json.impl.optLevel], ['zybo/cnt_regs.regs.json', { 0: 'led[3]' }, 2]);
});

test('Check Circuit says its PS\'s problems, none when it has none', async () => {
  await alone('chk');
  let r = await call('check_drawing', { project: 'chk', file: 'bench.circ.json' });
  assert.ok(r.ok, r.text);
  assert.deepEqual([r.data.errors, r.data.warnings], [[], []], r.text);
  await setPart('chk', { psMap: 'zybo/none.regs.json', psEmio: { 0: 'led[9]' } });
  r = await call('check_drawing', { project: 'chk', file: 'bench.circ.json' });
  assert.equal(r.data.errors.length, 2, r.text);
  assert.equal(r.data.errors[0].message, 'zybo: no register map zybo/none.regs.json in the project');
  assert.match(r.data.errors[1].message, /^zybo: .*led\[9\]/);
});

test('its PS\'s folder is not Silinx HLS\'s: no message of main.c, and refused by name', async () => {
  await alone('hls');
  const r = await call('check_syntax', { project: 'hls' });
  assert.ok(r.ok, r.text);
  assert.doesNotMatch(r.text, /main\.c|HLS/);
  const h = await call('hls', { project: 'hls', action: 'synthesis_report', path: 'zybo/ps/main.c' });
  assert.ok(!h.ok);
  assert.match(h.text, /zybo\/ps\/main\.c is a Zynq's PS's C: it is built for its Cortex-A9, not by Silinx HLS/);
});

test('tried and simulated with its registers joined', async () => {
  await alone('run');
  const runs = [await call('try_it', { project: 'run', device: 'zybo', time_ns: 1e5 }), await call('try_it', { project: 'run', bench: true, time_ns: 1e5 }),
    await call('simulate', { project: 'run', top: 'bench.circ.json', time_ns: 1e5 })];
  for (const r of runs) {
    assert.ok(r.ok, r.text);
    assert.match(r.text, /zybo_regs_enable \(zybo_ps\.enable → zybo\.enable\): 2 change\(s\)/);
    assert.doesNotMatch(r.text, /ERROR|WARNING/);
  }
});

test('AMD Vivado asked for is refused; a project that chose it builds with the Silinx toolchain', async () => {
  await alone('viv');
  const { startImplementation } = await import('../server/impl-routes.js');
  await assert.rejects(startImplementation('viv', { toolchain: 'vivado' }), /built by the Silinx toolchain, for now, not by AMD Vivado/);
  const { projectToolchain } = await import('../core/family-profile.js');
  assert.equal(projectToolchain({ ...await P.readProject('viv'), synthTool: 'vivado' }), 'silinx');
});

// what a build is given, without the toolchain (test/zynq-alone-build.test.js runs it)
for (const lang of ['vhdl', 'verilog']) {
  test(`its build's top and constraints in ${lang}: the PS7, its registers and its lines, the project's files as they are`, async () => {
    const n = `b_${lang}`;
    await alone(n);
    await setPart(n, { psEmio: { 1: 'sw[0]' }, lang });
    const { prepare } = await import('../server/lone-zynq.js');
    const pj = await P.readProject(n), xdc = await P.readFile(n, 'zybo/counter.xdc'), said = [];
    const b = await prepare({ log: (l) => said.push(l) }, n, pj, ['synth']);
    const top = `build/zynq/zybo/counter_zynq.${lang === 'vhdl' ? 'vhd' : 'v'}`;
    assert.deepEqual([b.top, b.constraints, b.files.at(-1)], ['counter_zynq', 'build/zynq/zybo/counter.xdc', { path: top, lang, role: 'design' }]);
    assert.deepEqual(said, [`zybo: its PL's top counter_zynq (${top}), written by Silinx: the PS7, its M_AXI_GP0 on the registers of zybo/cnt_regs.regs.json, its GPIO's EMIO 1 on sw[0], and counter.`]);
    assert.match(await P.readFile(n, top), /PS7/);
    const copy = await P.readFile(n, 'build/zynq/zybo/counter.xdc');
    assert.ok(copy.startsWith(xdc));
    assert.match(copy.slice(xdc.length), /PACKAGE_PIN G15 .*\[get_ports \{emio_1\}\]/);
    assert.equal(await P.readFile(n, 'zybo/counter.xdc'), xdc);
    assert.equal(await prepare({ log: () => assert.fail() }, n, pj, ['synth', 'postsynth']), pj, 'a simulation model is the module\'s own');
  });
}

test('its register map missing: the build refused, said', async () => {
  await alone('miss');
  await setPart('miss', { psMap: 'zybo/none.regs.json' });
  const { prepare } = await import('../server/lone-zynq.js');
  await assert.rejects(prepare({ log() {} }, 'miss', await P.readProject('miss'), ['synth']), /^Error: zybo: no register map zybo\/none\.regs\.json in the project$/);
});

test('any other device alone builds as it is: its own top, no file of Silinx\'s', async () => {
  const { builtTop, psTopped } = await import('../core/project-devices.js');
  const { loneBuild } = await import('../core/zynq-pl-build.js');
  for (const [n, example, board] of [['basys', 'gates-fpga', 'basys2'], ['zpl', 'gates-fpga', 'zybo-z7']]) {
    const r = await call('new_project_from_example', { name: n, example, board });
    assert.ok(r.ok, r.text);
    const pj = await P.readProject(n);
    assert.ok(!psTopped(pj) && !('psMap' in pj) && !('psEmio' in pj));
    assert.equal(builtTop(pj), pj.top);
    assert.equal(await loneBuild(pj, { benchText: await P.readFile(n, 'bench.circ.json'), files: [], ports: assert.fail, read: assert.fail }), null);
  }
});

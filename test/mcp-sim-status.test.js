// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's simulate keeps each test bench's last run (#11307, server/mcp-sim-status.js, build/simulation.json) and
// project_info tells its state, as the Simulation tab marks it: done, failed (an error reported, one that does not compile), out of date
// when a file it uses changed and only then; two devices with a test bench of one name each its own; in VHDL and in
// Verilog; a run stopped at a breakpoint and a netlist's leave the state there was; Simulate Device and Simulate Bench.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp, id = 0;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const info = async p => (await ok('project_info', { project: p }));
const states = async p => Object.fromEntries(Object.entries((await info(p)).data.simulations ?? {}).map(([k, s]) => [k, `${s.state}: ${s.says}`]));
const write = (project, path, text) => ok('write_file', { project, path, text });

before(async () => { tmp = await scratchEnv('silinx-mcp-sim-status-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const LANGS = {
  verilog: { ext: 'v', gate: 'module gate(input a, output y);\n  assign y = ~a;\nendmodule\n', other: 'module other(input a, output y);\n  assign y = a;\nendmodule\n',
    tb: bad => `\`timescale 1ns/1ps\nmodule tb;\n  reg a = 0; wire y;\n  gate uut(.a(a), .y(y));\n  initial begin\n    #10 if (y !== 1'b${bad ? 0 : 1}) $display("TEST FAILED: 1 mismatch(es)"); else $display("TEST PASSED");\n    $finish;\n  end\nendmodule\n` },
  vhdl: { ext: 'vhd', gate: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity gate is\n  port (a : in std_logic; y : out std_logic);\nend entity;\narchitecture r of gate is\nbegin\n  y <= not a;\nend architecture;\n',
    other: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity other is\n  port (a : in std_logic; y : out std_logic);\nend entity;\narchitecture r of other is\nbegin\n  y <= a;\nend architecture;\n',
    tb: bad => `library ieee;\nuse ieee.std_logic_1164.all;\nentity tb is\nend entity;\narchitecture t of tb is\n  signal a, y : std_logic := '0';\nbegin\n  uut : entity work.gate port map (a => a, y => y);\n  process\n  begin\n    wait for 10 ns;\n    assert y = '${bad ? 0 : 1}' report "wrong" severity error;\n    wait;\n  end process;\nend architecture;\n` },
};

for (const [lang, L] of Object.entries(LANGS)) {
  test(`#11307 one device, ${lang}: done, out of date, failed, one that does not compile; a file it does not use changes nothing`, async () => {
    const p = `one_${lang}`;
    await ok('new_project', { name: p, start: 'single', board: 'basys2' });
    await write(p, `basys2/src/gate.${L.ext}`, L.gate);
    await write(p, `basys2/src/other.${L.ext}`, L.other);
    await write(p, `basys2/sim/tb.${L.ext}`, L.tb(false));
    assert.deepEqual(await states(p), {});
    assert.equal((await info(p)).data.simulationTree.benches[0].state, undefined);
    const run = async () => (await call('simulate', { project: p, top: 'tb' })).data;
    assert.equal((await run()).failed, false);
    const s = await states(p);
    assert.deepEqual(Object.keys(s), ['basys2/tb']);
    assert.match(s['basys2/tb'], /^done: Done: finished at [\d.]+ (ns|us), no errors$/);
    const i = await info(p);
    assert.equal(i.data.simulationTree.benches[0].state, 'done');
    assert.ok(i.text.includes('tb : gate (test bench) [done]'), i.text);
    await write(p, `basys2/src/other.${L.ext}`, `${L.other}\n`);
    assert.deepEqual(await states(p), s);
    await write(p, `basys2/src/gate.${L.ext}`, `${L.gate}\n`);
    assert.deepEqual(await states(p), { 'basys2/tb': `out of date: Out of date: basys2/src/gate.${L.ext} changed since its last run` });
    // (as it was: up to date again)
    await write(p, `basys2/src/gate.${L.ext}`, L.gate);
    assert.deepEqual(await states(p), s);
    await write(p, `basys2/sim/tb.${L.ext}`, L.tb(true));
    assert.equal((await run()).failed, true);
    assert.match((await states(p))['basys2/tb'], /^failed: Failed \(run to /);
    await write(p, `basys2/src/gate.${L.ext}`, L.gate.replace('a', 'a a'));
    await run();
    assert.equal((await states(p))['basys2/tb'], 'failed: Failed: it did not start');
  });

  test(`#11307 two devices, a tb each, ${lang}: each its own state`, async () => {
    const p = `two_${lang}`;
    await ok('new_project', { name: p, start: 'multi' });
    const part = (n, label, x) => ({ id: n, type: 'fpga-basys2', x, y: 0, label });
    const own = JSON.parse(await P.readFile(p, 'bench.circ.json'));
    await P.writeFile(p, 'bench.circ.json', JSON.stringify({ ...own, parts: [part('N1', 'aa', 0), part('N2', 'bb', 400)], wires: [] }, null, 2));
    for (const d of ['aa', 'bb']) {
      await write(p, `${d}/src/gate.${L.ext}`, L.gate);
      await write(p, `${d}/sim/tb.${L.ext}`, L.tb(d === 'bb'));
    }
    await ok('simulate', { project: p, top: 'tb', node: 'aa' });
    assert.deepEqual((await info(p)).data.simulationTree.benches.map(b => [b.device, b.name, b.state]), [['aa', 'tb', 'done'], ['bb', 'tb', undefined]]);
    await ok('simulate', { project: p, top: 'tb', node: 'bb' });
    assert.deepEqual((await info(p)).data.simulationTree.benches.map(b => [b.device, b.name, b.state]), [['aa', 'tb', 'done'], ['bb', 'tb', 'failed']]);
    await write(p, `bb/src/gate.${L.ext}`, `${L.gate}\n`);
    assert.deepEqual((await info(p)).data.simulationTree.benches.map(b => [b.device, b.name, b.state]), [['aa', 'tb', 'done'], ['bb', 'tb', 'out of date']]);
  });
}

test('#11307 a data file it reads: changed, out of date; a run stopped at a breakpoint leaves the state there was', async () => {
  const p = 'data';
  await ok('new_project', { name: p, start: 'single', board: 'basys2' });
  await write(p, 'basys2/src/m.hex', '01\n02\n');
  await write(p, 'basys2/src/n.hex', '01\n');
  await write(p, 'basys2/sim/tb.v', '`timescale 1ns/1ps\nmodule tb;\n  reg [7:0] m [0:1];\n  integer i = 0;\n  initial begin\n    $readmemh("m.hex", m);\n    #10 i = 1;\n    #10 $finish;\n  end\nendmodule\n');
  await ok('simulate', { project: p, top: 'tb' });
  const done = await states(p);
  assert.deepEqual(done, { 'basys2/tb': 'done: Done: finished at 20 ns, no errors' });
  await write(p, 'basys2/src/n.hex', '03\n');
  assert.deepEqual(await states(p), done);
  await ok('set_process_properties', { project: p, simulation: { breakpoints: [{ file: 'basys2/sim/tb.v', line: 8 }] } });
  assert.match((await ok('simulate', { project: p, top: 'tb' })).text, /stopped at 10 ns \(basys2\/sim\/tb\.v:8\)/);
  assert.deepEqual(await states(p), done);
  await write(p, 'basys2/src/m.hex', '05\n02\n');
  assert.deepEqual(await states(p), { 'basys2/tb': 'out of date: Out of date: basys2/src/m.hex changed since its last run' });
  assert.equal((await P.fileTree(p)).includes('build/simulation.json') && (await info(p)).data.otherFiles.some(f => /^build/.test(f)), false);
});

test('#11307 Simulate Device and Simulate Bench: their own states, out of date by their own files', async () => {
  const p = 'devs';
  await ok('new_project_from_example', { name: p, example: 'uart-avr' });
  await ok('simulate', { project: p, top: 'bench.circ.json#fpga', time_ns: 1e6 });
  assert.deepEqual(await states(p), { fpga: 'done: Done: no errors up to 1 ms, not finished' });
  await ok('simulate', { project: p, top: 'bench.circ.json', time_ns: 1e6 });
  const both = await info(p);
  assert.deepEqual(Object.keys(both.data.simulations).sort(), ['(bench)', 'fpga']);
  assert.ok(both.text.includes('  Simulate Device (fpga): Done: no errors up to 1 ms, not finished') && both.text.includes('  Simulate Bench: Done: no errors up to 1 ms, not finished'), both.text);
  // (try_it's runs mark nothing)
  await call('try_it', { project: p, bench: true });
  assert.deepEqual((await info(p)).data.simulations, both.data.simulations);
  const uno = (await P.fileTree(p)).find(f => /^uno\/.*\.(ino|asm|s|c)$/i.test(f));
  await P.writeFile(p, uno, `${await P.readFile(p, uno)}\n`);
  const s = await states(p);
  assert.equal(s.fpga, 'done: Done: no errors up to 1 ms, not finished');
  assert.equal(s['(bench)'], `out of date: Out of date: ${uno} changed since its last run`);
  await P.writeFile(p, uno, (await P.readFile(p, uno)).slice(0, -1));
  // the bench's file: its boards moved and a cable rerouted change nothing; a setting does
  const text = await P.readFile(p, 'bench.circ.json'), upTo = async () => Object.fromEntries(Object.entries(await states(p)).map(([k, v]) => [k, v.split(':')[0]]));
  const change = async fn => { const d = JSON.parse(text); fn(d); await P.writeFile(p, 'bench.circ.json', JSON.stringify(d, null, 2)); };
  assert.deepEqual(await upTo(), { fpga: 'done', '(bench)': 'done' });
  await change(d => { assert.equal(d.cables.length > 0, true); for (const x of d.parts) { x.x += 30; x.y += 7; } d.cables[0].bend = [4, 6]; });
  assert.deepEqual(await upTo(), { fpga: 'done', '(bench)': 'done' });
  await change(d => { d.cables = []; });
  assert.deepEqual(await upTo(), { fpga: 'out of date', '(bench)': 'out of date' });
  await P.writeFile(p, 'bench.circ.json', text);
  // a device renamed: its run told no more, in the data nor in the text, and Simulate Bench's out of date by the bench; taken off: the same
  const bench = await P.readFile(p, 'bench.circ.json');
  const kept = Object.keys(JSON.parse(await P.readFile(p, 'build/simulation.json')).runs).sort();
  assert.deepEqual(kept, ['(bench)', 'fpga']);
  const without = JSON.parse(bench);
  without.parts = without.parts.filter(x => x.label !== 'fpga');
  const renamed = JSON.parse(bench);
  renamed.parts.find(x => x.label === 'fpga').label = 'other';
  for (const [what, doc] of [['renamed', renamed], ['taken off', without]]) {
    await P.writeFile(p, 'bench.circ.json', JSON.stringify(doc, null, 2));
    const i = await info(p);
    assert.deepEqual(Object.entries(i.data.simulations ?? {}).map(([k, x]) => [k, x.state]), [['(bench)', 'out of date']], what);
    assert.equal(i.text.includes('Simulate Device ('), false, what);
  }
  await P.writeFile(p, 'bench.circ.json', bench);
  assert.equal((await states(p)).fpga, s.fpga);
});

test('#11307 no device on the bench: its test bench\'s state in the same place, the bench\'s own', async () => {
  await ok('new_project', { name: 'nodev', start: 'circuit' });
  await write('nodev', 'src/gate.v', LANGS.verilog.gate);
  await write('nodev', 'sim/tb.v', LANGS.verilog.tb(false));
  assert.equal((await info('nodev')).data.simulations, undefined);
  await ok('simulate', { project: 'nodev', top: 'tb' });
  assert.deepEqual(await states('nodev'), { 'bench/tb': 'done: Done: finished at 10 ns, no errors' });
  assert.deepEqual((await info('nodev')).data.simulationTree.benches.map(b => [b.name, b.state]), [['tb', 'done']]);
});

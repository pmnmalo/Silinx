// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Rename Module of one of two devices' modules of one name (#9242): a counter in a Spartan-3E board's folder and another in
// an iCE40 board's, renamed in one: that device's files, top and constraints alone, the other's as they were; the Library's,
// for the devices that use it; the bench's; the MCP's rename_module asks which (node). No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-rename-own-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { renameModule } = await import('../core/rename-module.js');
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: !!r.isError }; };
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, `${name}: ${r.text}`); return r; };
const BENCH = 'bench.circ.json';

const COUNTER = {
  v: (n) => `module counter(input clk, output q);\n  reg [${n - 1}:0] n = 0;\n  always @(posedge clk) n <= n + 1'b1;\n  assign q = n[${n - 1}];\nendmodule\n`,
  vhd: (n) => `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity counter is port (clk : in std_logic; q : out std_logic); end counter;\narchitecture rtl of counter is\n  signal n : unsigned(${n - 1} downto 0) := (others => '0');\nbegin\n  process (clk) begin if rising_edge(clk) then n <= n + 1; end if; end process;\n  q <= n(${n - 1});\nend rtl;\n`,
};
const TOP = {
  v: 'module top(input clk, output led);\n  counter u (.clk(clk), .q(led));\nendmodule\n',
  vhd: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (clk : in std_logic; led : out std_logic); end top;\narchitecture rtl of top is\nbegin\n  u : entity work.counter port map (clk => clk, q => led);\nend rtl;\n',
};
// a project of a Basys2, s3, and an iCEstick, ice, with `files`; `tops`: each one's
async function project(name, files, tops = { s3: 'top', ice: 'top' }) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: BENCH, operations: [['s3', 'fpga-basys2'], ['ice', 'fpga-icestick']].map(([label, type], i) => ({ op: 'add', type, at: [i * 400, 0], label })) });
  for (const [p, text] of Object.entries(files)) await ok('write_file', { project: name, path: p, text });
  for (const [node, top] of Object.entries(tops)) await ok('set_top', { project: name, node, top });
}
const all = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
const part = (files, label) => JSON.parse(files[BENCH]).parts.find((p) => p.label === label);
const under = (files, dir) => Object.fromEntries(Object.entries(files).filter(([f]) => f.startsWith(`${dir}/`)));

for (const lang of ['v', 'vhd']) {
  const files = { [`s3/counter.${lang}`]: COUNTER[lang](1), [`s3/top.${lang}`]: TOP[lang], [`ice/counter.${lang}`]: COUNTER[lang](2), [`ice/top.${lang}`]: TOP[lang] };
  for (const [dev, other] of [['s3', 'ice'], ['ice', 's3']]) {
    test(`#9242 a counter in two devices, ${dev}'s renamed (${lang}): its own file and its instance alone, ${other}'s as they were`, async () => {
      const name = `r_${lang}_${dev}`;
      await project(name, files);
      const had = await all(name);
      await renameModule(P, name, 'counter', 'ticks', { file: `${dev}/counter.${lang}`, to: `${dev}/ticks.${lang}` });
      const now = await all(name);
      assert.deepEqual(under(now, other), under(had, other));
      assert.deepEqual(part(now, other), part(had, other));
      assert.deepEqual(under(now, dev), { ...Object.fromEntries(Object.entries(under(had, dev)).filter(([f]) => !/\/(counter|top)\.(v|vhd)$/.test(f))),
        [`${dev}/ticks.${lang}`]: files[`${dev}/counter.${lang}`].replaceAll('counter', 'ticks'), [`${dev}/top.${lang}`]: files[`${dev}/top.${lang}`].replaceAll('counter', 'ticks') });
    });
  }
}

test('#9242 a counter the top of two devices, one renamed: its top and its constraints file alone', async () => {
  await project('r_tops', { 's3/counter.v': COUNTER.v(1), 'ice/counter.v': COUNTER.v(2), 's3/constraints/counter.ucf': 'NET "clk" LOC = "B8";\nNET "q" LOC = "M5";\n', 'ice/constraints/counter.pcf': 'set_io clk 21\nset_io q 99\n' }, { s3: 'counter', ice: 'counter' });
  const had = await all('r_tops');
  assert.deepEqual([part(had, 's3').module, part(had, 'ice').module], ['counter', 'counter']);
  await renameModule(P, 'r_tops', 'counter', 'ticks', { file: 'ice/counter.v', to: 'ice/ticks.v' });
  const now = await all('r_tops');
  assert.deepEqual(under(now, 's3'), under(had, 's3'));
  assert.deepEqual(part(now, 's3'), part(had, 's3'));
  assert.equal(part(now, 'ice').module, 'ticks');
  assert.equal(now['ice/constraints/ticks.pcf'], had['ice/constraints/counter.pcf']);
  assert.equal(now['ice/constraints/counter.pcf'], undefined);
});

test('#9242 the Library\'s renamed: the device that lists it follows, one with its own of that name does not; the other way too', async () => {
  const files = { 's3/counter.v': COUNTER.v(1), 's3/top.v': TOP.v, 'lib/counter.v': COUNTER.v(2), 'ice/top.v': TOP.v };
  for (const [name, file, to, changed] of [['r_lib', 'lib/counter.v', 'lib/ticks.v', 'ice'], ['r_own', 's3/counter.v', 's3/ticks.v', 's3']]) {
    await project(name, files);
    await ok('edit_circuit', { project: name, path: BENCH, operations: [{ op: 'set', id: part(await all(name), 'ice').id, modules: ['counter'] }] });
    const had = await all(name);
    await renameModule(P, name, 'counter', 'ticks', { file, to });
    const now = await all(name), other = changed === 'ice' ? 's3' : 'ice';
    assert.deepEqual(under(now, other), under(had, other), name);
    assert.deepEqual(part(now, other), part(had, other), name);
    assert.equal(now[`${changed}/top.v`], TOP.v.replace('counter', 'ticks'), name);
    assert.deepEqual(part(now, 'ice').modules, [changed === 'ice' ? 'ticks' : 'counter'], name);
    assert.ok(now[to] && !now[file], name);
  }
});

test('#9242 a Library module that uses a name each device has its own of: left as it is, said; one of the bench\'s own renamed alone', async () => {
  await project('r_unsure', { 's3/counter.v': COUNTER.v(1), 'ice/counter.v': COUNTER.v(2), 'lib/wrap.v': TOP.v.replace('top', 'wrap'), 'src/counter.v': COUNTER.v(3), 'src/holder.v': TOP.v.replace('top', 'holder') }, {});
  const had = await all('r_unsure');
  const r = await renameModule(P, 'r_unsure', 'counter', 'ticks', { file: 's3/counter.v', to: 's3/ticks.v' });
  assert.deepEqual(r.hdl, ['WARNING: lib/wrap.v instantiates counter, which several devices have, each its own: left as it is.']);
  assert.deepEqual([r.changed, r.moved], [['s3/ticks.v'], [['s3/counter.v', 's3/ticks.v']]]);
  const b = await renameModule(P, 'r_unsure', 'counter', 'beats', { file: 'src/counter.v', to: 'src/beats.v' });
  const now = await all('r_unsure');
  assert.equal(now['src/holder.v'], had['src/holder.v'].replace('counter', 'beats'));
  assert.deepEqual([now['ice/counter.v'], now['lib/wrap.v'], b.changed.sort()], [had['ice/counter.v'], had['lib/wrap.v'], ['src/beats.v', 'src/holder.v']]);
});

test('#9242 a symbol file of one device\'s module follows it, the other\'s stays', async () => {
  await project('r_sym', { 's3/counter.v': COUNTER.v(1), 'ice/counter.v': COUNTER.v(2) }, {});
  const sym = JSON.stringify({ format: 'silinx-symbol', version: 1, module: 'counter', pins: [] });
  for (const d of ['s3', 'ice']) await P.writeFile('r_sym', `${d}/counter.sym.json`, sym);
  await renameModule(P, 'r_sym', 'counter', 'ticks', { file: 's3/counter.v', to: 's3/ticks.v' });
  const now = await all('r_sym');
  assert.deepEqual(Object.keys(now).filter((f) => f.endsWith('.sym.json')).sort(), ['ice/counter.sym.json', 's3/ticks.sym.json']);
  assert.deepEqual([now['ice/counter.sym.json'], JSON.parse(now['s3/ticks.sym.json']).module], [sym, 'ticks']);
});

test('#9242 rename_module: a name two devices have is asked (node), both named; a place without it refused; one alone as before', async () => {
  await project('r_mcp', { 's3/counter.v': COUNTER.v(1), 's3/top.v': TOP.v, 'ice/counter.v': COUNTER.v(2), 'ice/top.v': TOP.v ,
    's3/constraints/top.ucf': 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n', 'ice/constraints/top.pcf': 'set_io clk 21\nset_io led 99\n' });
  const had = await all('r_mcp');
  let r = await call('rename_module', { project: 'r_mcp', module: 'counter', to: 'ticks' });
  assert.deepEqual([r.isError, /^'counter' is a module of (s3 and of ice|ice and of s3): say whose is renamed \(node: (s3 or ice|ice or s3)\)$/.test(r.text.replace(/^rename_module: /, ''))], [true, true], r.text);
  r = await call('rename_module', { project: 'r_mcp', module: 'counter', to: 'ticks', node: 'lib' });
  assert.match(r.text, /no module 'counter' in the Library: it is in (s3 and in ice|ice and in s3)$/);
  assert.deepEqual(await all('r_mcp'), had);
  r = await ok('rename_module', { project: 'r_mcp', module: 'counter', to: 'ticks', node: 'ice' });
  assert.equal(r.data.file, 'ice/ticks.v');
  assert.doesNotMatch(r.text, /WARNING|ERROR/);
  assert.deepEqual(under(await all('r_mcp'), 's3'), under(had, 's3'));
  // (each its own name now: not asked; both devices still check and run, no warnings)
  await ok('rename_module', { project: 'r_mcp', module: 'counter', to: 'beats' });
  const run = await ok('try_it', { project: 'r_mcp', bench: BENCH, time_ns: 1000 });
  assert.deepEqual(run.data.warnings, []);
});

test('#9242 a state diagram of one name in two devices: one renamed with its HDL, the other and its HDL as they were', async () => {
  const { newFsm } = await import('../core/fsm.js');
  await project('r_fsm', Object.fromEntries(['s3', 'ice'].map((d) => [`${d}/ctl.fsm.json`, JSON.stringify(newFsm('ctl', 'verilog'), null, 2)])), {});
  const had = await all('r_fsm');
  for (const d of ['s3', 'ice']) assert.match(had[`${d}/ctl.v`] ?? '', /module ctl\b/, d);
  await ok('rename_module', { project: 'r_fsm', module: 'ctl', to: 'seq', node: 's3' });
  const now = await all('r_fsm');
  assert.deepEqual(under(now, 'ice'), under(had, 'ice'));
  assert.deepEqual(Object.keys(under(now, 's3')).filter((f) => /\.(v|json)$/.test(f)).sort(), ['s3/seq.fsm.json', 's3/seq.v']);
  assert.deepEqual([JSON.parse(now['s3/seq.fsm.json']).name, JSON.parse(now['s3/seq.fsm.json']).generatedFile, /module seq\b/.test(now['s3/seq.v'])], ['seq', 's3/seq.v', true]);
});

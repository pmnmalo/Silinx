// The MCP server's wave configurations (#2839, #2674, server/mcp-wcfg.js), as the simulator's ⋮ ▸ Save and Load Wave
// Configuration: blinky's test bench (VHDL) saved by default (its signals, next to its source), and with dividers, a
// group, a radix and markers; read back as the wave window reads it (core/wcfg.js's placeWcfg), its signals given to
// simulate; the top's own file replaced without asking, as the wave window saves it at each change, and simulate's
// default signals its (#9136), another file replaced only when asked; a Verilog top (the prescaler); a signal the
// design has not, said and left out; the errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { readWcfg, writeWcfg } from '../core/wcfg.js';


let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const file = (rel) => fs.readFileSync(path.join(P.projectDir('b'), rel), 'utf8');

before(async () => {
  tmp = await scratchEnv('silinx-mcp-wcfg-');
  await ok('new_project_from_example', { name: 'b', example: 'blinky-fpga' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('wcfg: none yet: said, as the interface says it; simulate returns the top\'s signals', async () => {
  await fails('load_wave_config', { project: 'b' }, 'The project has no wave configuration (.wcfg) yet: save one first.');
  const sim = await ok('simulate', { project: 'b', time_ns: 100 });
  assert.deepEqual(Object.keys(sim.data.signals), ['clk', 'sw', 'btn', 'led', 'seg', 'dp', 'an']);
  assert.equal(sim.data.waves, undefined);
});

test('wcfg: saved by default: the test bench\'s signals, next to its source; loaded back the same', async () => {
  const s = await ok('save_wave_config', { project: 'b' });
  assert.equal(s.text, 'Wave configuration saved to basys2/sim/tb_top.wcfg (7 signals, 0 markers).');
  const cfg = readWcfg(file('basys2/sim/tb_top.wcfg'));
  assert.deepEqual(cfg.tops, ['tb_top']);
  assert.deepEqual(cfg.rows.map((r) => [r.path, r.type, r.radix]), [['/tb_top/clk', 'logic', 'default'], ['/tb_top/sw', 'array', 'default'],
    ['/tb_top/btn', 'array', 'default'], ['/tb_top/led', 'array', 'default'], ['/tb_top/seg', 'array', 'default'], ['/tb_top/dp', 'logic', 'default'], ['/tb_top/an', 'array', 'default']]);
  const l = await ok('load_wave_config', { project: 'b' });
  assert.equal(l.text, 'Wave configuration basys2/sim/tb_top.wcfg loaded: 7 signals, 0 markers');
  assert.deepEqual(l.data.signals, ['clk', 'sw', 'btn', 'led', 'seg', 'dp', 'an']);
  assert.deepEqual(l.data.warnings, []);
  // its signals given to simulate
  const sim = await ok('simulate', { project: 'b', time_ns: 100, signals: l.data.signals });
  assert.deepEqual(Object.keys(sim.data.signals), l.data.signals);
});

test('wcfg: dividers, a group, a radix, a bus expanded and markers; the top\'s own file replaced without asking (#9136)', async () => {
  const rows = [{ divider: 'Board' }, 'clk', { signal: 'led', radix: 'hex', expanded: true },
    { group: 'Inside', expanded: false, rows: [{ signal: 'uut/u_pre/tick', radix: 'bin' }, { divider: 'Display' }, { signal: 'uut/an', radix: 'udec' }] }];
  const s = await ok('save_wave_config', { project: 'b', rows, markers_ns: [100, 400.5] });
  assert.equal(s.text, 'Wave configuration saved to basys2/sim/tb_top.wcfg (4 signals, 2 markers).');
  const text = file('basys2/sim/tb_top.wcfg');
  assert.match(text, /<obj_property name="label">Board<\/obj_property>/);
  assert.match(text, /<obj_property name="Radix">HEXRADIX<\/obj_property>/);
  assert.match(text, /<marker time="100000000fs" label="" \/>\n {6}<marker time="400500000fs" label="" \/>/);
  const l = await ok('load_wave_config', { project: 'b', file: 'basys2/sim/tb_top' });
  assert.equal(l.text, 'Wave configuration basys2/sim/tb_top.wcfg loaded: 4 signals, 2 markers');
  assert.deepEqual(l.data.rows, [{ divider: 'Board' },
    { signal: 'clk', path: '/tb_top/clk', radix: 'default', expanded: false },
    { signal: 'led', path: '/tb_top/led', radix: 'hex', expanded: true },
    // (an instance's port: the signal it is connected to, as in the wave window)
    { group: 'Inside', expanded: false, rows: [{ signal: 'uut/tick', path: '/tb_top/uut/tick', radix: 'bin', expanded: false }, { divider: 'Display' },
      { signal: 'an', path: '/tb_top/an', radix: 'udec', expanded: false }] }]);
  assert.deepEqual(l.data.markers_ns, [100, 400.5]);
});

test('#11681 wcfg: a marker ISim saved at 30 ns is loaded at 30 ns', async () => {
  fs.writeFileSync(path.join(P.projectDir('b'), 'basys2/sim/isim.wcfg'), `<?xml version="1.0" encoding="UTF-8"?>
<wave_config>
   <WVObjectSize size="1" />
   <wave_markers>
      <marker time="30000000" label="" />
   </wave_markers>
   <wvobject fp_name="/tb_top/clk" type="logic" db_ref_id="1">
      <obj_property name="ElementShortName">clk</obj_property>
      <obj_property name="ObjectShortName">clk</obj_property>
   </wvobject>
</wave_config>
`);
  const l = await ok('load_wave_config', { project: 'b', file: 'basys2/sim/isim.wcfg' });
  assert.deepEqual([l.data.signals, l.data.markers_ns, l.data.warnings], [['clk'], [30], []]);
  fs.rmSync(path.join(P.projectDir('b'), 'basys2/sim/isim.wcfg'));
});

test('wcfg: simulate returns the saved waves\' signals by default, as the wave window opens with them (#9136)', async () => {
  const sim = await ok('simulate', { project: 'b', time_ns: 100 });
  assert.deepEqual(Object.keys(sim.data.signals), ['clk', 'led', 'uut/tick', 'an']);
  assert.equal(sim.data.waves, 'basys2/sim/tb_top.wcfg');
  // (the signals asked for: those)
  const asked = await ok('simulate', { project: 'b', time_ns: 100, signals: ['sw'] });
  assert.deepEqual([Object.keys(asked.data.signals), asked.data.waves], [['sw'], undefined]);
});

test('wcfg: another name, a Verilog top (blinky\'s prescaler); the module\'s own file offered first', async () => {
  const s = await ok('save_wave_config', { project: 'b', top: 'prescaler', file: 'waves/pre' });
  assert.equal(s.text, 'Wave configuration saved to waves/pre.wcfg (7 signals, 0 markers).');
  // (another file than the top's own: replaced only when asked)
  await fails('save_wave_config', { project: 'b', top: 'prescaler', file: 'waves/pre' }, 'waves/pre.wcfg already exists: overwrite: true to replace it');
  const own = await ok('save_wave_config', { project: 'b', top: 'prescaler', rows: ['tick'] });
  assert.equal(own.data.file, 'basys2/src/prescaler.wcfg');
  assert.equal((await ok('load_wave_config', { project: 'b', top: 'prescaler' })).text, 'Wave configuration basys2/src/prescaler.wcfg loaded: 1 signal, 0 markers');
});

test('wcfg: a signal the design has not: said, left out (as the wave window)', async () => {
  fs.writeFileSync(path.join(P.projectDir('b'), 'basys2/sim/other.wcfg'), writeWcfg({ tops: ['tb_top'], rows: [{ kind: 'sig', path: '/tb_top/clk' }, { kind: 'sig', path: '/tb_top/gone' }], markers: [] }));
  const l = await ok('load_wave_config', { project: 'b', file: 'basys2/sim/other.wcfg' });
  assert.equal(l.text, 'WARNING: /tb_top/gone is not a signal of this design: not shown\nWave configuration basys2/sim/other.wcfg loaded: 1 signal, 0 markers');
  assert.deepEqual([l.data.signals, l.data.missing], [['clk'], ['/tb_top/gone']]);
});

test('#11367 the waves saved with a signal of a generate, of a VHDL block and of an instance in one: simulate returns them by default, by the names it takes', async () => {
  await ok('new_project', { name: 'g', start: 'circuit' });
  await ok('write_file', { project: 'g', path: 'tb.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity s is port (i : in std_logic); end; architecture x of s is signal k : std_logic; begin k <= i; end;
library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is signal c : std_logic := '0'; begin c <= '1' after 5 ns;
g: for i in 0 to 1 generate signal t : std_logic; begin t <= c; u: entity work.s port map (i => t); end generate;
b1: block signal w : std_logic; begin w <= c; u: entity work.s port map (i => w); end block; end;` });
  const names = ['c', 'g[1].t', 'g[1].u/k', 'b1.w', 'b1.u/k'], at = { project: 'g', top: 'tb' };
  await ok('save_wave_config', { ...at, rows: names });
  const l = await ok('load_wave_config', at);
  assert.deepEqual([l.data.signals, l.data.rows.map((r) => r.signal), l.data.warnings], [names, names, []]);
  const s = await ok('simulate', { ...at, time_ns: 20 });
  assert.deepEqual([Object.keys(s.data.signals), s.data.waves], [names, 'tb.wcfg']);
  // (#11325: a file saved before the block's label was in its signals' names)
  fs.writeFileSync(path.join(P.projectDir('g'), 'tb.wcfg'), writeWcfg({ tops: ['tb'], rows: ['/tb/w', '/tb/u/k'].map((p) => ({ kind: 'sig', path: p })), markers: [] }));
  assert.deepEqual(Object.keys((await ok('simulate', { ...at, time_ns: 20 })).data.signals), ['b1.w', 'b1.u/k']);
});

test('wcfg: the errors', async () => {
  await fails('save_wave_config', { project: 'b', file: '../x' }, '\'../x\' is not a valid file name (letters, digits, _ . - and folders; .wcfg).');
  await fails('save_wave_config', { project: 'b', file: 'n.wcfg', rows: ['nosuch'] }, 'rows[0]: signal \'nosuch\' not found');
  await fails('save_wave_config', { project: 'b', file: 'n.wcfg', rows: [{ signal: 'clk', radix: 'real' }] }, 'rows[0].radix: one of default, bin, hex, oct, udec, sdec, c1dec, ascii');
  await fails('save_wave_config', { project: 'b', file: 'n.wcfg', rows: [{ group: 'a', rows: [{ group: 'b' }] }] }, 'rows[0].rows[0]: a group in a group (the wave window has one level)');
  await fails('save_wave_config', { project: 'b', file: 'n.wcfg', markers_ns: [-1] }, 'markers_ns: times in ns, from 0');
  await fails('load_wave_config', { project: 'b', file: 'nosuch' }, 'no wave configuration \'nosuch\' in the project (basys2/sim/tb_top.wcfg, basys2/sim/other.wcfg, basys2/src/prescaler.wcfg, waves/pre.wcfg)');
  fs.writeFileSync(path.join(P.projectDir('b'), 'basys2/sim/bad.wcfg'), '{}');
  await fails('load_wave_config', { project: 'b', file: 'basys2/sim/bad.wcfg' }, 'the wave configuration was not loaded: not a wave configuration (no <wave_config>)');
  assert.equal(fs.existsSync(path.join(P.projectDir('b'), 'n.wcfg')), false);
});

test('#11361 wcfg: a bus in one\'s complement saved and loaded back so', async () => {
  await ok('save_wave_config', { project: 'b', file: 'ones', rows: [{ signal: 'led', radix: 'c1dec' }, 'clk'] });
  assert.deepEqual((await ok('load_wave_config', { project: 'b', file: 'ones' })).data.rows.map((r) => [r.signal, r.radix]), [['led', 'c1dec'], ['clk', 'default']]);
});

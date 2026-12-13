// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's modules and their uses, its instances (#7198, core/module-uses.js): each module once, its uses counted from
// the HDL's instances and the circuits' chips (a circuit whose HDL is compiled counted once, by its HDL), an unused one
// none; the instance tree to any depth, a module holding itself a leaf; the examples' tops.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile } from '../core/compile.js';
import { moduleUses, instanceTree, usesLine, usedModules, ownModule, deviceTops, useText } from '../core/module-uses.js';

const V = (name, body = 'y <= a;', decl = '') => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${name} is port (a : in std_logic; y : out std_logic); end ${name};\narchitecture r of ${name} is ${decl}begin ${body} end r;\n`;
const SRC = [{ path: 'src/top.vhd', text: V('top', 'u1 : entity work.mid port map (a, open); u2 : entity work.mid port map (a, y);') },
  { path: 'src/mid.vhd', text: V('mid', 'x : entity work.leaf port map (a, y);') }, { path: 'src/leaf.vhd', text: V('leaf') }, { path: 'src/spare.vhd', text: V('spare') }];

test('#7198 moduleUses: each module once, its uses by the HDL\'s instances and the bench\'s chips; an unused one none', () => {
  const lib = compile(SRC);
  const bench = { name: 'bench', parts: [{ id: 'U1', type: 'module:mid', x: 0, y: 0 }, { id: 'U2', type: 'module:spare', label: 'sp', x: 0, y: 0 }, { id: 'S1', type: 'logic-switch', x: 0, y: 0 }] };
  const u = moduleUses(lib, { circuits: { 'bench.circ.json': bench } });
  assert.deepEqual(u.map(usesLine), ['leaf ×1 (x in mid)', 'mid ×3 (u1 in top, u2 in top, U1 in bench.circ.json)', 'spare ×1 (sp in bench.circ.json)', 'top ×0']);
  assert.deepEqual(u.find((x) => x.name === 'top'), { name: 'top', file: 'src/top.vhd', uses: [] });
  // (a circuit whose module is compiled: its chips counted once, by its HDL's instances)
  const circ = { name: 'top', parts: [{ id: 'U9', type: 'module:leaf', x: 0, y: 0 }] };
  assert.equal(usesLine(moduleUses(lib, { circuits: { 'src/top.circ.json': circ } }).find((x) => x.name === 'leaf')), 'leaf ×1 (x in mid)');
  // (the project's own modules only)
  assert.deepEqual(moduleUses(lib, { modules: ['leaf', 'MID'] }).map((x) => x.name), ['leaf', 'mid']);
});

test('#7198 instanceTree: the instances to any depth, in the Design pane\'s order; a module holding itself a leaf; an unknown top none', () => {
  const lib = compile(SRC);
  assert.deepEqual(instanceTree(lib, 'top'), [
    { instance: 'u1', module: 'mid', children: [{ instance: 'x', module: 'leaf', children: [] }] },
    { instance: 'u2', module: 'mid', children: [{ instance: 'x', module: 'leaf', children: [] }] }]);
  assert.deepEqual(instanceTree(lib, 'nothere'), []);
  const loop = compile([{ path: 'a.v', text: 'module a(input x); b u(x); endmodule\nmodule b(input x); a v(x); endmodule\n' }]);
  assert.deepEqual(instanceTree(loop, 'a'), [{ instance: 'u', module: 'b', children: [{ instance: 'v', module: 'a', children: [] }] }]);
});

test('#7198 the examples: every top\'s tree and every module counted, the top unused', () => {
  const root = path.join(import.meta.dirname, '..', 'examples');
  for (const e of ['pong-fpga', 'clock-fpga', 'stopwatch-fpga']) {
    const pj = JSON.parse(fs.readFileSync(path.join(root, e, 'silinx.json'), 'utf8'));
    const lib = compile(pj.files.filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang)).map((f) => ({ path: f.path, text: fs.readFileSync(path.join(root, e, f.path), 'utf8') })));
    const u = moduleUses(lib), top = u.find((x) => x.name.toLowerCase() === String(pj.top).toLowerCase());
    assert.deepEqual(top.uses, [], `${e}: its top unused`);
    const seen = new Set(), walk = (t) => { for (const r of t) { seen.add(r.module.toLowerCase()); walk(r.children); } };
    walk(instanceTree(lib, pj.top));
    for (const m of u.filter((x) => x.uses.length)) assert.ok(seen.has(m.name.toLowerCase()) || m.uses.every((x) => !seen.has(x.in.toLowerCase())), `${e}: ${m.name}`);
  }
});

test('#7198 the MCP\'s project_info: the modules with their uses, the instances under the bench (its device\'s top, its chips)', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project_from_example', { name: 'pp', example: 'pong-fpga' });
    const r = await call('project_info', { project: 'pp' });
    // (pong the device's top: used there, #7531; its constraints file a row of the device, #8069)
    assert.deepEqual(r.data.modules.map((m) => [m.name, m.uses.length]), [['debounce', 4], ['pong', 1], ['sevenseg', 1]]);
    assert.deepEqual(r.data.modules.find((m) => m.name === 'pong').uses, [{ in: 'basys2', instance: null, top: true }]);
    const lines = r.text.split('\n');
    assert.ok(lines.includes('  modules (their uses): debounce (debounce.v) ×4; pong (pong.v) ×1; sevenseg (sevenseg.v) ×1'), lines.join('\n'));
    const at = lines.indexOf('  instances (the Design pane\'s Hierarchy):');
    assert.deepEqual(lines.slice(at + 1, at + 11), ['    pp (bench.circ.json)', '      Basys2 (xc3s250e-4-cp132)', '        pong (top)', '          db1 : debounce', '          db2 : debounce',
      '          dbL : debounce', '          dbR : debounce', '          display : sevenseg', '        pong.ucf (constraints: I/O Pin Planning)', '  stored in the folder <workspace>/pp on the disk; last back-up: none recorded']);
    assert.deepEqual(r.data.instances.children[0].children[0].children.map((x) => `${x.instance}:${x.module}`), ['db1:debounce', 'db2:debounce', 'dbL:debounce', 'dbR:debounce', 'display:sevenseg']);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7396: only the instances in a module a top uses counted; #7397: a project's own module, none of Silinx's
// #7531 (the maintainer's decision, "devia ser ×3"): a Library module bool, the top of two devices (xc3s250e, F2) and a chip
// U2 of the bench: one use per place, each named; a device counted once; the instances inside modules as before
test('#7531 moduleUses with the devices\' tops: bool the top of xc3s250e and F2 and a chip U2 on the bench, ×3', () => {
  const BOOL = { path: 'lib/bool.vhd', lang: 'vhdl', text: 'entity bool is port (a, b : in bit; y : out bit); end bool;\narchitecture r of bool is begin y <= a and b; end r;\n' };
  const WRAP = { path: 'F2/src/wrap.vhd', lang: 'vhdl', text: 'entity wrap is port (a : in bit; y : out bit); end wrap;\narchitecture r of wrap is begin u : entity work.bool port map (a, a, y); end r;\n' };
  const lib = compile([BOOL, WRAP]);
  const bench = { parts: [{ id: 'U2', type: 'module:bool', label: 'U2' }, { id: 'F1', type: 'fpga-basys2', label: 'xc3s250e', module: 'bool' }, { id: 'F2', type: 'fpga-basys2', label: 'F2', module: 'bool' }] };
  const tops = deviceTops([{ id: 'xc3s250e', module: 'bool' }, { id: 'F2', module: 'bool' }]);
  assert.deepEqual(tops, [{ node: 'xc3s250e', module: 'bool' }, { node: 'F2', module: 'bool' }]);
  const used = usedModules(lib, tops.map((t) => t.module));
  const bool = (opts) => moduleUses(lib, { used, circuits: { 'bench.circ.json': bench }, ...opts }).find((u) => u.name === 'bool');
  assert.equal(usesLine(bool({ tops })), 'bool ×3 (top of xc3s250e, top of F2, U2 in bench.circ.json)');
  assert.deepEqual(bool({ tops }).uses.map(useText), ['top of xc3s250e', 'top of F2', 'U2 in bench.circ.json']);
  // (before: its chip alone, ×1)
  assert.equal(bool({}).uses.length, 1);
  // (a device named twice counted once; a node with no top none; a single device's own top; F2's top wrap: bool inside it)
  assert.equal(bool({ tops: [...tops, { node: 'F2', module: 'bool' }, { node: 'X', module: null }] }).uses.length, 3);
  assert.deepEqual(deviceTops([{ id: 'basys2' }], 'top'), [{ node: 'basys2', module: 'top' }]);
  assert.deepEqual(deviceTops([{ id: 'a' }, { id: 'b', module: 'm' }], 'top'), [{ node: 'b', module: 'm' }]);
  const t2 = deviceTops([{ id: 'xc3s250e', module: 'bool' }, { id: 'F2', module: 'wrap' }]);
  const u2 = moduleUses(lib, { used: usedModules(lib, t2.map((t) => t.module)), circuits: { 'bench.circ.json': bench }, tops: t2 });
  assert.deepEqual(u2.map(usesLine), ['bool ×3 (u in wrap, top of xc3s250e, U2 in bench.circ.json)', 'wrap ×1 (top of F2)']);
  // (the bench's own HDL compiled, as the interface's, #7531: no device's top, its chips counted once, as its circuit's)
  const withBench = compile([BOOL, WRAP, { path: 'bench.vhd', lang: 'vhdl', text: 'entity bench is end bench;\narchitecture r of bench is signal a, y : bit; begin U2 : entity work.bool port map (a, a, y); end r;\n' }]);
  assert.ok(withBench.modules.has('bench'));
  const b = (u) => moduleUses(withBench, { used: usedModules(withBench, u), circuits: { 'bench.circ.json': { ...bench, name: 'bench' } }, tops: tops.slice(0, 1) }).find((x) => x.name === 'bool');
  assert.equal(usesLine(b(['bool'])), 'bool ×2 (top of xc3s250e, U2 in bench.circ.json)');
  // (the bench a top: its HDL's instance counted, its circuit not again)
  assert.equal(usesLine(b(['bool', 'bench'])), 'bool ×2 (u2 in bench, top of xc3s250e)');
});

test('#7396 #7397 usedModules: a top and every module under it; moduleUses\'s used counts their instances alone; ownModule: the project\'s', () => {
  const lib = compile([{ path: 'src/leaf.vhd', text: V('leaf') },
    { path: 'src/top.vhd', text: V('top', 'u1 : entity work.leaf port map (a, open); u2 : entity work.leaf port map (a, y);') },
    { path: 'src/orphan.vhd', text: V('orphan', 'u3 : entity work.leaf port map (a, y);') }]);
  const used = usedModules(lib, ['top', null]);
  assert.deepEqual([...used].sort(), ['leaf', 'top']);
  assert.deepEqual(moduleUses(lib, { used }).map(usesLine), ['leaf ×2 (u1 in top, u2 in top)', 'orphan ×0', 'top ×0']);
  assert.deepEqual(moduleUses(lib).map((u) => u.uses.length), [3, 0, 0], 'none given: every instance, as before');
  const files = new Set(['src/top.vhd', 'src/top.sch.json']);
  assert.equal(ownModule({ name: 'top', file: 'src/top.vhd' }, { files }), true);
  assert.equal(ownModule({ name: 'ADD8', file: 'lib/ADD8.vhd' }, { files }), false, 'a palette symbol\'s composition: not a project file');
  const drawingOf = (f) => (f === 'src/top.vhd' ? 'src/top.sch.json' : null);
  assert.deepEqual(['top', 'top_add'].map((name) => ownModule({ name, file: 'src/top.vhd' }, { files, drawingOf })), [true, false], 'a drawing\'s HDL: its own module only');
});

test('#7396 #7397 the MCP\'s project_info: the instances a top uses, none of Silinx\'s modules, as the Design pane\'s Modules', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-7396-');
  try {
    const P = await import('../server/projects.js');
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project', { name: 'ou', board: 'basys2' });
    await P.writeFile('ou', 'basys2/src/leaf.vhd', V('leaf'));
    await P.writeFile('ou', 'basys2/src/top.vhd', V('top', 'u1 : entity work.leaf port map (a, open); u2 : entity work.leaf port map (a, y);'));
    await P.writeFile('ou', 'basys2/src/orphan.vhd', V('orphan', 'u3 : entity work.leaf port map (a, y);'));
    await call('set_top', { project: 'ou', top: 'top' });
    const r = await call('project_info', { project: 'ou' });
    assert.ok(r.text.split('\n').includes('  modules (their uses): leaf (leaf.vhd) ×2; orphan (orphan.vhd) ×0; top (top.vhd) ×1'), r.text);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7415: each module's source as its Modules row names it, a drawn one's its drawing (traffic-fpga: traffic.fsm.json,
// lamps.bool.json), an HDL one's its file; project_info's data and its line
test('#7415 the MCP\'s project_info: each module\'s source, its drawing or its HDL file, as the Modules\' rows', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-7415-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project_from_example', { name: 'tf', example: 'traffic-fpga' });
    const r = await call('project_info', { project: 'tf' });
    assert.deepEqual(r.data.modules.map((m) => [m.name, m.source.split('/').pop()]), [['lamps', 'lamps.bool.json'], ['sevenseg', 'sevenseg.v'], ['timer', 'timer.vhd'], ['top', 'top.vhd'], ['traffic', 'traffic.fsm.json']]);
    assert.ok(r.text.split('\n').includes('  modules (their uses): lamps (lamps.bool.json) ×1; sevenseg (sevenseg.v) ×1; timer (timer.vhd) ×1; top (top.vhd) ×1; traffic (traffic.fsm.json) ×1'), r.text);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7418: a module's chip on the bench a virtual chip, its row in project_info's instances `[virtual]` (was [chip])
test('#7418 the MCP\'s project_info: a virtual chip on the bench, its row [virtual]', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-7418-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project_from_example', { name: 'vc', example: 'traffic-fpga' });
    await call('project_info', { project: 'vc' });
    await call('edit_circuit', { project: 'vc', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:lamps', at: [0, 60] }] });
    const r = await call('project_info', { project: 'vc' });
    const row = r.text.split('\n').find((l) => / : lamps \[/.test(l));
    assert.match(row ?? '', /^ +U\d+ : lamps \[virtual\]$/, r.text);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7429: the MCP's project_info as the Design pane's one tree: the Library's modules on a line of their own, with their
// uses, the devices' and the bench's on theirs; data's modules say which are the Library's
test('#7429 the MCP\'s project_info: the Library\'s modules apart, with their uses; the device\'s as before', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-lib-');
  try {
    const { handle } = await import('../server/mcp.js');
    const P = await import('../server/projects.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project_from_example', { name: 'pl', example: 'pong-fpga' });
    await P.renameFile('pl', 'basys2/src/debounce.v', 'lib/debounce.v');
    const r = await call('project_info', { project: 'pl' });
    const lines = r.text.split('\n');
    assert.ok(lines.includes('  library (lib/, its modules\' uses): debounce (debounce.v) ×4'), lines.join('\n'));
    assert.ok(lines.includes('  modules (their uses): pong (pong.v) ×1; sevenseg (sevenseg.v) ×1'), lines.join('\n'));
    assert.deepEqual(r.data.modules.map((m) => [m.name, m.uses.length, !!m.library]), [['debounce', 4, true], ['pong', 1, false], ['sevenseg', 1, false]]);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7575: the bench's own modules (src/) apart in project_info, as the Design pane's bench row: on a line of their own, with
// their uses (a virtual chip's), data's modules marked bench; its chip in the instances [virtual]; none of the device's
test('#7575 the MCP\'s project_info: the bench\'s own modules apart, with their uses; its chip [virtual]', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-7575-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project_from_example', { name: 'bo', example: 'gates-fpga' });
    await call('write_file', { project: 'bo', path: 'src/helper.v', text: 'module helper(input a, output y);\n  assign y = a;\nendmodule\n' });
    await call('write_file', { project: 'bo', path: 'src/spare.v', text: 'module spare(input a, output y);\n  assign y = a;\nendmodule\n' });
    await call('edit_circuit', { project: 'bo', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:helper', at: [0, 60] }] });
    const r = await call('project_info', { project: 'bo' });
    const lines = r.text.split('\n');
    assert.ok(lines.includes('  bench (src/, its own modules\' uses): helper (helper.v) ×1; spare (spare.v) ×0'), lines.join('\n'));
    assert.ok(lines.includes('  modules (their uses): gates (gates.sch.json) ×1'), lines.join('\n'));
    assert.deepEqual(r.data.modules.map((m) => [m.name, !!m.bench]), [['gates', false], ['helper', true], ['spare', true]]);
    assert.ok(lines.some((l) => /^ +U\d+ : helper \[virtual\]$/.test(l)), r.text);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7492: a Library module where it is used, in the MCP's project_info's instances (the Design pane's tree): instantiated by
// a device's top, its rows tagged [Library]; a virtual chip of it on the bench too; listed by a device whose top does not
// instantiate it (a microcontroller's drawn module), a row of its own under that device
test('#7492 project_info\'s instances: a Library module under the device and the bench that use it, tagged', async () => {
  const fsp = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-module-uses-7492-');
  try {
    const { handle } = await import('../server/mcp.js');
    const P = await import('../server/projects.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    const lines = async (p) => { const t = (await call('project_info', { project: p })).text.split('\n'); return t.slice(t.indexOf('  instances (the Design pane\'s Hierarchy):') + 1); };
    // (pong's debounce in the Library: its four instances tagged; a chip of it on the bench too)
    await call('new_project_from_example', { name: 'lu', example: 'pong-fpga' });
    await P.renameFile('lu', 'basys2/src/debounce.v', 'lib/debounce.v');
    const bench = JSON.parse(await P.readFile('lu', 'bench.circ.json'));
    bench.parts.push({ id: 'U9', type: 'module:debounce', x: 0, y: 400 });
    await P.writeFile('lu', 'bench.circ.json', JSON.stringify(bench, null, 2));
    const l = await lines('lu');
    assert.ok(l.includes('          db1 : debounce [Library]') && l.includes('          display : sevenseg'), l.join('\n'));
    assert.ok(l.includes('      U9 : debounce [virtual] [Library]'), l.join('\n'));
    // (uart-avr's Uno lists a Library drawing its program does not instantiate: its row under the Uno)
    await call('new_project_from_example', { name: 'lv', example: 'uart-avr' });
    const fs = await import('node:fs');
    await P.writeFile('lv', 'lib/traffic.fsm.json', fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
    const b2 = JSON.parse(await P.readFile('lv', 'bench.circ.json'));
    b2.parts.find((p) => p.label === 'uno').modules = ['traffic'];
    await P.writeFile('lv', 'bench.circ.json', JSON.stringify(b2, null, 2));
    const v = await lines('lv');
    const at = v.findIndex((x) => /^ {6}uno\b/.test(x));
    assert.ok(at >= 0 && v[at + 1] === '        traffic [Library]', v.join('\n'));
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
});

// #7958 regression: a project with no device, its bench's own node (kind design) no device: its top no device's, nothing
// counted (Remove said "lights is used 2 times: as design's top, as null's top"); its devices' tops still counted beside it
test('#7958 deviceTops: a bench holding no device\'s own node is no device; a device beside it still one', () => {
  assert.deepEqual(deviceTops([{ id: 'design', kind: 'design', module: 'lights' }], 'lights'), []);
  assert.deepEqual(deviceTops([{ id: 'design', kind: 'design' }], 'lights'), []);
  assert.deepEqual(deviceTops([{ id: 'design', kind: 'design', module: 'x' }, { id: 'basys2', board: 'basys2' }], 'top'), [{ node: 'basys2', module: 'top' }]);
});

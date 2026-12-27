// Two devices of a bench whose modules have the same name (#10308): each compiled from its own folder's module, then the
// Library's, then the rest of the project's (core/device-sources.js); the Library's modules a device lists found though
// another device has the name (core/bench-fpga-project.js listedFiles, core/rename-module.js projectModules `all`); each
// node's own ports in the bench's plan and check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceScopes } from '../core/drawing-code.js';
import { sourcesOfTop, devicesWith, withoutTwins, declaredNames, deviceSources, nodeSources, filesDeclaring, deviceModuleFile, placeSources } from '../core/device-sources.js';
import { listedFiles } from '../core/bench-fpga-project.js';
import { projectModules } from '../core/rename-module.js';
import { loneDevice } from '../core/import-source.js';
import { systemPlan } from '../core/bench-build.js';
import { checkSystem } from '../core/bench-check.js';
import { normalizeSystem } from '../core/bench-doc.js';

const v = (path, name = 'top', body = '') => ({ path, lang: 'verilog', text: `module ${name}(input clk, output led);\n${body}endmodule\n` });
const vhd = (path, text) => ({ path, lang: 'vhdl', text });
const paths = (l) => l.map((s) => s.path);

test('#10308 the names a source declares: entities, architectures, packages, modules; not instances, comments nor strings', () => {
  assert.deepEqual([...declaredNames(vhd('a.vhd', `library ieee;
-- entity commented is
entity Top is end entity Top;
architecture rtl of Top is
  component other is end component;
begin
  u : entity work.sub port map (clk => clk);
  assert false report "entity said is" severity note;
end architecture rtl;
package body P is end package body P;
`))].sort(), ['p', 'top']);
  assert.deepEqual([...declaredNames({ lang: 'verilog', text: '// module c1;\n/* module c2; */\nmodule automatic Top; sub u(); initial $display("module c3 \\" module c4"); endmodule\npackage pk; endpackage\ninterface bus; endinterface\nclass c; virtual interface other v; endclass\n' })].sort(), ['bus', 'pk', 'top']);
  assert.deepEqual([...declaredNames({ lang: 'verilog' })], []);
});

test('#10308 a device\'s sources: its folder\'s module, else the Library\'s, else another\'s; an architecture apart goes with its entity', () => {
  const all = [v('fa/top.v'), v('fa/sub.v', 'sub'), v('lib/sub.v', 'SUB'), v('fb/top.v'), v('fc/sub.v', 'sub'), v('fc/only.v', 'only')];
  assert.deepEqual(paths(deviceSources(all, 'fa')), ['fa/top.v', 'fa/sub.v', 'fc/only.v']);
  assert.deepEqual(paths(deviceSources(all, 'FB')), ['lib/sub.v', 'fb/top.v', 'fc/only.v']);
  const split = [vhd('fa/top.vhd', 'entity top is end top;'), vhd('fa/top_rtl.vhd', 'architecture rtl of top is begin end rtl;'),
    vhd('fb/top.vhd', 'entity top is end top;'), vhd('fb/top_rtl.vhd', 'architecture rtl of top is begin end rtl;')];
  assert.deepEqual(paths(deviceSources(split, 'fa')), ['fa/top.vhd', 'fa/top_rtl.vhd']);
  // (nothing left out: the same array, so that what was compiled from it is kept; a device alone, no id, too)
  assert.equal(deviceSources(all, null), all);
  const apart = [v('fa/a.v', 'a'), v('fb/b.v', 'b')];
  assert.equal(deviceSources(apart, 'fa'), apart);
});

// a source's code left, its blank lines out: [line number, text]
const left = (s) => s.text.split('\n').map((t, i) => [i + 1, t.trimEnd()]).filter(([, t]) => t.trim());

test('#10308 a file of two modules, one of them of a taken name, Verilog: that one alone gives way, the other on its lines; the directives kept', () => {
  const top = v('a/top.v', 'top', '  mux m();\n  debounce d();\n'), mux = v('a/mux.v', 'mux');
  const utils = { path: 'lib/utils.v', lang: 'verilog', role: 'design', text: `\`timescale 1ns / 1ps
// the endmodule of a comment
(* keep = "endmodule" *)
module mux(input a);
\`define WIDE \\
  8
  // endmodule
  initial $display("endmodule");
\`include "body.vh"
\`ifdef SIM
endmodule
\`endif

module debounce(input a); wire [\`WIDE-1:0] w; endmodule
` };
  const got = deviceSources([top, mux, utils], 'a');
  assert.deepEqual(paths(got), ['a/top.v', 'a/mux.v', 'lib/utils.v']);
  assert.deepEqual(left(got[2]), [[1, '`timescale 1ns / 1ps'], [2, '// the endmodule of a comment'], [5, '`define WIDE \\'], [6, '  8'], [10, '`ifdef SIM'], [12, '`endif'],
    [14, 'module debounce(input a); wire [`WIDE-1:0] w; endmodule']]);
  assert.deepEqual([got[0], got[1], got[2].role, got[2].text.length], [top, mux, 'design', utils.text.length]);
  // (another device's file, a module more in it needed by none; one with nothing but the taken module's left out)
  const other = { path: 'b/top.v', lang: 'verilog', text: 'module top; endmodule\nmodule spare; endmodule\n' };
  assert.deepEqual(deviceSources([top, other, v('b/mux.v', 'top')], 'a').map((s) => [s.path, left(s).map(([n]) => n)]), [['a/top.v', [1, 2, 3, 4]], ['b/top.v', [2]]]);
  // (its macros kept for the files after it)
  assert.deepEqual(paths(deviceSources([mux, { path: 'lib/m.v', lang: 'verilog', text: '`define W 8\nmodule mux; endmodule\n' }], 'a')), ['a/mux.v', 'lib/m.v']);
});

test('#10308 the same in VHDL: an entity goes with its context clauses, its architectures and configurations; a package beside it stays', () => {
  const own = vhd('a/mux.vhd', 'entity mux is end mux;\narchitecture rtl of mux is begin end rtl;');
  const utils = vhd('lib/utils.vhd', `library ieee;
use ieee.std_logic_1164.all;
package utils is
  component mux is end component;
  function f return integer;
end utils;
package body utils is
  function f return integer is begin return 1; end;
end package body;

library ieee; use ieee.std_logic_1164.all;
entity mux is port (q : out std_logic); end entity;
architecture rtl of mux is
  signal s : character := '"';   -- end rtl;
  function g return integer is begin return 1; end function g;
begin
  p : process begin report "end rtl;"; wait; end process;
end architecture rtl;
configuration c of mux is for rtl end for; end c;
library ieee;
use work.utils.all;
entity debounce is end;
architecture rtl of debounce is begin m : entity work.mux port map (q => open); end;
`);
  const lines = (sources, id) => left(deviceSources(sources, id).find((s) => s.path === 'lib/utils.vhd')).map(([n]) => n);
  assert.deepEqual(lines([own, utils], 'a'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 20, 21, 22, 23]);
  // (a package of the device's own: the Library's and its body)
  assert.deepEqual(lines([vhd('a/p.vhd', 'package Utils is end Utils;'), utils], 'a'), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  // (an architecture alone of the device's, of the Library's entity: the Library's architectures only)
  assert.deepEqual(lines([vhd('a/rtl.vhd', 'architecture mine of mux is begin end mine;'), utils], 'a'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 20, 21, 22, 23]);
  const inst = vhd('lib/q.vhd', 'package q is new work.g generic map (n => 1);\nentity e is end e;\n');
  assert.deepEqual(left(deviceSources([vhd('a/q.vhd', 'package q is end q;'), inst], 'a')[1]), [[2, 'entity e is end e;']]);
});

test('#10308 no module of two sources: of two other devices\' the last one\'s; two of one folder both stay (said redefined); a unit with no end stays', () => {
  const all = [v('fa/top.v'), v('fb/mux.v', 'mux'), v('fc/x.v', 'x'), v('fc/mux.v', 'mux')];
  assert.deepEqual(paths(deviceSources(all, 'fa')), ['fa/top.v', 'fc/x.v', 'fc/mux.v']);
  const twice = [v('fa/top.v'), v('fa/old/top.v')];
  assert.equal(deviceSources(twice, 'fa'), twice);
  const half = [v('fa/top.v'), { path: 'lib/half.v', lang: 'verilog', text: 'module top(input a);\n' }];
  assert.equal(deviceSources(half, 'fa'), half);
});

test('#10308 a device\'s build takes its sources as its run; another project all of them', () => {
  const all = [v('fa/top.v'), v('lib/top.v')], onBench = [{ id: 'fa' }];
  assert.deepEqual(paths(nodeSources({ otherDevices: ['fb'], onBench }, all)), ['fa/top.v']);
  assert.equal(nodeSources({ onBench }, all), all);
});

test('#10308 a module\'s file for a device', () => {
  const all = [v('fa/top.v'), v('fb/top.v'), v('lib/sub.v', 'sub'), v('fb/sub.v', 'sub')];
  assert.deepEqual(filesDeclaring(all, 'TOP'), ['fa/top.v', 'fb/top.v']);
  assert.equal(deviceModuleFile(all, 'top', 'fa'), 'fa/top.v');
  assert.equal(deviceModuleFile(all, 'sub', 'fa'), 'lib/sub.v');
  assert.equal(deviceModuleFile(all, 'sub', 'fb'), 'fb/sub.v');
  assert.equal(deviceModuleFile(all, 'top', 'fc'), null);
});

test('#10308 a Library module a device lists is found though another device\'s module of its name is read after it', async () => {
  const P = { readSources: async () => [v('lib/sub.v', 'sub'), v('zz/sub.v', 'sub'), v('zz/top.v')] };
  assert.deepEqual((await projectModules(P, 'p')).map((m) => m.file), ['zz/sub.v', 'zz/top.v']);
  const all = await projectModules(P, 'p', { all: true });
  assert.deepEqual(all.map((m) => [m.name, m.file]), [['sub', 'zz/sub.v'], ['sub', 'lib/sub.v'], ['top', 'zz/top.v']]);
  assert.deepEqual(listedFiles({ id: 'fb', modules: ['sub'] }, all), { files: ['lib/sub.v'], missing: [] });
  assert.deepEqual(listedFiles({ id: 'zz', modules: ['sub'] }, all), { files: [], missing: [] });
  assert.deepEqual(listedFiles({ id: 'fb', modules: ['top'] }, all), { files: [], missing: ['top'] });
});

test('#10308 each node\'s own ports in the bench\'s plan and check, before those of its module\'s name', () => {
  const p = (name) => [{ name, dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 1 }];
  const node = (id, clk) => ({ id, kind: 'fpga', board: 'basys2', module: 'top', pins: { [clk]: 'B8', led: 'M5' }, interfaces: [{ name: 'g', kind: 'gpio', dir: 'in', pins: [clk] }] });
  const sys = normalizeSystem({ nodes: [node('fa', 'clk'), node('fb', 'mclk')] });
  const nodePorts = { fa: p('clk'), fb: p('mclk') };
  const errors = (ctx) => checkSystem(sys, ctx).filter((d) => d.severity === 'error').map((d) => d.message);
  assert.deepEqual(errors({ modules: { top: p('mclk') } }), ['fa.g: clk is no port of top']);
  assert.deepEqual(errors({ modules: { top: p('mclk') }, nodePorts }), []);
  assert.deepEqual(systemPlan(sys, { nodePorts }).fpga.map((f) => [f.id, f.clock.port]), [['fa', 'clk'], ['fb', 'mclk']]);
});

test('#10308 a module run by its name: its own device\'s sources, several of that name the last one\'s, one of the bench\'s own the bench\'s', () => {
  const v = (path, ...mods) => ({ path, lang: 'verilog', text: mods.map((m) => `module ${m}; endmodule`).join('\n') });
  const all = [v('fa/top.v', 'top'), v('fa/tb.v', 'fa_tb'), v('fb/top.v', 'top'), v('fb/tb.v', 'fb_tb'), v('sim/both.v', 'both')], ids = ['fa', 'fb'];
  const of = (mod, at = ids) => sourcesOfTop(all, mod, at).map((s) => s.path);
  assert.deepEqual(of('fa_tb'), ['fa/top.v', 'fa/tb.v', 'fb/tb.v', 'sim/both.v']);
  assert.deepEqual(of('FB_TB'), ['fa/tb.v', 'fb/top.v', 'fb/tb.v', 'sim/both.v']);
  assert.deepEqual(of('top'), of('fb_tb'));
  // (the bench's own, #10562: its own `top` first, wherever it is among them; with none, the last device's, as a library keeps)
  assert.deepEqual(of('both'), ['fa/tb.v', 'fb/top.v', 'fb/tb.v', 'sim/both.v']);
  for (const list of [[v('src/top.v', 'top'), ...all], [...all, v('src/top.v', 'top')]]) {
    assert.deepEqual(sourcesOfTop(list, 'both', ids).map((s) => s.path).sort(), ['fa/tb.v', 'fb/tb.v', 'sim/both.v', 'src/top.v']);
    assert.ok(sourcesOfTop(list, 'fa_tb', ids).some((s) => s.path === 'fa/top.v'));
  }
  assert.equal(sourcesOfTop(all, 'none', ids), all);
  assert.equal(sourcesOfTop(all, 'fa_tb', []), all);   // (a device alone)
  assert.deepEqual([devicesWith(all, 'top', ids), devicesWith(all, 'both', ids)], [['fa', 'fb'], []]);
});

test('#10308 "redefined" is not said of two devices\' modules, nor of a device\'s and the Library\'s or the bench\'s; of one folder\'s it is', () => {
  const e = (file, was) => ({ file, message: `module 'top' redefined (previous in ${was})` });
  const errors = [e('fb/top.v', 'fa/top.v'), e('lib/top.v', 'fa/top.v'), e('fa/top2.v', 'fa/top.v'), e('src/top2.v', 'src/top.v'), { file: 'fb/top.v', message: 'another' }, e('src/top.v', 'fa/top.v')];
  assert.deepEqual(withoutTwins(errors, ['fa', 'fb']), errors.slice(2, 5));
  assert.equal(withoutTwins(errors, []), errors);
});

test('#10308 deviceScopes: a drawing sees its folder\'s module, then the Library\'s; its HDL file is not another device\'s', () => {
  const src = (path, name) => ({ path, lang: 'verilog', text: `module ${name}; endmodule` });
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: ['fa', 'fb', 'fc'].map((label, i) => ({ id: `N${i}`, type: 'fpga-basys2', x: i * 400, y: 0, label })), wires: [] });
  const pj = { name: 'p', files: [], onBench: ['fa', 'fb', 'fc'].map((id) => ({ id, kind: 'fpga', board: 'basys2', type: null })) };
  const S = deviceScopes(pj, { files: ['bench.circ.json'], texts: { 'bench.circ.json': bench } });
  assert.deepEqual(S.ids, ['fa', 'fb', 'fc']);
  const all = [src('fa/sub.v', 'sub'), src('lib/sub.v', 'sub'), src('fb/sub.v', 'sub')], make = (l) => l.at(-1).path;
  const at = S.modulesAt(all, 'shared', make);
  assert.deepEqual(['fa/top.sch.json', 'fb/top.sch.json', 'fc/top.sch.json', 'sim/x.sch.json'].map(at), ['fa/sub.v', 'fb/sub.v', 'lib/sub.v', 'shared']);
  assert.equal(S.modulesAt(all.slice(0, 1), 'shared', make)('fa/top.sch.json'), 'shared');   // (no name twice)
  assert.deepEqual(S.near(all, 'fa/sub.fsm.json').map((s) => s.path), ['fa/sub.v']);
  // (the HDL file that defines a drawing's module: in its own folder, not the Library's nor another device's; '' any)
  const file = S.hdlFile(all, { sub: {} });
  assert.deepEqual(['fa/a.fsm.json', 'fc/a.fsm.json', 'sim/a.fsm.json'].map((f) => file('sub', f)), ['fa/sub.v', null, '']);
  assert.deepEqual([S.hdlFile([all[0]], { sub: {} })('sub', 'fb/a.fsm.json'), file('other', 'fa/a.fsm.json')], [null, null]);
  // (a device's own project leaves the others' drawings out)
  const own = deviceScopes({ ...pj, otherDevices: ['fb', 'fc'] }, { files: [], texts: {} });
  assert.deepEqual(['fa/x.sch.json', 'fb/x.sch.json', 'lib/x.sch.json'].map(own.foreign), [false, true, false]);
  assert.equal(S.foreign('fb/x.sch.json'), false);
});

test('#10562 one FPGA alone on its bench: its folder\'s module before the bench\'s of its name, in its build, its drawings and a run by name', () => {
  const src = (path, name) => ({ path, lang: 'verilog', text: `module ${name}; endmodule` });
  const all = [src('basys2/src/sub.v', 'sub'), src('src/sub.v', 'sub'), src('src/other.v', 'other')], files = all.map((s) => ({ path: s.path, lang: 'verilog' }));
  const alone = { name: 'p', board: 'basys2', constraints: 'basys2/constraints/top.ucf', files, onBench: [{ id: 'basys2', kind: 'fpga', board: 'basys2', type: null }] };
  assert.equal(loneDevice(alone), 'basys2');
  assert.deepEqual(nodeSources(alone, all).map((s) => s.path), ['basys2/src/sub.v', 'src/other.v']);
  assert.deepEqual(nodeSources({ ...alone, constraints: 'top.ucf' }, all).map((s) => s.path), ['basys2/src/sub.v', 'src/other.v']);   // (its constraints elsewhere)
  const S = deviceScopes(alone, {});
  assert.deepEqual(S.ids, ['basys2']);
  const at = S.modulesAt(all, 'shared', (l) => l.at(-1).path);
  assert.deepEqual(['basys2/src/top.sch.json', 'src/x.sch.json'].map(at), ['basys2/src/sub.v', 'shared']);
  // (none: a project of before at its root, a bench of no device, of several, of a processor board)
  const none = [{ ...alone, constraints: 'constraints/top.ucf', files: files.slice(1) }, { ...alone, onBench: [] }, { ...alone, onBench: [...alone.onBench, { id: 'fb', kind: 'fpga', board: 'basys2', type: null }] }, { ...alone, onBench: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', type: null }] }, null];
  assert.deepEqual(none.map(loneDevice), none.map(() => null));
});

test('#11301 placeSources: a place runs its own module of a name several have, else the Library\'s; the others\' cut, their other modules kept', () => {
  const v = (name, x) => `module ${name}; // ${x}\nendmodule\n`;
  const srcs = ['aa/gate.v', 'bb/gate.v', 'src/gate.v', 'lib/gate.v'].map((path) => ({ path, lang: 'verilog', text: v('gate', path) + v(`only_${path.split('/')[0]}`, path) }));
  const kept = (list, name) => list.filter((s) => declaredNames(s).has(name)).map((s) => s.path);
  for (const [place, file] of [['aa', 'aa/gate.v'], ['bb', 'bb/gate.v'], ['bench', 'src/gate.v'], ['lib', 'lib/gate.v']]) {
    const own = placeSources(srcs, place, ['aa', 'bb']);
    assert.deepEqual(kept(own, 'gate'), [file], place);
    assert.equal(own.find((s) => s.path === file).text, srcs.find((s) => s.path === file).text);
    assert.deepEqual(kept(own, 'only_bb'), ['bb/gate.v'], place);
  }
  assert.deepEqual(kept(placeSources(srcs.slice(0, 1).concat(srcs[3]), 'bb', ['aa', 'bb']), 'gate'), ['lib/gate.v']);
});

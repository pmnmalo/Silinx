// Two FPGAs of a bench whose modules have the same name (#10308), through the MCP server: each its own `top` in its folder
// (as every student names it), a submodule `sub` of each, a device's own `sub` against the Library's (lib/sub), in Verilog
// and in VHDL: Try it on both engines, Simulate Bench and Simulate Device, Set as Top Module, Check Bench, and each board's
// build. Before, both ran the code of the file read last, with no warning. No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-same-name-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: !!r.isError };
};
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, `${name}: ${r.text}`); return r; };

// a module `name` of `n` flip-flops whose output `q` is the level `on`
const HDL = {
  v: (name, q, on, n) => `module ${name}(input clk, output ${q});\n  reg [${n - 1}:0] n = 0;\n  always @(posedge clk) n <= n + 1'b1;\n  assign ${q} = ${on ? "1'b1 | n[0]" : "1'b0 & n[0]"};\nendmodule\n`,
  vhd: (name, q, on, n) => `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity ${name} is port (clk : in std_logic; ${q} : out std_logic); end ${name};
architecture rtl of ${name} is\n  signal n : unsigned(${n - 1} downto 0) := (others => '0');\nbegin
  process (clk) begin if rising_edge(clk) then n <= n + 1; end if; end process;\n  ${q} <= ${on ? "'1' or n(0)" : "'0' and n(0)"};\nend rtl;\n`,
};
const OVER = {   // (a top that only holds a `sub`)
  v: 'module top(input clk, output led);\n  sub u (.clk(clk), .q(led));\nendmodule\n',
  vhd: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (clk : in std_logic; led : out std_logic); end top;\narchitecture rtl of top is\nbegin\n  u : entity work.sub port map (clk => clk, q => led);\nend rtl;\n',
};
const UCF = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';

// a project of two Basys2, fa and fb, with `files`, each its top set
async function bench(name, files) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ['fa', 'fb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [p, text] of Object.entries({ 'fa/constraints/top.ucf': UCF, 'fb/constraints/top.ucf': UCF, ...files })) await ok('write_file', { project: name, path: p, text });
  for (const node of ['fa', 'fb']) assert.equal((await ok('set_top', { project: name, node, top: 'top' })).data.node, node);
}
// the last level of the LED of each node in the run's waves
function waves(name, data) {
  const out = {}, ids = {};
  let scope = null;
  for (const l of fs.readFileSync(path.join(P.projectDir(name), data.vcd), 'utf8').split('\n')) {
    const s = /^\$scope module (\S+)/.exec(l), w = /^\$var wire 1 (\S+) led\b/.exec(l), x = /^([01])(\S+)$/.exec(l);
    if (s) scope = s[1]; else if (w) ids[w[1]] = scope; else if (x && ids[x[2]]) out[ids[x[2]]] = Number(x[1]);
  }
  return out;
}

for (const lang of ['v', 'vhd']) {
  const KINDS = {
    top: { [`fa/top.${lang}`]: HDL[lang]('top', 'led', 0, 1), [`fb/top.${lang}`]: HDL[lang]('top', 'led', 1, 2) },
    sub: { [`fa/top.${lang}`]: OVER[lang], [`fb/top.${lang}`]: OVER[lang], [`fa/sub.${lang}`]: HDL[lang]('sub', 'q', 0, 1), [`fb/sub.${lang}`]: HDL[lang]('sub', 'q', 1, 2) },
    // (fb the Library's, fa its own)
    lib: { [`fa/top.${lang}`]: OVER[lang], [`fb/top.${lang}`]: OVER[lang], [`fa/sub.${lang}`]: HDL[lang]('sub', 'q', 0, 1), [`lib/sub.${lang}`]: HDL[lang]('sub', 'q', 1, 2) },
    // (fa the Library's, fb its own, read before it)
    lib2: { [`fa/top.${lang}`]: OVER[lang], [`fb/top.${lang}`]: OVER[lang], [`lib/sub.${lang}`]: HDL[lang]('sub', 'q', 0, 1), [`fb/sub.${lang}`]: HDL[lang]('sub', 'q', 1, 2) },
  };
  for (const [kind, files] of Object.entries(KINDS)) {
    test(`#10308 two FPGAs with a ${kind} of one name, ${lang === 'v' ? 'Verilog' : 'VHDL'}: each runs its own`, async () => {
      const name = `same_${lang}_${kind}`;
      await bench(name, files);
      for (const engine of ['compiled', 'event']) {
        const r = await ok('try_it', { project: name, bench: 'bench.circ.json', time_ns: 1000, engines: { fa: engine, fb: engine } });
        assert.deepEqual([r.data.boards.fa.leds, r.data.boards.fb.leds, r.data.warnings], [[0], [1], []], engine);
      }
      for (const [top, want] of [['bench.circ.json', { fa: 0, fb: 1 }], ['bench.circ.json#fa', { fa: 0 }], ['bench.circ.json#fb', { fb: 1 }]]) {
        const r = await ok('simulate', { project: name, top, time_ns: 1000 });
        assert.deepEqual([waves(name, r.data), r.data.warnings], [want, []], top);
      }
    });
  }
}

// a bench of fa (its LED to be 0) and fb (1) run by Try it on both engines, by Simulate Bench, checked: nothing said
async function eachItsOwn(name, files, syntax = []) {
  await bench(name, files);
  for (const engine of ['compiled', 'event']) {
    const r = await ok('try_it', { project: name, bench: 'bench.circ.json', time_ns: 1000, engines: { fa: engine, fb: engine } });
    // (a registered LED's level a share of the run: 0.99, on from the first edge)
    assert.deepEqual([r.data.boards.fa.leds.map(Math.round), r.data.boards.fb.leds.map(Math.round), r.data.warnings], [[0], [1], []], engine);
  }
  const s = await ok('simulate', { project: name, top: 'bench.circ.json', time_ns: 1000 });
  assert.deepEqual([waves(name, s.data), s.data.warnings], [{ fa: 0, fb: 1 }, []]);
  const c = await ok('check_drawing', { project: name, file: 'bench.circ.json' });
  assert.deepEqual([c.data.errors, c.data.warnings.map((w) => w.message).filter((m) => !/joins no/.test(m))], [[], []]);   // (two modules of one name: legal, nothing said)
  for (const node of ['fa', 'fb']) {
    const k = await ok('check_syntax', { project: name, top: 'top', node });
    assert.deepEqual([k.data.errors, k.data.warnings.map((w) => `${w.file}: ${w.message}`)], [[], syntax.map((w) => `${node}/${w}`)], node);
  }
}

test('#10308 two devices\' truth tables of one name, each its own', () => {
  const table = (id, on) => ({ [`${id}/top.bool.json`]: JSON.stringify({ version: 1, name: 'top', inputs: ['clk'], outputs: ['led'], table: { led: on ? '11' : '00' }, exprs: {}, notes: '', form: 'gates', lang: 'vhdl', generatedFile: `${id}/top.vhd` }) });
  return eachItsOwn('same_tables', { ...table('fa', 0), ...table('fb', 1) }, ['top.vhd: Input <clk> is never used.']);
});

test('#10308 two devices\' state diagrams of one name, each its own', () => {
  const fsm = (id, on) => ({ [`${id}/top.fsm.json`]: JSON.stringify({ version: 1, kind: 'fsm', name: 'top', lang: 'vhdl', type: 'moore', clock: 'clk', reset: null, encoding: 'binary', style: '3process', inputs: [],
    outputs: [{ name: 'led', width: 1, default: '0' }], states: [{ id: 's1', name: 'A', x: 100, y: 100, outputs: { led: String(on) } }, { id: 's2', name: 'B', x: 300, y: 100, outputs: { led: String(on) } }],
    transitions: [{ id: 't1', from: 's1', to: 's2', cond: '', outputs: {} }, { id: 't2', from: 's2', to: 's1', cond: '', outputs: {} }], initial: 's1', generatedFile: `${id}/top.vhd` }) });
  return eachItsOwn('same_fsms', { ...fsm('fa', 0), ...fsm('fb', 1) });
});

test('#10308 two devices\' schematics of one name, their instances of two modules of one name with other ports', async () => {
  const { convertModuleToSchematic } = await import('../core/hdl-to-sch.js');
  const sch = async (id, q, on) => {
    const sub = HDL.vhd('sub', q, on, 1), top = OVER.vhd.replace('q =>', `${q} =>`);
    const { doc } = await convertModuleToSchematic({ sources: [{ path: 'top.vhd', lang: 'vhdl', text: top }, { path: 'sub.vhd', lang: 'vhdl', text: sub }], module: 'top' });
    return { [`${id}/sub.vhd`]: sub, [`${id}/top.sch.json`]: JSON.stringify({ ...doc, generatedFile: `${id}/top.vhd` }) };
  };
  await eachItsOwn('same_schematics', { ...await sch('fa', 'q', 0), ...await sch('fb', 'z', 1) });
});

test('#10308 two devices\' VHDL packages of one name, and architectures in files of their own', async () => {
  const pkg = (on) => `library ieee;\nuse ieee.std_logic_1164.all;\npackage cfg is\n  constant level : std_logic := '${on}';\nend cfg;\n`;
  const ent = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (clk : in std_logic; led : out std_logic); end top;\n';
  const arch = (e) => `library ieee;\nuse ieee.std_logic_1164.all;\nuse work.cfg.all;\narchitecture rtl of top is\nbegin\n  process (clk) begin if rising_edge(clk) then led <= ${e}; end if; end process;\nend rtl;\n`;
  await eachItsOwn('same_packages', { 'fa/cfg.vhd': pkg(0), 'fb/cfg.vhd': pkg(1), 'fa/top.vhd': ent, 'fb/top.vhd': ent, 'fa/top_rtl.vhd': arch('level'), 'fb/top_rtl.vhd': arch('level') });
  await eachItsOwn('same_archs', { 'fa/top.vhd': ent, 'fb/top.vhd': ent, 'fa/top_rtl.vhd': arch("'0'").replace('use work.cfg.all;\n', ''), 'fb/top_rtl.vhd': arch("'1'").replace('use work.cfg.all;\n', '') });
});

test('#10308 a device\'s own test bench, Try it of its file and a regression run its own module; one name in two devices is asked which', async () => {
  const top = (op) => `module top(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n`;
  const tb = (id) => `\`timescale 1ns/1ps\nmodule ${id}_tb;\n  reg a = 1, b = 0; wire y;\n  top u (.a(a), .b(b), .y(y));\n  initial begin #10 $display("%b", y); $finish; end\nendmodule\n`;
  const name = 'same_benches';
  await bench(name, { 'fa/top.v': top('&'), 'fb/top.v': top('|') });
  for (const id of ['fa', 'fb']) await ok('write_file', { project: name, path: `${id}/sim/${id}_tb.v`, text: tb(id) });
  for (const [id, y] of [['fa', 0], ['fb', 1]]) {
    const r = await ok('simulate', { project: name, top: `${id}_tb`, signals: ['y'] });
    assert.match(r.text, new RegExp(`^y = ${y}$`, 'm'));
    assert.doesNotMatch(r.text, /WARNING|redefined/);
    const t = await ok('try_it', { project: name, file: `${id}/top.v`, cycles: [{ a: 1, b: 0 }] });
    assert.deepEqual([t.data.cycles[0].outputs, t.data.warnings], [{ y: String(y) }, []]);
    const own = await ok('simulate', { project: name, top: 'top', node: id, signals: ['y'] });
    assert.doesNotMatch(own.text, /WARNING/);
  }
  // (a regression's test benches: each checks its own module, an error if it is the other's)
  const files = (await P.readProject(name)).files;
  assert.deepEqual(files.filter((f) => /_tb\.v$/.test(f.path)).map((f) => f.role), ['sim', 'sim']);
  for (const [id, y] of [['fa', 0], ['fb', 1]]) await ok('write_file', { project: name, path: `${id}/sim/${id}_tb.v`, text: tb(id).replace('$display("%b", y);', `if (y !== 1'b${y}) $error("not ${id}'s");`) });
  const g = await ok('regression', { project: name });
  assert.deepEqual(g.data.checks.map((c) => [c.bench, c.status]).sort(), [['fa_tb', 'passed'], ['fb_tb', 'passed']]);
  for (const tool of ['simulate', 'check_syntax']) {
    const r = await call(tool, { project: name, top: 'top' });
    assert.deepEqual([r.isError, r.text], [true, `${tool}: 'top' is a module of fa and of fb: say which one's it is (node)`]);
  }
});

test('#10308 Set as Top Module of a name two devices have: the device said its own, none said refused', async () => {
  await bench('same_tops', { 'fa/top.v': HDL.v('top', 'led', 0, 1), 'fb/top.v': HDL.v('top', 'led', 1, 2) });
  const r = await call('set_top', { project: 'same_tops', top: 'top' });
  assert.deepEqual([r.isError, r.text], [true, 'set_top: \'top\' is a module of fa and of fb: say which board\'s top it is (node)']);
});

test('#11328 a module of the bench moved into a device, then its top (node): that device\'s, another\'s of its name before or after it', async () => {
  for (const last of [false, true]) {
    const name = `move_top_${last}`, own = ['src/gate.v', HDL.v('gate', 'led', 1, 2)], other = ['fa/gate.v', HDL.v('gate', 'led', 0, 1)];
    await bench(name, { 'fa/top.v': HDL.v('top', 'led', 0, 1), 'fb/top.v': HDL.v('top', 'led', 1, 2) });
    for (const [path, text] of last ? [own, other] : [other, own]) await ok('write_file', { project: name, path, text });
    await ok('move_module', { project: name, module: 'gate', node: 'bench', to: 'fb' });
    const r = await ok('set_top', { project: name, top: 'gate', node: 'fb' });
    assert.deepEqual([r.data.node, r.data.nodeTop], ['fb', 'gate']);
    const { parts } = JSON.parse(await P.readFile(name, 'bench.circ.json'));
    assert.deepEqual(parts.map((p) => [p.label, p.module]), [['fa', 'top'], ['fb', 'gate']]);
    assert.deepEqual([await P.readFile(name, 'fa/gate.v'), await P.readFile(name, 'fb/src/gate.v').catch(() => P.readFile(name, 'fb/gate.v'))], [other[1], own[1]]);
  }
});

test('#10308 check_syntax of a device\'s own module of the name (node)', async () => {
  await bench('same_check', { 'fa/top.v': HDL.v('top', 'led', 0, 1), 'fb/top.v': HDL.v('top', 'led', 1, 1).replace('n[0];', 'nothing;') });
  const of = async (node) => { const r = await ok('check_syntax', { project: 'same_check', top: 'top', node }); return [r.data.errors.map((e) => e.file), r.data.warnings]; };
  assert.deepEqual(await of('fa'), [[], []]);
  assert.deepEqual((await of('fb'))[0], ['fb/top.v']);
});

test('#10308 Check Bench and I/O Pin Planning read each device\'s own ports', async () => {
  // (fb's top on other names: checked against fa's, or fa's against its, before)
  await bench('same_ports', { 'fa/top.v': HDL.v('top', 'led', 0, 1), 'fb/top.v': 'module top(input mclk, output lamp);\n  assign lamp = mclk;\nendmodule\n', 'fb/constraints/top.ucf': 'NET "mclk" LOC = "B8";\nNET "lamp" LOC = "M5";\n' });
  await ok('edit_circuit', { project: 'same_ports', path: 'bench.circ.json', operations: [{ op: 'add', type: 'terminal', at: [0, 300], label: 't' }] });
  const c = await ok('check_drawing', { project: 'same_ports', file: 'bench.circ.json' });
  assert.deepEqual(c.data.errors, []);
  for (const [node, nets] of [['fa', 2], ['fb', 2]]) {
    const r = await ok('pin_planning', { project: 'same_ports', node });
    assert.deepEqual([r.data.assigned, r.data.nets, r.data.unassigned], [nets, nets, []], node);
  }
});

test('#10308 each board is built from its own folder and the Library it lists, whatever another device\'s modules are named', async () => {
  // (the keep of the counters: 1 flip-flop fa's, 2 the others')
  const KEEP = (name, q, n) => `module ${name}(input clk, output ${q});\n  reg [${n - 1}:0] n = 0;\n  always @(posedge clk) n <= n + 1'b1;\n  assign ${q} = n[${n - 1}];\nendmodule\n`;
  const ffs = async (name, node) => { const r = await ok('run_process', { project: name, process: 'implement', node }); assert.doesNotMatch(r.text, /^WARNING/m); return Number(/Number of Slice Flip Flops:\s+(\d+)/.exec(r.text)?.[1]); };
  await bench('same_builds', { 'fa/top.v': KEEP('top', 'led', 1), 'fb/top.v': KEEP('top', 'led', 2) });
  assert.deepEqual([await ffs('same_builds', 'fa'), await ffs('same_builds', 'fb')], [1, 2]);
  // (fa lists the Library's sub; fb's own is read after it: the Library's was left out of fa's build)
  const inFb = { 'fa/top.v': OVER.v, 'lib/sub.v': KEEP('sub', 'q', 2), 'zz/top.v': OVER.v, 'zz/sub.v': KEEP('sub', 'q', 1) };
  await ok('new_project', { name: 'same_lib', start: 'multi' });
  await ok('edit_circuit', { project: 'same_lib', path: 'bench.circ.json', operations: ['fa', 'zz'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [p, text] of Object.entries({ ...inFb, 'fa/constraints/top.ucf': UCF, 'zz/constraints/top.ucf': UCF })) await ok('write_file', { project: 'same_lib', path: p, text });
  for (const node of ['fa', 'zz']) await ok('set_top', { project: 'same_lib', node, top: 'top' });
  const part = JSON.parse(await P.readFile('same_lib', 'bench.circ.json')).parts.find((x) => x.label === 'fa');
  await ok('edit_circuit', { project: 'same_lib', path: 'bench.circ.json', operations: [{ op: 'set', id: part.id, modules: ['sub'] }] });
  assert.deepEqual([await ffs('same_lib', 'fa'), await ffs('same_lib', 'zz')], [2, 1]);
});

// the file of the Library with two modules, one of whose names fa has too: `mux` (fa's own the level 0, the Library's 1) and `debounce`,
// which fa and fb both need of it (its flip-flop), after a package both use
const SHARED = {
  v: {
    'fa/top.v': 'module top(input clk, output led);\n  wire a;\n  mux m (.q(a));\n  debounce d (.clk(clk), .d(a), .q(led));\nendmodule\n\nmodule mux(output q);\n  assign q = 1\'b0;\nendmodule\n',
    'fb/top.v': 'module top(input clk, output led);\n  wire a;\n  mux m (.q(a));\n  debounce d (.clk(clk), .d(a), .q(led));\nendmodule\n',
    'lib/utils.v': '`define ONE 1\'b1\nmodule mux(output q);\n  assign q = `ONE;\nendmodule\n\nmodule debounce(input clk, input d, output reg q = 0);\n  always @(posedge clk) q <= d & `ONE;\nendmodule\n',
  },
  vhd: (() => {
    const top = `library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (clk : in std_logic; led : out std_logic); end top;\narchitecture rtl of top is\n  signal a : std_logic;\nbegin
  m : entity work.mux port map (q => a);\n  d : entity work.debounce port map (clk => clk, d => a, q => led);\nend rtl;\n`;
    // (`s` declared by both architectures of mux: joined to one entity, an error)
    const mux = (level) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity mux is port (q : out std_logic); end mux;\narchitecture rtl of mux is\n  signal s : std_logic := '${level}';\nbegin\n  q <= s;\nend rtl;\n`;
    return {
      'fa/top.vhd': `${mux(0)}\n${top}`, 'fb/top.vhd': top,
      'lib/utils.vhd': `library ieee;\nuse ieee.std_logic_1164.all;\npackage utils is constant ONE : std_logic := '1'; end utils;\n\n${mux(1)}
library ieee;\nuse ieee.std_logic_1164.all;\nuse work.utils.all;\nentity debounce is port (clk, d : in std_logic; q : out std_logic := '0'); end debounce;
architecture rtl of debounce is\nbegin\n  process (clk) begin if rising_edge(clk) then q <= d and ONE; end if; end process;\nend rtl;\n`,
    };
  })(),
};
for (const [lang, files] of Object.entries(SHARED)) {
  test(`#10308 a Library file of two modules, one of a name fa has too, ${lang === 'v' ? 'Verilog' : 'VHDL'}: only that one gives way, in the runs and on the board`, async () => {
    const name = `same_file_${lang}`;
    await eachItsOwn(name, files);
    // (built: each lists the Library's modules it takes)
    const parts = JSON.parse(await P.readFile(name, 'bench.circ.json')).parts;
    await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: [['fa', ['debounce']], ['fb', ['mux', 'debounce']]].map(([label, modules]) => ({ op: 'set', id: parts.find((x) => x.label === label).id, modules })) });
    const levels = {};
    for (const node of ['fa', 'fb']) {
      const r = await ok('run_process', { project: name, process: 'synthesize', node });
      assert.doesNotMatch(r.text, /^(WARNING|ERROR)/m);
      // (the sources its toolchain reads: one mux; its netlist below the run's levels)
      const dir = path.join(P.projectDir(name), 'build/nodes', node, 'build'), src = fs.readdirSync(path.join(dir, 'src'), { recursive: true }).map((x) => String(x).split(path.sep).join('/')).filter((x) => /\.(v|vhd)$/.test(x)).sort();
      levels[node] = [src, src.map((x) => fs.readFileSync(path.join(dir, 'src', x), 'utf8').match(lang === 'v' ? /^module mux\b/gm : /^entity mux\b/gm)?.length ?? 0).reduce((n, x) => n + x, 0)];
    }
    assert.deepEqual(levels, { fa: [[`fa/top.${lang}`, `lib/utils.${lang}`], 1], fb: [[`fb/top.${lang}`, `lib/utils.${lang}`], 1] });
    for (const [device, led] of [['fa', 0], ['fb', 1]]) {
      const r = await ok('try_it', { project: name, device, time_ns: 1000, model: 'postsynth' });
      assert.deepEqual([r.data.boards[device].leds.map(Math.round), r.data.warnings], [[led], []], `${device}'s netlist`);
    }
  });
}

test('#11301 convert_module, read_symbol, edit_symbol and the wave configurations of a module two devices have: whose is asked, each its own', async () => {
  const project = 'same_whose', op = { fa: '&', fb: '|' };
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: ['fa', 'fb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  const text = (d) => `module gate(input a_${d}, input b, output y);\n  assign y = a_${d} ${op[d]} b;\nendmodule\n`;
  const tb = (d) => `module tb;\n  reg a_${d} = 1, b = 0; wire y;\n  gate u (.a_${d}(a_${d}), .b(b), .y(y));\nendmodule\n`;
  for (const d of ['fa', 'fb']) for (const [f, t] of [[`${d}/src/gate.v`, text(d)], [`${d}/sim/tb.v`, tb(d)]]) await ok('write_file', { project, path: f, text: t });
  const has = (f) => fs.existsSync(path.join(P.projectDir(project), f));
  for (const [tool, args] of [['convert_module', { module: 'gate', to: 'schematic' }], ['read_symbol', { module: 'gate' }], ['edit_symbol', { module: 'gate', spacing: 40 }]]) {
    const r = await call(tool, { project, ...args });
    assert.equal(r.isError, true, tool);
    assert.match(r.text, /'gate' is a module of f[ab] and of f[ab]: say whose \(node: f[ab] or f[ab]\)/, tool);
  }
  const w = await call('save_wave_config', { project, top: 'tb' });
  assert.equal(w.isError, true);
  assert.match(w.text, /'tb' is a module of f[ab] and of f[ab]: say which one's it is \(node\)/);
  // (the first device's too, which a library does not keep)
  for (const d of ['fa', 'fb']) {
    const r = await ok('read_symbol', { project, module: 'gate', node: d });
    assert.deepEqual(r.data.symbol.pins.map((p) => p.name).sort(), [`a_${d}`, 'b', 'y'], d);
    assert.equal((await ok('save_wave_config', { project, top: 'tb', node: d })).data.file, `${d}/sim/tb.wcfg`);
  }
  assert.equal((await ok('edit_symbol', { project, module: 'gate', node: 'fa', spacing: 40 })).data.file, 'fa/src/gate.sym.json');
  assert.equal(has('fb/src/gate.sym.json'), false);
  // (a copy's module renamed inside, whichever device's: the first one's was left with its original's name)
  for (const d of ['fa', 'fb']) {
    assert.deepEqual((await ok('rename_file', { project, from: `${d}/src/gate.v`, copy: true })).data.modules, [{ from: 'gate', to: 'gate_copy' }], d);
    assert.equal(fs.readFileSync(path.join(P.projectDir(project), `${d}/src/gate_copy.v`), 'utf8'), text(d).replace('module gate(', 'module gate_copy('));
  }
  const c = await ok('convert_module', { project, module: 'gate', to: 'schematic', node: 'fa' });
  assert.deepEqual([c.data.drawing, c.data.hdl, c.data.warnings], ['fa/src/gate.sch.json', 'fa/src/gate.v', []]);
  assert.match(fs.readFileSync(path.join(P.projectDir(project), 'fa/src/gate.v'), 'utf8'), /a_fa/);
  assert.deepEqual([fs.readFileSync(path.join(P.projectDir(project), 'fb/src/gate.v'), 'utf8'), has('fb/src/gate.sch.json')], [text('fb'), false]);
});

test('#11301 verify, mutation and module_spec of a module two devices have: whose is asked, its own proved, mutated and described', async () => {
  const project = 'same_checked', op = { fa: '&', fb: '|' };
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: ['fa', 'fb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  const text = (name, o, d) => `// the gate of ${d}\nmodule ${name}(input a, input b, output y);\n  assign y = a ${o} b;\nendmodule\n`;
  // (each bench checks its own gate's values: the other's would fail it)
  const tb = (o) => `module tb;\n  reg a = 0, b = 0; wire y; integer i;\n  gate u (.a(a), .b(b), .y(y));\n  initial begin\n    for (i = 0; i < 4; i = i + 1) begin {a, b} = i; #10; if (y !== (a ${o} b)) $error("wrong"); end\n    $finish;\n  end\nendmodule\n`;
  const files = { 'src/gate_and.v': text('gate_and', '&', 'the bench') };
  for (const d of ['fa', 'fb']) Object.assign(files, { [`${d}/src/gate.v`]: text('gate', op[d], d), [`${d}/sim/tb.v`]: tb(op[d]) });
  for (const [f, t] of Object.entries(files)) await ok('write_file', { project, path: f, text: t });
  for (const [tool, args] of [['verify', { module: 'gate', reference: 'gate_and' }], ['module_spec', { module: 'gate' }], ['mutation', { bench: 'tb' }]]) {
    const r = await call(tool, { project, ...args });
    assert.equal(r.isError, true, tool);
    assert.match(r.text, /is a module of f[ab] and of f[ab]: say whose \(node: f[ab] or f[ab]\)/, tool);
  }
  const v = async (node) => (await call('verify', { project, module: 'gate', reference: 'gate_and', node })).data;
  assert.equal((await v('fa')).status, 'proved');
  const b = await v('fb');
  assert.deepEqual([b.status, b.testBench], ['failed', 'fb/sim/verify_gate.v']);
  assert.ok(b.replay.length > 0);
  for (const d of ['fa', 'fb']) {
    assert.match((await ok('module_spec', { project, module: 'gate', node: d })).text, new RegExp(`the gate of ${d}`));
    const m = (await ok('mutation', { project, bench: 'tb', node: d })).data;
    assert.deepEqual([m.file, m.module, m.counts.survived ?? 0], [`${d}/src/gate.v`, 'gate', 0], d);
  }
});

test('#11301 a device placed on the bench again, others having modules of its names: its own top, in its own folder', async () => {
  const project = 'same_again', add = (label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label });
  const edit = (operations) => ok('edit_circuit', { project, path: 'bench.circ.json', operations });
  await ok('new_project', { name: project, start: 'multi' });
  await edit(['fa', 'fb', 'fc'].map(add));
  const parts = () => JSON.parse(fs.readFileSync(path.join(P.projectDir(project), 'bench.circ.json'), 'utf8')).parts;
  for (const d of ['fa', 'fb', 'fc']) for (const [f, t] of [['top.v', OVER.v], ['sub.v', HDL.v('sub', 'q', 1, 1)]]) await ok('write_file', { project, path: `${d}/${f}`, text: t });
  for (const node of ['fa', 'fb', 'fc']) await ok('set_top', { project, node, top: 'top' });
  // (each one, whichever file a library keeps)
  for (const [i, d] of ['fa', 'fb', 'fc'].entries()) {
    await edit([{ op: 'delete', ids: [parts().find((p) => p.label === d).id] }]);
    await edit([add(d, i)]);
    assert.deepEqual(Object.fromEntries(parts().map((p) => [p.label, p.module])), { fa: 'top', fb: 'top', fc: 'top' }, d);
  }
});

test('#11684 a device whose own top module is gone, another device\'s of its name left: check_syntax says it, not elaborated; the other\'s own passes', async () => {
  const name = 'same_gone';
  await bench(name, { 'fa/top.v': HDL.v('top', 'led', 0, 1), 'fb/top.v': HDL.v('top', 'led', 1, 1) });
  await ok('delete_file', { project: name, path: 'fb/top.v' });
  const r = await ok('check_syntax', { project: name, top: 'top', node: 'fb' });
  assert.deepEqual([r.data.ok, r.data.errors.map((d) => d.message), r.data.warnings], [false, ["fb: its top module 'top' is in fa/top.v, neither in its folder nor in the Library"], []]);
  assert.match(r.text, /^Process "Check Syntax" of <top> failed \(1 error\(s\), 0 warning\(s\)\)\.$/m);
  const own = await ok('check_syntax', { project: name, top: 'top', node: 'fa' });
  assert.deepEqual([own.data.ok, own.data.errors, own.data.warnings], [true, [], []]);
});

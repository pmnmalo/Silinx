// A design exported as a Tiny Tapeout project (#11129, core/tiny-tapeout.js, core/tiny-tapeout-template.js): the nine files
// copied from Tiny Tapeout's template, by their git hashes; the pins filled in and chosen; what is refused; the licence, its
// author's; the wrapper compiled and simulated beside the design, in VHDL and in Verilog, its reset released all around the
// clock's edge, for a synchronous reset and an asynchronous one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import '../core/c-hdl-ready.js';
import { chipRun } from '../core/chip-export.js';
import { leavesReset } from './chip-shapes-lib.mjs';
import { PINNED, TEMPLATE, TEMPLATE_COMMIT } from '../core/tiny-tapeout-template.js';
import { LICENCES, PUBLIC_NOTE, TILES, defaultPins, pinsFor, projectOf } from '../core/tiny-tapeout.js';
import { chipText } from '../core/chip-text.js';
import { sourceLicences } from '../core/source-licence.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const verilog = (ports, body, name = 'm') => ({ path: `src/${name}.v`, lang: 'verilog', text: `module ${name} (${ports});\n${body}\nendmodule\n` });
const CNT = async_ => verilog('input clk, input rst, input [3:0] d, output reg [3:0] q = 0', `  always @(posedge clk${async_ ? ' or posedge rst' : ''}) if (rst) q <= 0; else q <= q + d;`, 'cnt');
const VHDL = async_ => ({ path: 'src/cnt.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst_n : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end cnt;
architecture a of cnt is signal c : unsigned(3 downto 0) := "0000"; begin
  q <= std_logic_vector(c);
  ${async_ ? `process (clk, rst_n) begin if rst_n = '0' then c <= "0000"; elsif rising_edge(clk) then c <= c + unsigned(d); end if; end process;`
    : `process (clk) begin if rising_edge(clk) then if rst_n = '0' then c <= "0000"; else c <= c + unsigned(d); end if; end if; end process;`}
end a;
` });
const run = (src, top, period = 20) => chipRun([src].flat(), top, { export: { kind: 'tinytapeout', period } });
const said = r => r.diags.map(d => `${d.severity} ${d.check} ${d.file}:${d.line} ${d.message}`);
const WHO = { title: 'A counter', author: 'A Student', description: 'It counts' };
const file = (p, name) => p.files.find(f => f.path === name)?.text;
const made = (src, top, fields = {}, period) => { const r = run(src, top, period); assert.deepEqual([r.ok, said(r)], [true, []]); const p = projectOf(r.plan, { ...WHO, ...fields }); assert.deepEqual(p.errors, []); return p; };
const errors = (plan, fields) => projectOf(plan, { ...WHO, ...fields }).errors;

test('#11129 the template: nine files, each the one of its commit (their git hashes), under a pin', () => {
  const git = text => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
  assert.deepEqual(Object.fromEntries(Object.entries(TEMPLATE).map(([p, t]) => [p, git(t)])), {
    'src/config.json': '87e3edd8a0e252e1f9b40f696caf792dadd35800',
    '.github/workflows/gds.yaml': '70bdb56054e21a0623a6b67ce762350c2abe487a',
    '.github/workflows/docs.yaml': 'a0056a15d85026da9c88b6890600e69793845663',
    '.github/workflows/test.yaml': '2d97058beefbd053b2434b4fc7eada3136b885a6',
    'test/Makefile': 'c3a1c5f1f4593aa803adfc9dd56a21bd02655ad0',
    'test/requirements.txt': '51f85c59310b036a3d587cec0156c045a3d93290',
    LICENSE: '261eeb9e9f8b2b4b0d119366dda99c6fd7d35c64',
    'info.yaml': 'c80cb74794a3ecff9d550b0c80b4cbf523eab01e',
    'test/tb.v': 'c9f37ee33b882f89c3f52fb3b1dd0f0385b4e8fd',
  });
  assert.deepEqual([PINNED.length, PINNED[0].kind, PINNED[0].commit, PINNED[0].watch], [1, 'commit', TEMPLATE_COMMIT, Object.keys(TEMPLATE)]);
});

test('#11129 the project\'s files: the template\'s as they are, what is filled in marked', () => {
  const p = made(CNT(false), 'cnt');
  assert.deepEqual(p.files.map(f => f.path), ['src/project.v', 'src/config.json', 'info.yaml', 'docs/info.md', 'test/tb.v', 'test/test.py', 'test/Makefile', 'test/requirements.txt',
    '.github/workflows/gds.yaml', '.github/workflows/docs.yaml', '.github/workflows/test.yaml', '.gitignore', 'LICENSE', 'README.md']);
  for (const same of ['src/config.json', 'test/Makefile', 'test/requirements.txt', '.github/workflows/gds.yaml', '.github/workflows/docs.yaml', '.github/workflows/test.yaml', 'LICENSE']) assert.equal(file(p, same), TEMPLATE[same], same);
  const changed = (name) => { const was = TEMPLATE[name].split('\n'); return file(p, name).split('\n').filter(l => !was.includes(l)); };
  assert.deepEqual(changed('test/tb.v'), ['// Changed by Silinx from TinyTapeout/ttsky-verilog-template (commit 9b7c4c5441, Apache-2.0): the top module\'s name.', '  tt_um_cnt user_project (']);
  assert.deepEqual(changed('info.yaml').map(l => l.trim()), ['# Changed by Silinx from TinyTapeout/ttsky-verilog-template (commit 9b7c4c5441, Apache-2.0): the project\'s values and its pinout.',
    'title:        "A counter"      # Project title', 'author:       "A Student"      # Your name', 'description:  "It counts"      # One line description of what your project does',
    'clock_hz:     50000000       # Clock frequency in Hz (or 0 if not applicable)', 'top_module:  "tt_um_cnt"',
    ...[0, 1, 2, 3].map(i => `ui[${i}]: "d[${i}]"`), ...[0, 1, 2, 3].map(i => `uo[${i}]: "q[${i}]"`)]);
  assert.deepEqual(p.notes, [PUBLIC_NOTE, 'LibreLane ends with an error (setup violations) when the design does not meet the 20 ns period: give CLOCK_PERIOD a longer one in config.json.']);
  // (the datasheet is the student's: its headings alone)
  assert.equal(file(p, 'docs/info.md').replace(/<!--.*-->/, '').trim(), '## How it works\n\n## How to test\n\n## External hardware');
  assert.match(file(p, 'README.md'), new RegExp(`\\*\\*${PUBLIC_NOTE}\\*\\*`));
  // another period: config.json's one change, said in the README
  const slow = made(CNT(false), 'cnt', {}, 25), was = TEMPLATE['src/config.json'].split('\n');
  assert.deepEqual(file(slow, 'src/config.json').split('\n').filter((l, i) => l !== was[i]), ['  "CLOCK_PERIOD": 25,']);
  assert.match(file(slow, 'README.md'), /25 ns, `CLOCK_PERIOD` in `src\/config\.json` \(Silinx changed it from 20, the only change to that file\)/);
  assert.match(file(slow, 'info.yaml'), /clock_hz: {5}40000000 /);
  // the words a user writes stay one line, quoted
  assert.match(file(made(CNT(false), 'cnt', { title: ' a "b"\n x: #' }), 'info.yaml'), /^ {2}title: {8}"a \\"b\\" x: #" /m);
});

test('#11129 the pins: filled in order, the rest on uio; chosen; the resets on rst_n', () => {
  const wide = run(verilog('input [9:0] a, input [1:0] s, output [11:0] y', '  assign y = {s, a};'), 'm').plan;
  const { pins } = defaultPins(wide);
  assert.deepEqual([pins['a[0]'], pins['a[7]'], pins['a[8]'], pins['s[1]'], pins['y[7]'], pins['y[8]'], pins['y[11]']], ['ui[0]', 'ui[7]', 'uio[0]', 'uio[3]', 'uo[7]', 'uio[4]', 'uio[7]']);
  assert.match(file(projectOf(wide, WHO), 'src/project.v'), /assign uio_oe {2}= 8'b11110000;/);
  const plan = run(CNT(false), 'cnt').plan;
  assert.equal(defaultPins(plan).pins.rst, '!rst_n');
  assert.deepEqual(errors(plan, { pins: { 'q[0]': 'uio[7]', rst: 'ui[7]' } }), []);
  assert.deepEqual(errors(plan, { pins: { 'q[0]': 'ui[7]' } }), ['q[0] is an output: ui[7] is not a pin for it.']);
  assert.deepEqual(errors(plan, { pins: { 'q[0]': 'rst_n' } }), ['q[0] is an output: rst_n is not a pin for it.']);
  assert.deepEqual(errors(plan, { pins: { 'd[0]': 'ui[1]' } }), ['d[0] and d[1] are both on ui[1].']);
  assert.deepEqual(errors(plan, { pins: { clk: 'ui[7]', x: 'ui[7]' } }), ['The design has no port clk to place.', 'The design has no port x to place.']);
  assert.deepEqual([pinsFor('in').length, pinsFor('out').length], [18, 16]);
  // registers with no initial value need no reset to be found: a one-bit input named as one is still on rst_n; of a level its name does not suggest, it is asked for (#12265)
  for (const [name, pin] of [['rst', '!rst_n'], ['reset_n', undefined], ['nrst', undefined], ['load', 'ui[0]']]) {
    const r = run(verilog(`input clk, input ${name}, input d, output reg q`, `  always @(posedge clk) if (${name}) q <= 0; else q <= d;`), 'm');
    assert.deepEqual([r.plan.resets, defaultPins(r.plan).pins[name]], [[], pin], name);
  }
  const none = projectOf(run(verilog('input clk, input d, output reg q', '  always @(posedge clk) q <= d;'), 'm').plan, WHO);
  assert.equal(none.notes[0], 'No port of the design is on rst_n: nothing resets it when the chip starts.');
});

test('#11129 a reset not checked to the end (the time over): no project, whatever the design', () => {
  const now = Date.now;
  let looks = 0;
  Date.now = () => now() + 60000 * looks++;
  let r;
  try { r = run(CNT(false), 'cnt'); } finally { Date.now = now; }
  assert.deepEqual([r.ok, r.plan, r.files, r.unchecked, said(r)], [false, null, [], 'the reset was not checked to the end, so the design is neither accepted nor refused',
    ['warning chip-reset src/cnt.v:1 Whether the reset sets every register was not checked: it takes too long.']]);
});

test('#11129 names of any characters: the module\'s and the clock\'s refused, no project; a port\'s quoted in every file, the wrapper compiled', () => {
  const nasty = (top, clk) => ({ path: 'src/m.v', lang: 'verilog', text: `module ${top}(input ${clk}, input rst, output reg q = 0);\n  always @(posedge ${clk}) if (rst) q <= 0; else q <= ~q;\nendmodule\n` });
  for (const [src, top, what] of [[nasty('\\a/../b ', 'clk'), 'a/../b', "module's name, <a/../b>"], [nasty('m', '\\c}];x '), 'm', "clock's name, <c}];x>"]]) {
    const r = run(src, top);
    assert.deepEqual([r.ok, r.plan, r.files, said(r)], [false, null, [], [`error chip-name src/m.v:1 The ${what}, goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit.`]]);
  }
  const p = made({ path: 'src/a`\n# b.v', lang: 'verilog', text: 'module m (input clk, input \\r}`|x , input \\d"#: , output reg \\q*/ = 0);\n  always @(posedge clk) if (\\r}`|x ) \\q*/ <= 0; else \\q*/ <= \\q*/ ^ ~\\d"#: ;\nendmodule\n' }, 'm');
  assert.deepEqual(p.files.map(f => f.path).filter(f => !/^[A-Za-z0-9_./-]+$/.test(f) || f.includes('..')), []);
  const yaml = file(p, 'info.yaml').split('\n');
  assert.ok(yaml.includes('  ui[0]: "d\\"#:"') && yaml.includes('  uo[0]: "q*/"'), yaml.filter(l => /u[io]\[0/.test(l)).join('\n'));
  const readme = file(p, 'README.md');
  for (const l of ["| `r}'\\|x` | `rst_n` (inverted) |", "  `src/a' # b.v`, whose licences it keeps."]) assert.ok(readme.split('\n').includes(l), readme);
  const lib = compile([{ path: 'src/project.v', lang: 'verilog', text: file(p, 'src/project.v') }]), d = elaborate(lib, 'tt_um_m');
  assert.deepEqual([...lib.errors, ...d.diags].filter(x => x.severity === 'error'), []);
});

test('#11129 refused: more ports than pins, a port of both directions, a three-state output, a field missing or wrong', () => {
  assert.deepEqual(errors(run(verilog('input [12:0] a, output [12:0] y', '  assign y = a;'), 'm').plan),
    ['The design has 13 input bits and 13 output bits besides its clock and its reset: Tiny Tapeout has 8 input pins, 8 output pins and 8 of either.']);
  assert.deepEqual(errors(run(verilog('input [11:0] a, output [11:0] y', '  assign y = a;'), 'm').plan), [], '24 fit');
  const io = run(verilog('input e, input a, inout p, output y', '  assign p = e ? a : 1\'bz;\n  assign y = p;'), 'm');
  assert.deepEqual([io.ok, io.plan, said(io).filter(s => /^error/.test(s))], [false, null, ['error chip-ports src/m.v:1 Port <p> is of both directions: a Tiny Tapeout pin takes an input, an output and its enable apart.']]);
  const z = run(verilog('input e, input a, output y', '  assign y = e ? a : 1\'bz;'), 'm');
  assert.deepEqual([z.ok, z.plan, said(z).filter(s => /^error/.test(s))], [false, null, ['error chip-ports src/m.v:1 Output <y> is three-state: a Tiny Tapeout output pin is always driven.']]);
  const bad = run({ ...CNT(false), text: CNT(false).text.replace('if (rst) q <= 0; else ', '') }, 'cnt');
  assert.deepEqual([bad.ok, bad.plan, bad.files], [false, null, []]);
  const plan = run(CNT(false), 'cnt').plan;
  assert.deepEqual(projectOf(plan, { title: ' ' }), { errors: ['Give the project\'s title.', 'Give the project\'s author.', 'Give the project\'s description.'], notes: [], files: [] });
  assert.deepEqual(errors(plan, { name: 'cnt' }), ['The top module is named tt_um_ and letters, digits or _.']);
  assert.deepEqual(errors(plan, { name: 'tt_um_wokwi_1' }), ['Tiny Tapeout keeps the names that begin with tt_um_wokwi_ for itself.']);
  assert.deepEqual(errors(plan, { tiles: '3x3' }), [`The tiles are one of ${TILES.join(', ')}.`]);
  assert.deepEqual(errors(plan, { licence: 'x' }), ['The licence is one of apache-2.0, none.']);
  assert.deepEqual(errors({ ...plan, top: 'tt_um_a' }, { name: 'tt_um_a' }), ['The design\'s own module is named tt_um_a: give the project\'s top module another name.']);
});

test('#11129 the licence is the author\'s: no LICENSE over a file that names one of its own; the template\'s text goes with its files', () => {
  const paths = p => p.files.map(f => f.path).filter(x => /LICENSE/.test(x));
  const none = made(CNT(false), 'cnt', { licence: 'none' });
  assert.deepEqual([paths(none), none.notes[0]], [['LICENSES/Apache-2.0.txt'], 'The project has no LICENSE file: add one before you submit it. Tiny Tapeout asks for terms compatible with Apache-2.0.']);
  const own = made({ ...CNT(false), text: `// Licensed under the LGPL-2.1\n${CNT(false).text}` }, 'cnt');
  assert.deepEqual([paths(own), own.notes[0]], [['LICENSES/Apache-2.0.txt'], '"src/cnt.v" Line 1: the file names a licence of its own (LGPL-2.1): the project has no LICENSE file. Tiny Tapeout asks for terms compatible with Apache-2.0; whether they are is for you to find out.']);
  assert.equal(file(own, 'LICENSES/Apache-2.0.txt'), TEMPLATE.LICENSE);
  assert.match(file(own, 'README.md'), /- `src\/cnt\.v` line 1: `LGPL-2\.1/);
  assert.ok(!/SPDX/.test(file(own, 'src/project.v')) && /SPDX-License-Identifier: Apache-2\.0/.test(file(made(CNT(false), 'cnt'), 'src/project.v')));
  assert.deepEqual(paths(made({ ...CNT(false), text: `// SPDX-License-Identifier: Apache-2.0\n${CNT(false).text}` }, 'cnt')), ['LICENSE']);
  assert.deepEqual(LICENCES.map(l => l.id), ['apache-2.0', 'none']);
});

test('#11129 the licences the files name: in comments only, each once', () => {
  const of = (text, lang = 'vhdl') => sourceLicences([{ path: 'a', lang, text }]).map(l => `${l.line} ${l.licence}`);
  assert.deepEqual(of('-- x\n-- This file is freeware (See COPYING.TXT)'), ['2 freeware']);
  assert.deepEqual(of('-- (Jose, LGPL-2.1, a.vhdl)\n-- LGPL-2.1 again'), ['1 LGPL-2.1']);
  assert.deepEqual(of('/* a\n * GNU Lesser General Public License\n */ wire GPL; // MIT License', 'verilog'), ['2 GNU Lesser General Public License', '3 MIT License']);
  assert.deepEqual(of('// SPDX-License-Identifier: GPL-2.0-only OR MIT', 'verilog'), ['1 GPL-2.0-only OR MIT']);
  assert.deepEqual(of('constant s : string := "-- MIT License"; signal bsd : bit;\n-- the limit of the submitted value'), []);
  assert.deepEqual(sourceLicences([{ path: '<silinx>/unisim.v', lang: 'verilog', text: '// MIT License' }]), []);
});

test('#11129 the design\'s text, for Tiny Tapeout\'s simulator: the registers\' initial values left out, constants given at the start', () => {
  const at = file(made({ ...CNT(false), text: `module cnt (input clk, input rst, input [3:0] d, output reg [3:0] q = 0, output [2:0] k, output e);
  reg [3:0] never = 4'd9;
  assign k = 3'd5; assign e = never == 4'd9;
  always @(posedge clk) if (rst) q <= 0; else q <= q + d;
endmodule
` }, 'cnt'), 'src/project.v');
  assert.match(at, /^ {2}output logic \[3:0\] q,$/m);
  assert.match(at, /^ {2}wire \[3:0\] never = 4'h9;$/m, 'one the design does not write keeps its value: a constant');
  assert.equal(at.match(/^ {2}always_comb begin$/gm)?.length, 2, at);
  assert.ok(!/^ {2}always @\*/m.test(at));
  // what reads a signal, writes in parts or escapes a name
  const text = "module m (\n  output logic [3:0] y = 4'h0\n);\n  logic [1:0] \\u.a  = 2'h1;\n  always @* begin\n    \\u.a  <= 2'h2;\n  end\n  always @* begin\n    y[1:0] <= \\u.a ;\n    y[3:2] <= 2'h0;\n  end\nendmodule\n";
  assert.equal(chipText(text), "module m (\n  output logic [3:0] y\n);\n  logic [1:0] \\u.a ;\n  always_comb begin\n    \\u.a  = 2'h2;\n  end\n  always @* begin\n    y[1:0] <= \\u.a ;\n    y[3:2] <= 2'h0;\n  end\nendmodule\n");
});

// ------------------------------------------------------------------ the wrapper, simulated
const PERIOD_T = 1000;
/** The wrapper run with rst_n released `at` after a clock edge: the outputs after each edge from there, and reset_n's changes. */
function released(p, at) {
  const lib = compile([{ path: 'project.v', lang: 'verilog', text: file(p, 'src/project.v') }]), design = elaborate(lib, 'tt_um_cnt');
  assert.deepEqual([...lib.errors, ...design.diags].map(d => d.message), [], 'no error, no warning');
  const sim = new Simulator(design, { maxWaveEvents: 0 }), port = n => design.top.ports.find(x => x.name === n).sig, inner = design.signals.find(s => s.name === 'reset_n');
  const set = (n, v) => sim.setSignal(port(n), V.withSign(V.mk(port(n).t.w, BigInt(v)), port(n).t.s)), out = [], level = [];
  const EDGES = 12, HELD = 4, back = HELD * PERIOD_T + at;   // (edges at k * PERIOD_T)
  sim.at(1, () => { set('clk', 0); set('ena', 1); set('ui_in', 3); set('uio_in', 0); set('rst_n', 0); });
  const events = [[back, () => set('rst_n', 1)], [9 * PERIOD_T + 300, () => set('rst_n', 0)]];
  for (let k = 1; k <= EDGES; k++) events.push([k * PERIOD_T, () => set('clk', 1)], [k * PERIOD_T + 500, () => set('clk', 0)]);
  for (const [t, f] of events) sim.at(t, f);
  let was = null;
  for (let t = 1; t < (EDGES + 1) * PERIOD_T; t++) {
    sim.run(t);
    const now = Number(inner.val.v);
    if (now !== was) { level.push([t, now]); was = now; }
    // (no initial value: before the first edge a synchronous reset has set nothing yet)
    if (t % PERIOD_T === 499) { if (t > PERIOD_T) assert.equal(port('uo_out').val.x ?? 0n, 0n, 'no unknown output'); out.push(Number(port('uo_out').val.v)); }
  }
  return { out: out.slice(1), level };
}

for (const lang of ['Verilog', 'VHDL']) for (const async_ of [false, true]) test(`#11129 the wrapper of a ${lang} design, reset ${async_ ? 'asynchronous' : 'synchronous'}: asserted at once, released with the clock wherever rst_n is`, () => {
  const p = made(lang === 'VHDL' ? VHDL(async_) : CNT(async_), 'cnt');
  for (const at of [-400, -2, -1, 1, 2, 400]) {
    const { out, level } = released(p, at), first = at < 0 ? 4 : 5;   // the first edge after the release
    // (released[0] at that edge, reset_n at the next; the design counts from the one after)
    assert.deepEqual(level, [[1, 0], [(first + 1) * PERIOD_T, 1], [9 * PERIOD_T + 300, 0]], `${at}`);
    // (rst_n falls between edges 9 and 10: an asynchronous reset clears it there, a synchronous one at the next edge)
    const counts = Array.from({ length: 13 }, (_, k) => (k > first + 1 && k < (async_ ? 9 : 10) ? (3 * (k - first - 1)) % 16 : 0));
    assert.deepEqual(out, counts.slice(1), `${at}`);
  }
});

// ------------------------------------------------------------------ the level of a reset the check did not look for (#12265)
const resetLine = p => file(p, 'README.md').split('\n').find(l => l.startsWith('- **Reset:**'));
const taken = (name, high, why) => `Port <${name}> is taken as a reset active ${high ? 'high' : 'low'}, ${why}. If it is active ${high ? 'low' : 'high'}, put it on ${high ? 'rst_n' : 'rst_n, inverted'}; if it is no reset, on another pin. Connected wrongly, the design stays in reset for ever.`;
const guess = (name, high) => taken(name, high, 'which the design does not show');
const ask = (name, high) => `Choose the pin of ${name}: in the design it looks like a reset active ${high ? 'high' : 'low'}, and its name suggests active ${high ? 'low' : 'high'}. Look in the source: active low, it goes on rst_n; active high, on rst_n, inverted. Connected wrongly, the design stays in reset for ever.`;
const shown = (name, high) => `Port <${name}> looks like a reset active ${high ? 'high' : 'low'}: at that level it sets registers that it does not set at the other. Look in the source.`;
const other = (name, high) => taken(name, !high, 'but in the design it looks like the other level');
const nameSays = (name, high) => /_n$/.test(name) !== high;
const PIN = high => (high ? '!rst_n' : 'rst_n');
/** The project, its reset's pin chosen at its level when it is asked for: the design and the name disagree. */
function answered(plan, name, high, fields = {}) {
  const first = projectOf(plan, { ...WHO, ...fields });
  const isShown = [...plan.resets, ...plan.levels].find(l => l.name === name).sure !== false;
  // (not shown: the check's own level, as the pin proposed)
  if (nameSays(name, high) || !isShown) { assert.deepEqual([first.errors, defaultPins(plan).pins[name], defaultPins(plan).guessed.includes(name)], [[], PIN(high), !isShown]); return first; }
  assert.deepEqual([first.errors, first.files, defaultPins(plan).ask, defaultPins(plan).pins[name]], [[ask(name, high)], [], [{ name, high }], undefined]);
  return projectOf(plan, { ...WHO, ...fields, pins: { ...fields.pins, [name]: PIN(high) } });
}
/** A register that follows its input d, and its reset `name`, of either level, in step with the clock or not. */
const REG = {
  verilog: (name, high, async_, init = '', next = 'd') => verilog(`input clk, input ${name}, input d, output reg q${init}`, `  always @(posedge clk${async_ ? ` or ${high ? 'pos' : 'neg'}edge ${name}` : ''}) if (${high ? '' : '!'}${name}) q <= 0; else q <= ${next};`),
  vhdl: (name, high, async_) => ({ path: 'src/m.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity m is port (clk, ${name}, d : in std_logic; q : out std_logic); end m;
architecture a of m is begin
  ${async_ ? `process (clk, ${name}) begin if ${name} = '${+high}' then q <= '0'; elsif rising_edge(clk) then q <= d; end if; end process;`
    : `process (clk) begin if rising_edge(clk) then if ${name} = '${+high}' then q <= '0'; else q <= d; end if; end if; end process;`}
end a;
` }),
};
/** The exported project simulated, d at 1: q while rst_n is low, and once it is released. */
function inAndOut(project) {
  const lib = compile([{ path: 'project.v', lang: 'verilog', text: file(project, 'src/project.v') }]), design = elaborate(lib, 'tt_um_m');
  assert.deepEqual([...lib.errors, ...design.diags].map(d => d.message), []);
  const sim = new Simulator(design, { maxWaveEvents: 0 }), port = n => design.top.ports.find(x => x.name === n).sig, out = [];
  const set = (n, v) => sim.setSignal(port(n), V.mk(port(n).t.w, BigInt(v)));
  let t = 0;
  const step = f => { t += 1000; sim.at(t, f); sim.run(t); };
  sim.run(0);
  for (let i = 0; i < 12; i++) {
    step(() => { set('clk', 0); set('ena', 1); set('ui_in', 255); set('uio_in', 0); set('rst_n', i < 5 ? 0 : 1); });
    step(() => set('clk', 1));
    if (i === 4 || i === 11) out.push(Number(port('uo_out').val.v) & 1);
  }
  return out;
}

for (const lang of ['verilog', 'vhdl']) test(`#12265 a ${lang} design whose registers need no initial value: its reset's level is the design's, whatever its name; the project leaves its reset`, () => {
  for (const name of ['reset', 'rst', 'clear', 'rst_n', 'reset_n']) for (const high of [true, false]) for (const async_ of [false, true]) {
    const what = `${name}, active ${high ? 'high' : 'low'}, ${async_ ? 'asynchronous' : 'synchronous'}`, r = run(REG[lang](name, high, async_), 'm');
    assert.deepEqual([r.ok, said(r), r.plan.resets, r.plan.levels], [true, [], [], [{ name, high }]], what);
    const p = answered(r.plan, name, high);
    assert.deepEqual([p.errors, p.warnings, p.notes[0]], [[], [], shown(name, high)], what);
    assert.ok(resetLine(p).includes(` \`${name}\` ${shown(name, high).slice(name.length + 8)}`), resetLine(p));
    assert.deepEqual(inAndOut(p), [0, 1], what);
  }
});

test('#12265 the other pin, chosen by hand or kept from another export: said, and it is so: the design stays in reset', () => {
  // (the second, a latch: it comes to rest at 1 by running, so that its level is the check's and not shown)
  for (const high of [true, false]) for (const [src, said] of [[REG.verilog('reset', high), other('reset', high)], [REG.verilog('reset', high, false, ' = 0', 'q | d'), guess('reset', !high)]]) {
    const { plan } = run(src, 'm'), p = projectOf(plan, { ...WHO, pins: { reset: PIN(!high) } });
    assert.equal(plan.resets.length + plan.levels.length, 1);
    assert.deepEqual([p.warnings, p.notes[0]], [[said], said]);
    assert.ok(resetLine(p).endsWith(` **\`reset\` ${said.slice(13)}**`), resetLine(p));
    assert.deepEqual([inAndOut(p), inAndOut(answered(plan, 'reset', high))], [[1, 0], [0, 1]]);
    // (off the reset pin, nothing to say of it)
    assert.deepEqual(projectOf(plan, { ...WHO, pins: { reset: 'ui[7]' } }).warnings, []);
  }
});

// Fourteen designs, most of which set registers by running too (the rest of a timer): a level is stated only when it is the reset's. q ends at 1
// once they run, the inputs at 1, and never while they stay in reset.
const RUNS = {
  'a register': ['input d, output reg q', 'q <= 0;', 'q <= d;'],
  'an asynchronous reset': ['input d, output reg q', 'q <= 0;', 'q <= d;', '', 'async'],
  'a one-shot timer': ['output reg [1:0] c, output reg q', 'c <= 0;', 'begin if (c != 3) c <= c + 1; q <= c == 3; end'],
  'a one-shot timer, its reset through two registers': ['output reg [1:0] c, output reg q', 'c <= 0;', 'begin if (c != 3) c <= c + 1; q <= c == 3; end', '', 'sync'],
  'a timer its reset loads': ['input [1:0] d, output q', 'c <= d;', 'if (c != 0) c <= c - 1;', 'reg [1:0] c; assign q = c == 0;'],
  'a lockout': ['input d, output reg q', 'q <= 0;', 'if (d) q <= 1;'],
  'a saturating counter': ['output q', 'c <= 0;', 'if (c != 3) c <= c + 1;', 'reg [1:0] c; assign q = c == 3;'],
  'a power-up delay': ['output reg q', 'begin c <= 0; q <= 0; end', 'if (c == 7) q <= 1; else c <= c + 1;', 'reg [2:0] c;'],
  'a flag set by running': ['output q', 'c <= 0;', 'begin f <= 1; if (c != 3) c <= c + 1; end', 'reg f; reg [1:0] c; assign q = f & c == 3;'],
  'a pipeline with no reset': ['input d, output q', 'c <= 0;', 'begin p <= d; c <= c | d; end', 'reg p, c; assign q = p & c;'],
  'a state machine that ends': ['input d, output q', 's <= 0;', 'case (s) 0: if (d) s <= 1; 1: s <= 2; default: s <= 3; endcase', 'reg [1:0] s; assign q = s == 3;'],
  'a shift register': ['input d, output q', 'h <= 0;', 'h <= {h[2:0], d};', 'reg [3:0] h; assign q = h[3];'],
  'a register beside a memory': ['input d, input w, output reg q, output reg o', 'q <= 0;', 'begin q <= d; if (w) m1[d] <= d; o <= m1[w]; end', 'reg m1 [0:1];'],
  'two registers, one reset through the other': ['input d, output reg q', 'e <= 0;', 'begin e <= 1; end', 'reg e; always @(posedge clk) if (!e) q <= 0; else q <= d;'],
};
/** q once the project's rst_n is released (null: unknown). */
const ends = p => leavesReset(file(p, 'src/project.v'));
assert.equal(Object.keys(RUNS).length, 14);
for (const [what, [ports, reset, runs, more = '', kind = '']] of Object.entries(RUNS)) test(`#12265 ${what}: its project leaves its reset, of either level; never connected at the wrong one as if it were known`, () => {
  for (const name of ['rst', 'rst_n']) for (const high of [true, false]) {
    const on = `${high ? '' : '!'}${name}`, label = `${name}, active ${high ? 'high' : 'low'}`;
    const r = run(verilog(`input clk, input ${name}, ${ports}`, `  ${more}\n${kind === 'sync' ? `  reg [1:0] sy; always @(posedge clk) sy <= {sy[0], ${on}};\n` : ''}  always @(posedge clk${kind === 'async' ? ` or ${high ? 'pos' : 'neg'}edge ${name}` : ''}) if (${kind === 'sync' ? 'sy[1]' : on}) ${reset} else ${runs}`), 'm');
    assert.deepEqual([r.ok, r.plan && defaultPins(r.plan).error], [true, undefined], label + said(r));
    const outputs = { q: 'uo[0]', ...Object.fromEntries(r.plan.ports.filter(p => p.dir === 'out' && p.name !== 'q').flatMap(p => p.bits).map((b, i) => [b, `uo[${i + 1}]`]).filter(([, p]) => p !== 'uo[8]')) };
    const levels = [...r.plan.resets, ...r.plan.levels];
    if (levels.length) {
      assert.deepEqual([levels.length, levels[0].name, levels[0].high], [1, name, high], label);
      const p = answered(r.plan, name, high, { pins: outputs });
      assert.deepEqual([p.errors, p.warnings, ends(p)], [[], levels[0].sure === false ? [guess(name, high)] : [], 1], label);
      assert.notEqual(ends(projectOf(r.plan, { ...WHO, pins: { ...outputs, [name]: PIN(!high) } })), 1, `${label}: the other pin holds it`);
    } else {   // (not shown: its name's, right when the name says it, and said to be a guess)
      const p = projectOf(r.plan, { ...WHO, pins: outputs });
      assert.deepEqual(p.warnings, [guess(name, !/_n$/.test(name))], label);
      assert.equal(ends(p) === 1, nameSays(name, high), label);
    }
  }
});

// a reset that acts late: while the filter still holds, running settles the registers first (`q <= d`), which is no proof of its level
const LATE = {
  'a glitch filter': ['reg s1%, s2%;', 's1 <= ON; s2 <= s1;', 's1 & s2'],
  'a filter of three': ['reg [2:0] s%;', 's <= {s[1:0], ON};', '&s'],
  'a debouncing counter': ['reg [2:0] s%;', 'if (!(ON)) s <= 0; else if (s != 7) s <= s + 1;', 's == 7'],
};
for (const [what, [decl, filter, on]] of Object.entries(LATE)) test(`#12265 a reset through ${what}: accepted, and never connected at the wrong level as if it were known`, () => {
  for (const name of ['rst', 'rst_n']) for (const high of [true, false]) for (const init of [' = 0', '']) {
    const label = `${name}, active ${high ? 'high' : 'low'}${init}`, src = verilog(`input clk, input ${name}, input d, output reg q${init}, output reg [3:0] c${init}`, `  ${decl.replaceAll('%', init)}
  always @(posedge clk) begin ${filter.replace('ON', `${high ? '' : '!'}${name}`)} if (${on}) begin q <= 0; c <= 0; end else begin q <= d; c <= c + 1; end end`);
    const r = run(src, 'm'), lane = chipRun([src], 'm', { export: { kind: 'librelane', period: 20 } });
    // (with no initial value, d held at 0 while the counter still counts clears q too: the check says both)
    const both = what === 'a debouncing counter' && !init ? [`warning chip-resets src/m.v:1 The design has 2 resets: d, active low, sets q; ${name}, active ${high ? 'high' : 'low'}, sets c. Hold both at power-up; Tiny Tapeout has one reset pin.`] : [];
    assert.deepEqual([r.ok, said(r), lane.ok], [true, both, true], label);
    const found = [...r.plan.resets, ...r.plan.levels].filter(l => l.name === name);
    assert.deepEqual(found.filter(l => l.sure !== false && l.high !== high), [], label);
    const pins = { q: 'uo[0]', ...Object.fromEntries([0, 1, 2, 3].map(i => [`c[${i}]`, `uo[${i + 1}]`])) };
    const p = found.length ? answered(r.plan, name, high, { pins }) : projectOf(r.plan, { ...WHO, pins });
    // (d, taken by the check as a second reset, is said too)
    assert.deepEqual([p.errors, p.warnings.filter(w => !(both.length && w.startsWith('Port <d> is taken as a reset active low, which the design does not show.')))], [[], found.length && found[0].sure !== false ? [] : [guess(name, found.length ? high : !/_n$/.test(name))]], label);
    assert.equal(ends(p) === 1, found.length ? true : nameSays(name, high), label);
  }
});

// a design that works while it is held in reset, clearing a memory, and rests out of it: each level holds registers of its own
test('#12265 a reset that clears a memory word by word: its level is not shown; of a memory longer than the cycles simulated, never a fact', () => {
  const clears = (name, high, words) => { const top = Math.log2(words) - 1; return verilog(`input clk, input ${name}, input we, input [5:0] addr, input [1:0] d, output reg [1:0] q`, `  reg [${top}:0] a; reg [1:0] mem [0:${words - 1}];
  always @(posedge clk) begin if (${high ? '' : '!'}${name}) begin a <= a + 1; mem[a] <= 0; end else begin a <= 0; if (we) mem[addr[${top}:0]] <= d; end q <= mem[addr[${top}:0]]; end`); };
  for (const name of ['rst', 'reset', 'rst_n']) for (const high of [true, false]) {
    const at = `${name}, active ${high ? 'high' : 'low'}`, r = run(clears(name, high, 8), 'm');
    assert.deepEqual([r.ok, r.plan.resets, r.plan.levels, defaultPins(r.plan).ask, projectOf(r.plan, WHO).warnings], [true, [], [], [], [guess(name, !/_n$/.test(name))]], at);
    // (64 words: it looks like the level at which it rests. The evidence is no proof, and no text says that it is)
    const p = projectOf(run(clears(name, high, 64), 'm').plan, WHO), texts = [...p.errors, ...p.notes].filter(t => t.includes(name));
    assert.ok(texts.length && texts.every(t => /looks like|does not show/.test(t) && /Look in the source|put it on/.test(t)), `${at}: ${texts}`);
  }
});

// a reset through a register, and a register with no reset (#12271): the check itself took the level that leaves fewer unknown
const STAGED = (name, high) => verilog(`input clk, input ${name}, input [3:0] a, input [3:0] b, output q, output y`, `  reg q0, r1;
  reg [1:0] sy;
  always @(posedge clk) sy <= {sy[0], ${high ? '' : '!'}${name}};
  always @(posedge clk) if (sy[0]) q0 <= 0; else begin q0 <= a[1]; r1 <= a[3] ^ b[0]; end
  assign q = q0;
  assign y = q0 ^ r1;`);
test('#12271 a reset through a register, beside a register with none: the check holds it at the wrong level, and its pin is asked for, said of the right one; that register reset too, the project leaves its reset', () => {
  for (const name of ['rst', 'rst_n']) for (const high of [true, false]) {
    const src = STAGED(name, high), none = run(src, 'm'), at = h => `active ${h ? 'high' : 'low'}`;
    // (r1 is set by running, not by the reset: more registers are set at the other level. What the design suggests does not refuse it)
    assert.deepEqual([none.ok, said(none), none.plan.resets], [true, [], [{ name, high: !high, sure: false, looks: high }]]);
    assert.ok(none.notes.includes(`The reset is taken to be ${name}, ${at(!high)}, but in the design it looks ${at(high)}: look for it in the source.`), none.notes.join());
    const why = nameSays(name, high) ? `more registers are set with it ${at(!high)}` : `its name suggests ${at(!high)}`;
    assert.deepEqual(projectOf(none.plan, WHO).errors, [`Choose the pin of ${name}: in the design it looks like a reset ${at(high)}, and ${why}. Look in the source: active low, it goes on rst_n; active high, on rst_n, inverted. Connected wrongly, the design stays in reset for ever.`]);
    const chosen = projectOf(none.plan, { ...WHO, pins: { [name]: PIN(high) } });
    assert.deepEqual([chosen.errors, chosen.warnings, inAndOut(chosen)], [[], [taken(name, high, `but more registers are set with it ${at(!high)}`)], [0, 1]]);
    assert.deepEqual(projectOf(none.plan, { ...WHO, pins: { [name]: PIN(!high) } }).warnings, [other(name, high)]);
    const r = run({ ...src, text: src.text.replace('q0 <= 0;', 'begin q0 <= 0; r1 <= 0; end') }, 'm'), p = answered(r.plan, name, high);
    assert.deepEqual([r.ok, said(r)], [true, []]);
    assert.deepEqual([...r.plan.resets, ...r.plan.levels].map(x => [x.name, x.high, x.sure ?? true]), [[name, high, true]]);
    assert.deepEqual(p.warnings, []);
    assert.deepEqual(inAndOut(p), [0, 1], `${name} ${high}`);
  }
});

test('#12271 a level the check cannot tell is said as a doubt, by the check and in the project', () => {
  // (in reset st is 0, out of it 1: either could be the reset)
  const r = run(verilog('input clk, input rst, input [3:0] a, input [3:0] b, output y', `  reg st, r1;
  reg [1:0] sy;
  always @(posedge clk) sy <= {sy[0], rst};
  always @(posedge clk) if (sy[0]) st <= 0; else begin st <= 1; r1 <= a[3] ^ b[0]; end
  assign y = st ^ r1;`), 'm');
  assert.equal(r.ok, true);
  // (the check took the other level than the name's: its pin is the one proposed, and it is said to be a guess)
  assert.deepEqual([defaultPins(r.plan).ask, defaultPins(r.plan).guessed, projectOf(r.plan, WHO).warnings], [[], ['rst'], [guess('rst', false)]]);
  assert.deepEqual(projectOf(r.plan, { ...WHO, pins: { rst: '!rst_n' } }).warnings, [guess('rst', true)]);
  for (const x of r.plan.resets) assert.ok(!x.sure && r.notes.includes(`The reset is taken to be ${x.name}, active ${x.high ? 'high' : 'low'}, which the design does not show: look for it in the source.`), r.notes.join());
});

test('#12265 a level the design does not show: its name\'s, said to be a guess in the README and the notes', () => {
  // (an enable named as a reset; one that no register reads; one whose two levels both set the register)
  for (const body of ['if (NAME) q <= d;', 'q <= d;', 'if (NAME) q <= 0; else q <= 1;']) for (const [name, high] of [['rst', true], ['rst_n', false]]) {
    const r = run(verilog(`input clk, input ${name}, input d, output reg q`, `  always @(posedge clk) ${body.replaceAll('NAME', name)}`), 'm'), p = projectOf(r.plan, WHO);
    assert.deepEqual([r.ok, r.plan.resets, r.plan.levels], [true, [], []], body);
    assert.deepEqual([defaultPins(r.plan).pins[name], p.warnings, p.notes[0]], [PIN(high), [guess(name, high)], guess(name, high)], body);
    assert.ok(resetLine(p).endsWith(` **\`${name}\` ${guess(name, high).slice(name.length + 8)}**`), resetLine(p));
  }
});

test('#12265 a reset the check found, at its name\'s level: nothing to say of it', () => {
  for (const [name, high] of [['reset', true], ['rst_n', false]]) {
    const r = run(REG.verilog(name, high, false, ' = 0', 'q ^ d'), 'm'), p = projectOf(r.plan, WHO);
    assert.deepEqual([r.ok, r.plan.resets, r.plan.levels, p.warnings], [true, [{ name, high, sure: true }], [], []], name);
    assert.ok(!/Port <|taken as/.test(p.notes.join() + resetLine(p)));
  }
});

test('#12265 the reset not checked to the end: its level, not looked for, is said to be a guess, with the mark', () => {
  const now = Date.now;
  let looks = 0;
  Date.now = () => now() + 60000 * looks++;
  let r;
  try { r = chipRun([REG.verilog('reset', false, false, ' = 0')], 'm', { export: { kind: 'tinytapeout', evenUnchecked: true } }); } finally { Date.now = now; }
  const p = projectOf(r.plan, WHO);
  assert.deepEqual([p.warnings.length, p.warnings[1]], [2, guess('reset', true)]);
  assert.match(p.warnings[0], /^The project is marked "reset not checked"/);
  assert.match(resetLine(p), /was not checked\. \*\*`reset` is taken as a reset active high/);
});

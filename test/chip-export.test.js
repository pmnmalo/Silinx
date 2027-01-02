// A design exported for a chip's flow (#11128, core/chip-export.js, core/chip-librelane.js): LibreLane's project of a design in
// VHDL and in Verilog, its files' content; no file of a design with an error, of two clocks or of a clock in a bus; a design
// with no clock; the flat Verilog compiled again and simulated beside the design; what the README says of the check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';
import { chipRun } from '../core/chip-export.js';
import { PERIOD, PROCESSES, periodError } from '../core/chip-process.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const V1 = { path: 'src/cnt.v', lang: 'verilog', text: `module cnt (input clk, input rst, input [3:0] d, output reg [3:0] q = 0);
  always @(posedge clk) if (rst) q <= 0; else q <= q + d;
endmodule
` };
const VHDL = { path: 'src/cnt.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end cnt;
architecture a of cnt is signal c : unsigned(3 downto 0) := "0000"; begin
  q <= std_logic_vector(c);
  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= "0000"; else c <= c + unsigned(d); end if; end if; end process;
end a;
` };
const run = (src, top, wanted = {}) => chipRun([src].flat(), top, { export: { kind: 'librelane', ...wanted } });
const verilog = (ports, body) => ({ path: 'm.v', lang: 'verilog', text: `module m (${ports});\n${body}\nendmodule\n` });
const said = r => r.diags.map(d => `${d.severity} ${d.check} ${d.file}:${d.line} ${d.message}`);
const file = (r, p) => r.files.find(f => f.path === p)?.text;

// the outputs of `top` over the same clock cycles
function outputs(src, top) {
  const lib = compile([src]), design = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...design.diags].map(d => d.message), [], 'no error, no warning');
  const sim = new Simulator(design, { maxWaveEvents: 0 }), port = n => design.top.ports.find(p => p.name.toLowerCase() === n).sig, out = [];
  let t = 0;
  const step = f => { t += 1000; sim.at(t, f); sim.run(t); };
  const set = (n, v) => sim.setSignal(port(n), V.withSign(V.mk(port(n).t.w, BigInt(v)), port(n).t.s));
  sim.run(0);
  for (let i = 0; i < 12; i++) { step(() => { set('clk', 0); set('rst', i < 2 ? 1 : 0); set('d', (i * 5) % 16); }); step(() => set('clk', 1)); out.push(Number(port('q').val.v)); }
  assert.ok(new Set(out).size > 4, out.join());
  return out;
}

for (const src of [VHDL, V1]) test(`#11128 a LibreLane project of a ${src.lang} design: its files, no warning`, () => {
  const r = run(src, 'cnt', { period: 12.5 });
  assert.deepEqual([r.ok, said(r), r.notes, r.clock], [true, [], ['The reset is rst, active high.'], 'clk']);
  assert.deepEqual(r.files.map(f => f.path), ['cnt.v', 'config.json', 'cnt.sdc', 'README.md']);
  assert.deepEqual(JSON.parse(file(r, 'config.json')), { DESIGN_NAME: 'cnt', VERILOG_FILES: 'dir::cnt.v', CLOCK_PORT: 'clk', CLOCK_PERIOD: 12.5,
    PNR_SDC_FILE: 'dir::cnt.sdc', SIGNOFF_SDC_FILE: 'dir::cnt.sdc' });
  const sdc = file(r, 'cnt.sdc');
  assert.match(sdc, /^create_clock -name clk -period \$period \[get_ports \{clk\}\]$/m);
  assert.match(sdc, /^set period \$::env\(CLOCK_PERIOD\)$/m);
  assert.ok(!/12\.5/.test(sdc), 'the period is config.json\'s alone');
  // (each delay has its reason in the comment above it)
  for (const cmd of ['set_clock_uncertainty', 'set_clock_transition', 'set outside', 'set_driving_cell', 'set_max_fanout', 'set derate']) {
    const block = sdc.split('\n\n').find(b => b.includes(`\n${cmd}`));
    assert.match(block ?? '', /^# /, `${cmd}: its reason`);
  }
  const readme = file(r, 'README.md');
  assert.match(readme, /librelane --pdk sky130A config\.json/);
  assert.match(readme, /- Clock: `clk`, 12\.5 ns/);
  assert.match(readme, /- Reset: `rst`, active high\. .*hold the reset at power-up/);
  assert.match(readme, /\*\*A setup violation:\*\* .*LibreLane ends with an error\./);
  assert.ok(readme.includes(`- \`${src.path}\``), 'the sources, whose licences it keeps');
  // the flat Verilog: read again, it counts as the design does
  assert.deepEqual(outputs({ path: 'cnt.v', lang: 'verilog', text: file(r, 'cnt.v') }, 'cnt'), outputs(src, 'cnt'));
});

test('#11128 a design with an error makes no file, with its error', () => {
  const r = run({ ...V1, text: V1.text.replace('if (rst) q <= 0; else ', '') }, 'cnt');
  assert.deepEqual([r.ok, r.files], [false, []]);
  assert.deepEqual(said(r), ['error chip-no-reset src/cnt.v:1 Register <q> has a known value at the start of the simulation, and an unknown one on a chip: the design has no reset input that sets it in 40 clock cycles.']);
});

test('#11128 a reset not checked to the end (the time over) makes no file, whatever the design: a warning, no error', () => {
  const now = Date.now;
  let looks = 0;
  Date.now = () => now() + 60000 * looks++;
  let r;
  try { r = run(V1, 'cnt'); } finally { Date.now = now; }
  assert.deepEqual([r.ok, r.files, r.unchecked, r.diags.map(d => `${d.severity}: ${d.message}`)], [false, [], 'the reset was not checked to the end, so the design is neither accepted nor refused',
    ['warning: Whether the reset sets every register was not checked: it takes too long.']]);
  assert.equal(run(V1, 'cnt').files.length, 4);
});

test('#11128 two clocks, or a clock that is a bit of a bus: refused, no file', () => {
  const two = run(verilog('input ca, input cb, input d, output reg p, output reg q', '  always @(posedge ca) p <= d;\n  always @(posedge cb) q <= d;'), 'm');
  assert.deepEqual([two.ok, two.files, said(two)], [false, [], ['error chip-clocks m.v:1 The design has 2 clocks: ca, cb. Its project for a chip is made for one.']]);
  const bus = run(verilog('input [1:0] c, input d, output reg q', '  always @(posedge c[0]) q <= d;'), 'm');
  assert.deepEqual([bus.ok, bus.files, said(bus)], [false, [], ['error chip-clocks m.v:1 The design\'s clock is a bit of <c>: its project for a chip takes a clock input of one bit.']]);
});

// a module and a clock of any characters: a path out of the folder, Tcl's own
const NASTY = "goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit.";
const escaped = (top, clk) => ({ path: 'm.v', lang: 'verilog', text: `// one\nmodule ${top}(\n  input ${clk}, input rst, output reg q = 0);\n  always @(posedge ${clk}) if (rst) q <= 0; else q <= ~q;\nendmodule\n` });
const extended = (top, clk) => ({ path: 'm.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;\nentity ${top} is port (\n  ${clk}, rst : in std_logic; q : out std_logic); end entity;\narchitecture a of ${top} is signal r : std_logic := '0'; begin\n  process (${clk}) begin if rising_edge(${clk}) then if rst = '1' then r <= '0'; else r <= not r; end if; end if; end process;\n  q <= r;\nend a;\n` });

test('#11128 a module\'s or a clock\'s name that is not plain: refused at its line, no file (a path out of the folder, Tcl\'s commands)', () => {
  const refused = (r, ...want) => assert.deepEqual([r.ok, r.files, said(r)], [false, [], want]);
  refused(run(escaped('\\a/../b ', 'clk'), 'a/../b'), `error chip-name m.v:2 The module's name, <a/../b>, ${NASTY}`);
  refused(run(escaped('m', '\\c}];x '), 'm'), `error chip-name m.v:3 The clock's name, <c}];x>, ${NASTY}`);
  refused(run(extended('\\a/../b\\', 'clk'), '\\a/../b\\'), `error chip-name m.vhd:2 The module's name, <\\a/../b\\>, ${NASTY}`);
  refused(run(extended('m', '\\c}];x\\'), 'm'), `error chip-name m.vhd:3 The clock's name, <\\c}];x\\>, ${NASTY}`);
  for (const n of ['$x', 'a.b', '[exit]', '1a', 'a;b', 'a-b']) assert.equal(run(escaped('m', `\\${n} `), 'm').ok, false, n);
  // an escaped name that is plain is that name
  const r = run(escaped('\\cnt_1 ', '\\clk '), 'cnt_1');
  assert.deepEqual([r.ok, said(r), r.clock, r.files.map(f => f.path)], [true, [], 'clk', ['cnt_1.v', 'config.json', 'cnt_1.sdc', 'README.md']]);
});

test('#11128 the design\'s other names: none in the settings nor in the constraints; quoted in the README, one line each', () => {
  const src = { path: 'src/a`\n# b<i>.v', lang: 'verilog', text: 'module m (input clk, input \\r}[`x , input \\d;<b>[exit] , output reg \\q}` , output reg l = 0);\n  always @(posedge clk) if (\\r}[`x ) l <= 0; else l <= l ^ ~\\d;<b>[exit] ;\n  always @* if (clk) \\q}` = l;\nendmodule\n' };
  const r = run(src, 'm'), readme = file(r, 'README.md');
  assert.equal(r.ok, true, said(r).join('\n'));
  // (a line break in a source's path ends no comment of the flat Verilog)
  assert.match(file(r, 'm.v'), /^ *\/\/ .*src\/a` # b<i>\.v/m);
  assert.deepEqual(file(r, 'm.v').split('\n').filter(l => l.startsWith('# b')), []);
  assert.deepEqual(compile([{ path: 'm.v', lang: 'verilog', text: file(r, 'm.v') }]).errors, []);
  for (const f of ['config.json', 'm.sdc']) assert.doesNotMatch(file(r, f), /exit|r}\[|q}/, f);
  assert.ok(readme.includes("- Reset: `r}['x`, active high."), readme);
  assert.ok(readme.includes("- `src/a' # b<i>.v`\n"));
  assert.match(readme, /^- Warning, `src\/a' # b<i>\.v` line 3: `Signal <q}'> is a latch: [^`]*`$/m);
});

test('#11128 a design with no clock: timed against a clock of no pin', () => {
  const r = run(verilog('input a, input b, output y', '  assign y = a & b;'), 'm');
  assert.deepEqual([r.ok, said(r), r.clock, JSON.parse(file(r, 'config.json')).CLOCK_PORT], [true, [], null, null]);
  const sdc = file(r, 'm.sdc');
  assert.match(sdc, /^create_clock -name virtual -period \$period$/m);
  assert.match(sdc, /^set_input_delay \$outside -clock \$clock \[all_inputs\]$/m);
  assert.match(file(r, 'README.md'), /- Clock: none\. .*\n- Reset: none found\.\n/);
});

test('#11128 the README keeps the check\'s warnings, and says how a latch that is meant is passed', () => {
  const r = run(verilog('input g, input d, output reg q', '  always @* if (g) q = d;'), 'm');
  assert.deepEqual([r.ok, said(r)], [true, ['warning chip-latch m.v:2 Signal <q> is a latch: LibreLane stops at one unless the project says it is meant.']]);
  const readme = file(r, 'README.md');
  assert.ok(readme.includes('- Warning, `m.v` line 2: `Signal <q> is a latch'));
  assert.ok(readme.includes('add `"LINTER_ERROR_ON_LATCH": false` to `config.json`'));
  assert.ok(!file(run(V1, 'cnt'), 'README.md').includes('latch'));
});

test('#11128 the clock\'s period and the processes', () => {
  const why = 'the clock period is a number of ns from 1 to 10000, of 3 decimal places at most';
  assert.deepEqual(['1', '20', 12.5, '10000', ' 25 ', '1.125'].map(periodError), Array(6).fill(null));
  assert.deepEqual(['', '0', '0.5', '-3', '10001', '1e3', '20 ns', '1.0625', 'x', NaN].map(periodError), Array(10).fill(why));
  assert.deepEqual([PERIOD, PROCESSES.map(p => p.id), Object.isFrozen(PROCESSES[0])], [20, ['sky130'], true]);
});

test('#11128 with no export asked for, the check alone: no files', () => {
  assert.equal('files' in chipRun([V1], 'cnt'), false);
});

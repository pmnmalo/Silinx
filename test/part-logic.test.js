// A part package's state machine and module of HDL (#6394, phase 2: core/part-check-logic.js, core/part-logic.js): a
// toggle's state machine and a 2-bit counter's module, in Verilog and in VHDL, each a chip whose core Try it's engine
// runs as the circuit's generated HDL does (compiled, elaborated and simulated in VHDL and in Verilog, no warnings, the
// same outputs); the hostile modules refused with their exact reasons before anything uses them (a system task, a
// file, a directive, a library, a loop that never ends, one under one combination of the inputs, $finish, a clock of
// its own past the budget), their ports matched to the pins; a state machine's errors; nothing written for a refused one.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkPart, checkPartText, partFile, PartError } from '../core/part-check.js';
import { partProblem, partDefOf, partPackagesOf, importPartText, partSummary } from '../core/part-package.js';
import { hdlProblem, LOGIC_LIMITS } from '../core/part-check-logic.js';
import { useProjectParts } from '../core/circuit-kicad.js';
import { setProjectParts } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { circuitPorts } from '../core/circuit.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { msiBench, circuitBench } from './circuit-helpers.mjs';

const TOGGLE = fs.readFileSync(new URL('./fixtures/parts/toggle.silinx-part.json', import.meta.url), 'utf8');
const base = () => JSON.parse(TOGGLE);
const store = (files) => ({ fileTree: async () => Object.keys(files), readFile: async (_, f) => files[f], writeFile: async (_, f, t) => { files[f] = t; } });
beforeEach(() => setProjectParts([]));

const PINS = [{ n: 1, name: 'CLK', dir: 'in' }, { n: 2, name: 'RST', dir: 'in' }, { n: 4, name: 'GND', dir: 'gnd' }, { n: 5, name: 'Q0', dir: 'out' }, { n: 6, name: 'Q1', dir: 'out' }, { n: 8, name: 'VCC', dir: 'vcc' }];
const COUNTER = {
  verilog: 'module cnt2(input clk, input rst, output q0, output q1);\n  reg [1:0] c = 2\'b00;\n  always @(posedge clk) if (rst) c <= 2\'b00; else c <= c + 2\'b01;\n  assign q0 = c[0];\n  assign q1 = c[1];\nendmodule\n',
  vhdl: 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n\nentity cnt2 is\n  port (clk, rst : in std_logic; q0, q1 : out std_logic);\nend entity cnt2;\n\narchitecture rtl of cnt2 is\n  signal c : unsigned(1 downto 0) := "00";\nbegin\n  process (clk)\n  begin\n    if rising_edge(clk) then\n      if rst = \'1\' then c <= "00"; else c <= c + 1; end if;\n    end if;\n  end process;\n  q0 <= c(0);\n  q1 <= c(1);\nend architecture rtl;\n',
};
const hdlPart = (lang, source, over = {}) => ({ ...base(), id: `cnt2_${lang === 'vhdl' ? 'vh' : 'v'}`, name: 'Counter', number: 'CNT2', description: 'A 2-bit counter', pins: PINS,
  behaviour: { kind: 'hdl', delay: 12, language: lang, module: 'cnt2', source }, ...over });
const refusedNow = (m, reason) => assert.throws(() => checkPart(m), (e) => e instanceof PartError && e.message === reason, reason);
const problem = (m) => partProblem(checkPart(m));

// ------------------------------------------------------------------ in a circuit
const LANGS = ['vhdl', 'verilog'];
const file = (lang) => (lang === 'vhdl' ? 'dut.vhd' : 'dut.v');
const hdlDiags = (lang, code, top) => { const lib = compile([{ path: file(lang), text: code }]); const d = elaborate(lib, top); return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.message}`); };
function hdlRun(m, lang, vectors) {
  const { inputs, outputs } = circuitPorts(m);
  const r = simulate([{ path: file(lang), text: generateCircuit(m, lang).code }, { path: 'tb.v', text: circuitBench(m, vectors, { ins: inputs.map((x) => x.name), outs: outputs.map((x) => x.name) }) }], 'tb', { until: 1e9 });
  assert.deepEqual(r.errors, []);
  return r.sim.log.map((e) => String(e.text).trim()).filter((s) => /^[01xz]+$/.test(s));
}
function engineRun(m, vectors) {
  const { inputs, outputs } = circuitPorts(m), sim = createCircuitSim(m);
  sim.run();
  return vectors.map((v) => { for (const i of inputs) sim.set(i.part, v[i.name] === 1); sim.run(); return outputs.map((o) => sim.outputs()[o.name]).join(''); });
}
// a clock's cycles: reset held for one, then `n` (each: low, then high), an input held as given
const cycles = (n, rest = () => ({})) => [{ clk: 0, rst: 1, ...rest(0) }, { clk: 1, rst: 1, ...rest(0) }, ...Array.from({ length: n }, (_, k) => [{ clk: 0, rst: 0, ...rest(k + 1) }, { clk: 1, rst: 0, ...rest(k + 1) }]).flat()];

test('#6394 a state machine\'s part: a chip whose core is Silinx\'s FSM; Try it and its HDL in VHDL and in Verilog, no warnings, the same outputs', async () => {
  const p = checkPartText(TOGGLE);
  assert.deepEqual(p.behaviour.states, [{ name: 'OFF', outputs: { Q: '0' } }, { name: 'LIT', outputs: { Q: '1' } }]);
  assert.equal(partFile(p).text, TOGGLE, 'written back as it was');
  assert.equal(partSummary(p), 'a state machine of 2 state(s) and 2 transition(s), its delay 15 ns');
  const r = await useProjectParts(store({ 'parts/toggle.silinx-part.json': TOGGLE }), 'p');
  assert.deepEqual([r.errors, r.notes], [[], []]);
  assert.equal(partInfo('parts/toggle.silinx-part.json').about, 'Simulated by its state machine, in Try it and in the HDL.');
  const m = msiBench('parts/toggle.silinx-part.json', { name: 'tg' });
  assert.deepEqual(checkCircuit(m), []);
  // (T high on cycles 1, 2 and 4: Q 1, 0, 0, 1 after them)
  const v = cycles(4, (k) => ({ t: [0, 1, 1, 0, 1][k] }));
  const want = engineRun(m, v);
  assert.deepEqual(want, ['0', '0', '0', '1', '1', '0', '0', '0', '0', '1']);
  for (const lang of LANGS) {
    const code = generateCircuit(m, lang).code;
    assert.match(code, lang === 'vhdl' ? /^entity tg_p_toggle_core is$/m : /^module tg_p_toggle_core\b/m, lang);
    assert.match(code, /Parts {7}: U1 \(TGL1, by its state machine\)/, lang);
    assert.deepEqual(hdlDiags(lang, code, 'tg'), [], `${lang}: no warnings`);
    assert.deepEqual(hdlRun(m, lang, v), want, lang);
  }
});

test('#6394 a module of HDL\'s part, in Verilog and in VHDL: compiled, its ports its pins, run in Try it and in the circuit\'s HDL in either language', async () => {
  for (const lang of ['verilog', 'vhdl']) {
    const p = checkPart(hdlPart(lang, COUNTER[lang]));
    assert.equal(partProblem(p), null, lang);
    assert.equal(partSummary(p), `a ${lang === 'vhdl' ? 'VHDL' : 'Verilog'} module cnt2, its delay 12 ns`);
    const path = `parts/${p.id}.silinx-part.json`;
    const d = partDefOf(path, p);
    assert.equal(d.core[lang].split('\n').filter((l) => !/silinx: ignore data-as-clock/.test(l)).join('\n'), COUNTER[lang].trim(), 'its own text in its own language, its clocked lines noted');
    assert.equal(d.core.live, lang);
    await useProjectParts(store({ [path]: partFile(p).text }), 'p');
    assert.equal(partInfo(path).about, 'Simulated by its module of HDL, in Try it and in the HDL.');
    const m = msiBench(path, { name: 'cn' });
    assert.deepEqual(checkCircuit(m), [], lang);
    const v = cycles(5);
    const want = engineRun(m, v);
    assert.deepEqual(want, ['00', '00', '00', '10', '10', '01', '01', '11', '11', '00', '00', '10'], `${lang}: the engine counts (q0 first)`);
    for (const out of LANGS) {
      const code = generateCircuit(m, out).code;
      assert.deepEqual(hdlDiags(out, code, 'cn'), [], `${lang} in ${out}: no warnings`);
      assert.deepEqual(hdlRun(m, out, v), want, `${lang} in ${out}`);
    }
  }
});

test('#6394 the grammar of a state machine and of a module of HDL: each refused with its reason', () => {
  const b = base().behaviour, F = (x) => ({ ...base(), behaviour: { ...b, ...x } });
  refusedNow(F({ clock: 'Q' }), '"behaviour.clock" Q is the pin 5, out, not in');
  refusedNow(F({ clock: 'X' }), '"behaviour.clock" "X" is no pin\'s name');
  refusedNow(F({ reset: undefined }), '"behaviour.reset" is not an object');
  refusedNow(F({ reset: { pin: 'CLK', active: 'high', sync: true } }), '"behaviour.reset.pin" is its clock');
  refusedNow(F({ reset: { ...b.reset, active: 'up' } }), '"behaviour.reset.active" is not high or low');
  refusedNow(F({ encoding: 'johnson' }), '"behaviour.encoding" is not one of binary, gray, onehot, enum');
  refusedNow(F({ states: [{ name: 'on' }] }), 'state 1\'s "name" is not a name of 1 to 16 letters, digits and single underscores, starting with a letter, nor a reserved word of VHDL or Verilog');
  refusedNow(F({ states: [{ name: 'A' }, { name: 'a' }] }), 'the state a is listed twice');
  refusedNow(F({ states: [{ name: 'T' }] }), 'the state T has a pin\'s name');
  refusedNow(F({ states: [{ name: 'A', outputs: { T: '1' } }] }), 'state A\'s output T is the pin 3, in, not out');
  refusedNow(F({ states: [{ name: 'A', outputs: { Q: 'Z' } }] }), 'state A\'s Q is not "0" or "1"');
  refusedNow(F({ states: Array.from({ length: 65 }, (_, k) => ({ name: `S${k}` })) }), '"behaviour.states" is not a list of 1 to 64 states');
  refusedNow(F({ initial: 'NONE' }), '"behaviour.initial" "NONE" is no state\'s name');
  refusedNow(F({ transitions: [{ from: 'OFF', to: 'LIT', cond: 'T; end' }] }), 'transition 1\'s "cond" is not a condition of at most 200 characters (its inputs\' names, 0, 1, ! ~ & | ^ = \' and parentheses)');
  refusedNow(F({ transitions: [{ from: 'OFF', to: 'LIT', cond: 'T'.repeat(201) }] }), 'transition 1\'s "cond" is not a condition of at most 200 characters (its inputs\' names, 0, 1, ! ~ & | ^ = \' and parentheses)');
  refusedNow(F({ transitions: [{ from: 'OFF', to: 'LIT', code: 'x' }] }), 'transition 1 has "code", which a part may not have');
  const H = (x) => hdlPart('verilog', COUNTER.verilog, { behaviour: { kind: 'hdl', delay: 12, language: 'verilog', module: 'cnt2', source: COUNTER.verilog, ...x } });
  refusedNow(H({ language: 'systemc' }), '"behaviour.language" is not vhdl or verilog');
  refusedNow(H({ module: 'module' }), '"behaviour.module" is not a name of 1 to 32 letters, digits and single underscores, starting with a letter, nor a reserved word of VHDL or Verilog');
  refusedNow(H({ source: ' '.repeat(LOGIC_LIMITS.source) + COUNTER.verilog }), '"behaviour.source" is over 32 KB');
  refusedNow(H({ source: `${COUNTER.verilog}\u202e` }), '"behaviour.source" has a control or direction-override character');
  refusedNow(H({ script: 'x' }), '"behaviour" has "script", which a part may not have');
  refusedNow({ ...hdlPart('verilog', COUNTER.verilog), footprint: 'PinHeader_1x08_P2.54mm' }, 'a part with a module of HDL is a chip: its footprint a DIP');
  refusedNow({ ...base(), family: undefined }, 'a part with a state machine says its "family" (ttl or cmos): how its inputs read a floating pin');
});

test('#6394 hostile modules: what reaches outside or stops the simulation refused by its text, with the line', () => {
  const v = (body) => `module cnt2(input clk, input rst, output q0, output q1);\n  assign q0 = clk;\n  assign q1 = rst;\n${body}\nendmodule\n`;
  const cases = [
    [v('  initial $system("rm -rf /");'), '"behaviour.source": its line 4 calls $system: a part\'s module calls no system task but $signed, $unsigned, $clog2, $bits'],
    [v('  reg [7:0] m [0:3];\n  initial $readmemh("/etc/passwd", m);'), '"behaviour.source": its line 5 calls $readmemh: a part\'s module calls no system task but $signed, $unsigned, $clog2, $bits'],
    [v('  initial $finish;'), '"behaviour.source": its line 4 calls $finish: a part\'s module calls no system task but $signed, $unsigned, $clog2, $bits'],
    [v('  integer f;\n  initial f = $fopen("x.txt", "w");'), '"behaviour.source": its line 5 calls $fopen: a part\'s module calls no system task but $signed, $unsigned, $clog2, $bits'],
    [`\`include "/etc/passwd"\n${v('')}`, '"behaviour.source": its line 1 has the directive `include: a part\'s module has none but `timescale'],
  ];
  for (const [source, why] of cases) refusedNow(hdlPart('verilog', source), why);
  // (in a comment or a string: not code)
  assert.equal(hdlProblem('// $system is not called\nmodule m; endmodule', 'verilog'), null);
  assert.equal(hdlProblem('`timescale 1ns/1ps\nmodule m; endmodule', 'verilog'), null);
  const vh = (decl, body = '') => COUNTER.vhdl.replace('architecture rtl of cnt2 is', `architecture rtl of cnt2 is\n${decl}`).replace('  q0 <= c(0);', `${body}  q0 <= c(0);`);
  refusedNow(hdlPart('vhdl', `use std.textio.all;\n${COUNTER.vhdl}`), '"behaviour.source": its line 1 uses textio: a part\'s module reads and writes no file and does not stop the simulation');
  refusedNow(hdlPart('vhdl', vh('  file f : text open read_mode is "/etc/passwd";')), '"behaviour.source": its line 10 uses file: a part\'s module reads and writes no file and does not stop the simulation');
  refusedNow(hdlPart('vhdl', `library std;\nuse std.env.all;\n${COUNTER.vhdl}`), '"behaviour.source": its line 2 uses std.env: a part\'s module reads and writes no file and does not stop the simulation');
  refusedNow(hdlPart('vhdl', `library unisim;\n${COUNTER.vhdl}`), '"behaviour.source": its line 1 uses the library unisim: a part\'s module uses none but ieee\'s');
  assert.equal(hdlProblem('-- a file of lines\n"textio" ', 'vhdl'), null, 'a comment, a string');
});

test('#6394 a module that does not compile, does not fit its pins, or does not settle: refused with its reason, within its budget', () => {
  const V = (body) => hdlPart('verilog', `module cnt2(input clk, input rst, output q0, output q1);\n${body}\nendmodule\n`);
  assert.match(problem(V('  assign q0 = ;')), /^its module does not compile: /);
  assert.equal(problem(hdlPart('verilog', 'module other(input clk, input rst, output q0, output q1); endmodule')), 'its module cnt2 cannot be elaborated: top module \'cnt2\' not found');
  assert.equal(problem(hdlPart('verilog', 'module cnt2(input clk, output q0, output q1); endmodule')), 'its module cnt2 has no port rst (its pin 2, RST)');
  assert.equal(problem(hdlPart('verilog', 'module cnt2(input clk, input rst, input q0, output q1); endmodule')), 'its module cnt2\'s port q0 is an input, its pin 5 an output');
  assert.equal(problem(hdlPart('verilog', 'module cnt2(input clk, input [1:0] rst, output q0, output q1); endmodule')), 'its module cnt2\'s port rst is 2 bits wide, a pin one');
  assert.equal(problem(hdlPart('verilog', 'module cnt2(input clk, input rst, output q0, output q1, input en); endmodule')), 'its module cnt2\'s port en is no input or output pin of the part');
  // a loop that never ends, one under one combination of its inputs, a clock of its own past the events' budget
  const t0 = Date.now();
  assert.match(problem(V('  reg r;\n  assign q0 = r;\n  assign q1 = 0;\n  always @* begin r = 0; while (1) r = ~r; end')), /^its module cnt2 cannot run: /);
  assert.match(problem(V('  reg r;\n  assign q0 = r;\n  assign q1 = 0;\n  always @* begin r = 0; if (clk & rst) while (1) r = ~r; end')), /^its module cnt2 stops with CLK=1, RST=1: /);
  // (a clock of its own every 0.1 ps: 500 000 steps of its time in a step of 50 ns)
  assert.equal(problem(hdlPart('verilog', '`timescale 1ns/1fs\nmodule cnt2(input clk, input rst, output q0, output q1);\n  reg r = 0;\n  assign q0 = r;\n  assign q1 = 0;\n  always #0.0001 r = ~r;\nendmodule\n')),
    'its module cnt2 cannot run: more than 100000 events in one step of 50 ns');
  assert.match(problem(V('  reg r = 0;\n  assign q0 = r;\n  assign q1 = 0;\n  always #0 r = ~r;')), /^its module cnt2 cannot run: process 'always_\d+' loops forever without waiting/);
  assert.ok(Date.now() - t0 < 8000, `${Date.now() - t0} ms`);
});

test('#6394 a state machine\'s error said; a refused package read with the project\'s parts said, none written by importPartText', async () => {
  const b = base().behaviour;
  assert.match(problem({ ...base(), behaviour: { ...b, transitions: [{ from: 'OFF', to: 'LIT', cond: 'T & NOPE' }] } }), /^its state machine: /);
  const bad = partFile(checkPart(hdlPart('verilog', 'module cnt2(input clk, output q0, output q1); endmodule'))).text;
  const r = await partPackagesOf({ 'parts/cnt2_v.silinx-part.json': bad });
  assert.deepEqual(r.errors, ['parts/cnt2_v.silinx-part.json: its module cnt2 has no port rst (its pin 2, RST)']);
  assert.deepEqual(r.defs, []);
  const files = {};
  await assert.rejects(importPartText(store(files), 'p', bad), { message: 'its module cnt2 has no port rst (its pin 2, RST)' });
  assert.deepEqual(files, {});
});

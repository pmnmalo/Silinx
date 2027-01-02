// The example reaction-chip (#11130): a reaction timer made to be a chip. Its VHDL and the Verilog generated from it, each under its
// test bench with no warning; what its test bench finds when the design is wrong; Check for a Chip's answer, the same for both, and
// what it says when one register's reset is taken out; its two exports, Tiny Tapeout's wrapper simulated beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../core/c-hdl-ready.js';
import { chipCheck } from '../core/chip-checks.js';
import { chipRun } from '../core/chip-export.js';
import { simulate } from '../core/compile.js';
import { projectOf } from '../core/tiny-tapeout.js';
import { translateSource } from '../core/translate.js';
import { checkPlan } from '../core/verification-plan.js';
import { example } from '../scripts/example-project.mjs';

const E = example('reaction-chip'), VHDL = E.design, TB = E.sim[0];
const VERILOG = VHDL.map(s => {
  const r = translateSource(s.text, { path: s.path, to: 'verilog', sources: VHDL });
  assert.deepEqual([r.ok, r.errors], [true, []], s.path);
  return { path: s.path.replace(/vhd$/, 'v'), lang: 'verilog', role: 'design', text: r.text };
});
const said = d => `${d.severity} ${d.file}:${d.line} ${d.message}`;
const HIGH = 'The reset is rst, active high.';
/** The lines its test bench prints over a design. */
function bench(design) {
  const r = simulate([...design, TB], 'tb_reaction', { until: 1e9 });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags.map(said), [], 'no warnings');
  return r.sim.log.map(l => `${l.kind}: ${l.text}`);
}
const edited = (file, from, to) => VHDL.map(s => {
  if (s.path !== `src/${file}.vhd`) return s;
  assert.equal(s.text.split(from).length, 2, from);
  return { ...s, text: s.text.replace(from, () => to) };
});

test('#11130 reaction-chip\'s project: no board, no constraints, its four sources and its test bench; none of its registers has an initial value', () => {
  const pj = E.project;
  assert.deepEqual([pj.board, pj.constraints, pj.top, pj.simTop, pj.preferredLanguage], [null, null, '', 'tb_reaction', 'vhdl']);
  assert.deepEqual(pj.files.map(f => f.path), ['src/button.vhd', 'src/timer.vhd', 'src/display.vhd', 'src/reaction.vhd', 'sim/tb_reaction.vhd']);
  for (const s of VHDL) assert.doesNotMatch(s.text.replace(/--.*/g, ''), /signal[^;]*:=/, s.path);
  assert.deepEqual(checkPlan(JSON.parse(fs.readFileSync(new URL('../examples/reaction-chip/verification.json', import.meta.url), 'utf8'))), []);
});

for (const [lang, design] of [['VHDL', VHDL], ['the Verilog generated from it', VERILOG]]) {
  test(`#11130 reaction-chip in ${lang}: its test bench passes, no warning; Check for a Chip accepts it, no warning, 3 inputs and 9 outputs`, () => {
    assert.deepEqual(bench(design), ['note: Simulation finished OK']);
    const r = chipCheck(design, 'reaction');
    assert.deepEqual([r.ok, r.diags.map(said), r.notes], [true, [], [HIGH]]);
    const bits = dir => r.ports.filter(p => p.dir === dir).reduce((n, p) => n + p.bits.length, 0);
    assert.deepEqual([bits('in'), bits('out')], [3, 9]);
  });
}

test('#11130 its test bench finds what is wrong: a time that runs too fast, a button that counts its bounces, a press before the lamp taken as good', () => {
  const ends = d => { const l = bench(d); return [l.at(-1).replace(/\d+/, 'N'), l[0]]; };
  const N = 'error: Simulation finished with N error(s)';
  assert.deepEqual(ends(edited('timer', 'u <= u + 1;', 'u <= u + 2;')), [N, 'error: ERROR: a press 23 ticks after the lamp: the units show 14, expected 3']);
  assert.deepEqual(ends(edited('button', "if quiet = 0 then press <= '1'; end if;", "press <= '1';"))[0], N);
  assert.deepEqual(ends(edited('timer', 'state <= EARLY;', 'state <= DONE;')), [N, 'error: ERROR: a press before the lamp: the units show 0, expected 14']);
});

test('#11130 without the state\'s reset, as the guide has the reader try: refused; without that of the digit lit, accepted, the simulation showing it unknown', () => {
  const r = chipCheck(edited('timer', '                state  <= IDLE;\n', ''), 'reaction');
  assert.deepEqual([r.ok, r.diags.map(said), r.notes], [false, ['error src/timer.vhd:23 Register <u_timer.state> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it in 40 clock cycles.'], [HIGH]]);
  const free = edited('display', "                sel   <= '0';\n", '');
  assert.deepEqual([chipCheck(free, 'reaction').ok, bench(free)[0]], [true, 'error: ERROR: after the reset: one of the digits is never lit']);
});

test('#11130 its LibreLane project and its Tiny Tapeout project: made with no warning, every pin its place; the wrapper behaves as the design', () => {
  const ll = chipRun(VHDL, 'reaction', { export: { kind: 'librelane', period: 20 } });
  assert.deepEqual([ll.ok, ll.diags], [true, []]);
  assert.match(ll.files.find(f => f.path === 'README.md').text, /rst/);
  // (the wrapper with the test bench's fast generics as the defaults, under that test bench: its pins joined as the project puts them)
  const fast = VHDL.map(s => (s.path === 'src/reaction.vhd' ? { ...s, text: s.text.replace(/500_000/, '8').replace(/125_000/, '1') } : s));
  const tt = chipRun(fast, 'reaction', { export: { kind: 'tinytapeout', period: 20 } });
  assert.deepEqual([tt.ok, tt.diags], [true, []]);
  const p = projectOf(tt.plan, { title: 'Reaction timer', author: 'A Student', description: 'How fast you press' });
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.files.find(f => f.path === 'info.yaml').text.split('\n').filter(l => /^  u(i|o|io)\[\d\]: "."*[^"]/.test(l)).map(l => l.trim()),
    ['ui[0]: "btn"', ...[0, 1, 2, 3, 4, 5, 6].map(i => `uo[${i}]: "seg(${i})"`), 'uo[7]: "lamp"', 'uio[0]: "digit"']);
  const project = { path: 'src/project.v', lang: 'verilog', text: p.files.find(f => f.path === 'src/project.v').text };
  const shim = { path: 'shim.v', lang: 'verilog', text: `module shim (input clk, input rst, input btn, output [6:0] seg, output lamp, output digit);
  wire [7:0] uio_out, uio_oe;
  ${/module (tt_um_\w+)/.exec(project.text)[1]} u (.ui_in({7'b0, btn}), .uo_out({lamp, seg}), .uio_in(8'b0), .uio_out(uio_out), .uio_oe(uio_oe), .ena(1'b1), .clk(clk), .rst_n(~rst));
  assign digit = uio_out[0] & uio_oe[0];
endmodule
` };
  const tb = { ...TB, text: TB.text.replace(/entity work\.reaction\s+generic map \([^)]*\)/, 'entity work.shim') };
  const r = simulate([project, shim, tb], 'tb_reaction', { until: 1e9 });
  assert.deepEqual([r.errors, r.design.diags.map(said), r.sim.log.map(l => `${l.kind}: ${l.text}`)], [[], [], ['note: Simulation finished OK']]);
});

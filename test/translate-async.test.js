// The asynchronous controls of a flip-flop (a preset, a clear, a load) translated from VHDL to Verilog (#9692): in VHDL they
// act on their level, a load's data followed while it is held, a control still held taking over as another is released;
// a Verilog always block sees their edges only. Every chip of the library is compared with its translation, on the event
// engine, one input changed at a time at random; the synthesis reads what it did before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf, rng } from './compiled-diff.js';
import { PARTS } from '../core/circuit-parts.js';
import { Simulator } from '../core/simulator.js';
import { synthesisText } from '../core/translate-off.js';
import { translateSource } from '../core/translate.js';
import { designChecks } from '../core/lint.js';
import * as V from '../core/values.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const verilogOf = (text, path = 'ff.vhd') => {
  const r = translateSource(text, { path, to: 'verilog' });
  assert.deepEqual(r.errors, [], path);
  return r.text;
};
// a flip-flop's process: its sensitivity list and its body
const ff = (sens, body) => `library ieee;
use ieee.std_logic_1164.all;
entity ff is
  port (${['clk', 'd', 'pre_n', 'clr_n', 'ld'].filter((n) => new RegExp(`\\b${n}\\b`).test(body)).join(', ')} : in std_logic; q : out std_logic);
end entity ff;
architecture rtl of ff is
begin
  process (${sens})
  begin
${body}
  end process;
end architecture rtl;
`;
const PRE_CLR = "    if clr_n = '0' then\n      q <= '0';\n    elsif pre_n = '0' then\n      q <= '1';\n    elsif rising_edge(clk) then\n      q <= d;\n    end if;";
const LOAD = "    if ld = '1' then\n      q <= d;\n    elsif rising_edge(clk) then\n      q <= not d;\n    end if;";
const CLEAR = "    if clr_n = '0' then\n      q <= '0';\n    elsif rising_edge(clk) then\n      q <= d;\n    end if;";
const heldOf = (v) => /\/\/ synthesis translate_off\n([\s\S]*?) *\/\/ synthesis translate_on/.exec(v)?.[1].replace(/\s+/g, ' ').trim() ?? null;

// the outputs of a source and of its translation after each of the inputs' values ([{ name: value }, …]); no warnings
function both(vhdl, top, steps) {
  const verilog = verilogOf(vhdl, `${top}.vhd`);
  return [[`${top}.vhd`, 'vhdl', vhdl], [`${top}.v`, 'verilog', verilog]].map(([path, lang, text]) => {
    const d = designOf([{ path, lang, text }], top);
    assert.deepEqual([...d.lib.errors, ...d.diags, ...designChecks(d.lib, d, { lint: true })].map((m) => m.message), [], `${path}: no warnings`);
    const sim = new Simulator(d, {}), port = new Map(d.top.ports.map((p) => [p.name.toLowerCase(), p]));
    const outs = [...port.values()].filter((p) => p.dir === 'out');
    sim.run(1);   // (the inputs X first: an always block wakes as they get their values, as a VHDL process does at the start)
    return steps.map((row, i) => {
      for (const [n, v] of Object.entries(row)) sim.force(port.get(n).sig, V.fromInt(BigInt(v), port.get(n).sig.val.w, false));
      sim.run((i + 1) * 1e6);
      return outs.map((p) => V.toBin(p.sig.val)).join(' ');
    });
  });
}

test('#9692 a preset and a clear released one after the other, a load\'s data changed while it is held: the VHDL\'s values', () => {
  const steps = [{ clk: 0, d: 0, pre_n: 1, clr_n: 1 }, { pre_n: 0 }, { clr_n: 0 }, { clr_n: 1 }, { pre_n: 1 }, { clk: 1 }];
  for (const got of both(ff('clk, pre_n, clr_n', PRE_CLR), 'ff', steps)) assert.deepEqual(got.slice(1), ['1', '0', '1', '1', '0']);
  const load = [{ clk: 0, d: 0, ld: 0 }, { ld: 1 }, { d: 1 }, { d: 0 }, { d: 1 }, { ld: 0 }, { d: 0 }, { clk: 1 }];
  for (const got of both(ff('clk, ld, d', LOAD), 'ff', load)) assert.deepEqual(got.slice(1), ['0', '1', '0', '1', '1', '1', '1']);
});

test('#9692 the Verilog written: the held controls in an always block the synthesis skips, none for a clear alone', () => {
  assert.equal(heldOf(verilogOf(ff('clk, pre_n, clr_n', PRE_CLR))),
    "always @(pre_n or clr_n) begin if (!clr_n) begin q <= 1'b0; end else if (!pre_n) begin q <= 1'b1; end end");
  assert.equal(heldOf(verilogOf(ff('clk, ld, d', LOAD))), 'always @(ld or d) begin if (ld) begin q <= d; end end');
  // (the data not in the process's list: VHDL does not follow it either)
  assert.equal(heldOf(verilogOf(ff('clk, ld', LOAD))), null);
  assert.equal(heldOf(verilogOf(ff('clk, clr_n', CLEAR))), null);
  // what the synthesis reads: the one always block, on the edges, as before
  const read = synthesisText(verilogOf(ff('clk, pre_n, clr_n', PRE_CLR)));
  assert.deepEqual(read.match(/always @\([^)]*\)/g), ['always @(posedge clk or negedge clr_n or negedge pre_n)']);
});

test('#9692 a load\'s translation synthesized (Yosys, Spartan-3E) as its VHDL is: the same cells and warnings', async () => {
  const cells = [];
  for (const [path, lang, text] of [['ff.vhd', 'vhdl', ff('clk, ld, d', LOAD)], ['ff.v', 'verilog', synthesisText(verilogOf(ff('clk, ld, d', LOAD)))]]) {
    const r = await synthesizeOpen(designOf([{ path, lang, text }], 'ff'), { family: 'spartan3e', run: yosysNode });
    cells.push([r.cells, r.warnings]);
  }
  assert.ok(Object.keys(cells[0][0]).length > 0);
  assert.deepEqual(cells[1], cells[0]);
});

test('#9692 every chip of the library as its translation to Verilog: random inputs, one changed at a time', () => {
  const cores = new Map(Object.values(PARTS).filter((d) => d.core?.vhdl).map((d) => [d.core.entity, d.core.vhdl]));
  assert.ok(cores.size >= 86, `${cores.size} chips`);
  const wrong = [];
  for (const [top, vhdl] of cores) {
    const ins = designOf([{ path: 'c.vhd', lang: 'vhdl', text: vhdl }], top).top.ports.filter((p) => p.dir === 'in').map((p) => [p.name.toLowerCase(), p.sig.val.w]);
    const rnd = rng(9692), cur = Object.fromEntries(ins.map(([n]) => [n, 0])), steps = [{ ...cur }];
    for (let k = 0; k < 140; k++) {
      const [n, w] = ins[k < 2 * ins.length ? k % ins.length : Math.floor(rnd() * ins.length)];
      cur[n] = w === 1 ? 1 - cur[n] : Math.floor(rnd() * 2 ** w);
      steps.push({ [n]: cur[n] });
    }
    const [a, b] = both(vhdl, top, steps), at = a.findIndex((x, i) => !/x/i.test(x) && x !== b[i]);
    if (at >= 0) wrong.push(`${top} step ${at}: ${a[at]}, its Verilog ${b[at]}`);
  }
  assert.deepEqual(wrong, []);
});

test('#9692 the design checks leave a simulation-only process out: its latch, its second driver', () => {
  const text = (off, on) => `module m(input en, d, clk, output reg q);
  always @(posedge clk) q <= d;
  ${off}
  always @(en or d) if (en) q <= d;
  ${on}
endmodule
`;
  const checks = (src) => { const d = designOf([{ path: 'm.v', lang: 'verilog', text: src }], 'm'); return designChecks(d.lib, d, { lint: true }).map((m) => m.check).sort(); };
  assert.deepEqual(checks(text('// synthesis translate_off', '// synthesis translate_on')), []);
  assert.deepEqual(checks(text('// between', '// and after')), ['latch', 'multi-driver', 'nonblocking']);
});

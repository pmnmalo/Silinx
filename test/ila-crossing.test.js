// The capture core's crossing to the JTAG clock (#9936): armed again, it is never read complete by the capture before it,
// whatever the phase between the two clocks and whichever of the routes of its flags is the slower. The generated core
// simulated (VHDL and Verilog) with a delay on the acknowledge's route or on the done flag's. Simulation only: no board.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { captureModule, planCapture } from '../core/ila.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { CAPTURE_CMD, readStatus } from '../core/ila-capture.js';
import { capSpec, cond } from './ila-lib.mjs';

// the statuses read after an arm: 4.6 us of them, the arm across and acknowledged (3 clk) before the last ones
const READS = 8;
const { arm: ARM, status: STATUS } = CAPTURE_CMD;
const word = (spec, c) => c.toString(2).padStart(planCapture(spec).regBits, '0');

/** The core, the route of `flag` to the JTAG clock's first flip-flop `ps` late. */
function lateCore(spec, flag, ps) {
  const sync = flag === 'triggered' ? 'trig' : flag, { code } = captureModule(spec), v = spec.lang === 'verilog';
  const parts = v ? [new RegExp(`(    ${sync}_s <= \\{.*, )${flag}\\};`), `$1${flag}_late};`] : [new RegExp(`(      ${sync}_s <= .* & )${flag};`), `$1${flag}_late;`];
  assert.match(code, parts[0]);
  const late = code.replace(...parts);
  return v ? late.replace("  reg arm_t = 1'b0;", `  reg arm_t = 1'b0, ${flag}_late = 1'b0;\n  always @(${flag}) ${flag}_late <= #${ps / 1000} ${flag};`)
    : late.replace('  signal arm_t', `  signal ${flag}_late : std_logic := '0';\n  signal arm_t`).replace('\nbegin\n', `\nbegin\n  ${flag}_late <= transport ${flag} after ${ps} ps;\n`);
}

// clk 1 us, tck 30 ns running only in a scan (a BSCAN's DRCK). One capture completes; then, `phases` times, `step` ns later in clk's
// period each, the core is armed again (`arms` times in a row, less than a clk apart) with no trigger to come and its status read READS times; then the trigger, for the next one.
// Reported: "S <bits>", each status after an arm (its bit 0 first), "T <bits>", the status once triggered.
function bench(spec, phases, step, arms) {
  const R = planCapture(spec).regBits, v = spec.lang === 'verilog', scan = c => (v ? `scan(${R}'b${word(spec, c)});` : `scan("${word(spec, c)}");`);
  if (v) {
    return `\`timescale 1ns/1ps
module tb;
  reg clk = 0, tck = 0, capture = 0, shift = 0, tdi = 0; reg [7:0] p = 0; wire tdo; integer k, i; reg [0:${R - 1}] r;
  ila dut (.clk(clk), .probe(p), .tck(tck), .sel(1'b1), .capture(capture), .shift(shift), .tdi(tdi), .tdo(tdo));
  always #500 clk = ~clk;
  task tick; begin #15 tck = 1; #15 tck = 0; end endtask
  task scan(input [${R - 1}:0] x); begin
    capture = 1; tick; capture = 0; shift = 1;
    for (i = 0; i < ${R}; i = i + 1) begin r[i] = tdo; tdi = x[i]; tick; end
    shift = 0;
  end endtask
  initial begin
    ${scan(ARM)} ${scan(STATUS)}
    for (k = 0; k < ${phases}; k = k + 1) begin
      p = 255; #20000; ${scan(STATUS)} ${scan(STATUS)} $display("T %b", r); p = 0;
      @(posedge clk); #(1 + k * ${step});
      ${Array(arms).fill(scan(ARM)).join(' ')} ${scan(STATUS)}
      ${`${scan(STATUS)} $display("S %b", r); `.repeat(READS)}
    end
    $display("done"); $finish;
  end
endmodule
`;
  }
  return `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity tb is end tb;
architecture sim of tb is
  signal clk, tck, sel, capture, shift, tdi, tdo : std_logic := '0';
  signal p : std_logic_vector(7 downto 0) := (others => '0');
begin
  sel <= '1';
  clk <= not clk after 500 ns;
  dut : entity work.ila port map (clk => clk, probe => p, tck => tck, sel => sel, capture => capture, shift => shift, tdi => tdi, tdo => tdo);
  process
    variable r : string(1 to ${R});
    procedure tick is begin wait for 15 ns; tck <= '1'; wait for 15 ns; tck <= '0'; end procedure;
    procedure scan(x : std_logic_vector(${R - 1} downto 0)) is begin
      capture <= '1'; tick; capture <= '0'; shift <= '1';
      for i in 0 to ${R - 1} loop
        if tdo = '1' then r(i + 1) := '1'; else r(i + 1) := '0'; end if;
        tdi <= x(i); tick;
      end loop;
      shift <= '0';
    end procedure;
  begin
    ${scan(ARM)} ${scan(STATUS)}
    for k in 0 to ${phases - 1} loop
      p <= (others => '1'); wait for 20 us; ${scan(STATUS)} ${scan(STATUS)} report "T " & r; p <= (others => '0');
      wait until rising_edge(clk); wait for (1 + k * ${step}) * 1 ns;
      ${Array(arms).fill(scan(ARM)).join(' ')} ${scan(STATUS)}
      ${`${scan(STATUS)} report "S " & r; `.repeat(READS)}
    end loop;
    report "done"; wait;
  end process;
end sim;
`;
}

const TRIGGER = { depth: 16, pre: 4, probes: [{ name: 'p', width: 8 }], trigger: { combine: 'and', conditions: [cond('p', '=', 255)] } };

/** The statuses the bench read with the route of `flag` `ps` late: { again: READS after each arm (no trigger yet), done: once triggered }. */
function statuses(lang, flag, ps, { phases = 50, step = 20, arms = 1 } = {}) {
  const spec = capSpec({ lang, ...TRIGGER }), v = lang === 'verilog', ext = v ? 'v' : 'vhd';
  const r = simulate([{ path: `src/ila.${ext}`, text: lateCore(spec, flag, ps) }, { path: `sim/tb.${ext}`, text: bench(spec, phases, step, arms) }], 'tb', { until: 60e6 * phases + 60e6 });
  assert.deepEqual(r.errors.map(e => `${e.file}:${e.line}: ${e.message}`), []);
  assert.deepEqual([...(r.lib?.errors || []), ...(r.design?.diags || [])].map(d => d.message), [], 'no warnings');
  const text = r.sim.log.map(l => (typeof l === 'string' ? l : l.text ?? l.message));
  assert.ok(text.some(l => /done/.test(l)), 'the bench ran to its end');
  const read = k => text.map(l => new RegExp(`\\b${k} ([01]+)`).exec(l)?.[1]).filter(Boolean).map(b => readStatus(spec, BigInt(`0b${[...b].reverse().join('')}`)));
  return { again: read('S'), done: read('T') };
}

for (const lang of ['verilog', 'vhdl']) {
  for (const flag of ['done', 'ack', 'triggered']) {
    test(`#9936 the capture armed again (${lang}), ${flag}'s route 40 ns the slower (tck 30 ns): never complete before its trigger, at 50 phases of the clocks; complete after it`, () => {
      const r = statuses(lang, flag, 40000);
      assert.deepEqual([r.again.length, r.done.length], [50 * READS, 50]);
      assert.deepEqual(r.again.filter(s => s.complete), []);
      // (nor said triggered once acknowledged: the capture before it was)
      assert.deepEqual(r.again.filter(s => s.arm === s.ack && s.triggered), []);
      assert.ok(r.again.every(s => s.matches));
      assert.ok(r.again.filter(s => s.arm === s.ack).length >= 100, 'read acknowledged too');
      assert.deepEqual(r.done.filter(s => !(s.complete && s.triggered && !s.armed)), []);
    });
  }
}

for (const lang of ['verilog', 'vhdl']) {
  test(`#9936 armed twice within a clock of the capture (${lang}): the second changes nothing, the capture still to come, never the one before`, () => {
    const r = statuses(lang, 'done', 0, { arms: 2 });
    assert.deepEqual(r.again.filter(s => s.complete), []);
    assert.deepEqual(r.done.filter(s => !(s.complete && s.triggered && !s.armed)), []);
  });
}

// (four stages in a row were made an SRL16E, whose bits do not settle as flip-flops do: no synchronizer)
const DESIGN = {
  verilog: [{ path: 'src/top.v', lang: 'verilog', text: 'module top(input clk, input d, output reg q);\n  always @(posedge clk) q <= d;\nendmodule\n' }],
  vhdl: [{ path: 'src/top.vhd', lang: 'vhdl', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is\n  port (clk, d : in std_logic; q : out std_logic);\nend top;\narchitecture rtl of top is\nbegin\n  process (clk)\n  begin\n    if rising_edge(clk) then\n      q <= d;\n    end if;\n  end process;\nend rtl;\n' }],
};
for (const [family, device, lang] of [['artix7', 'xc7a35t', 'verilog'], ['artix7', 'xc7a35t', 'vhdl'], ['spartan3e', 'xc3s250e', 'verilog'], ['spartan6', 'xc6slx16', 'verilog']]) {
  test(`#9936 the core's synchronizers on the ${family} (${lang}): flip-flops, none a shift register of a LUT`, { timeout: 120000 }, async () => {
    const files = {}, log = [], capture = { clock: 'clk', probes: ['q'], depth: 16, pre: 4, trigger: null };
    const r = await runOpenFlow({ top: 'top', steps: ['synth'], family, device, part: device, capture }, { log: l => log.push(l), sources: () => DESIGN[lang], ucf: '', yosys: yosysNode, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save() {} });
    assert.ok(r.ok, r.error);
    const modules = Object.entries(files).filter(([n]) => n.endsWith('.json')).map(([, t]) => JSON.parse(t).modules?.silinx_capture_top).filter(Boolean);
    assert.equal(modules.length, 1);
    const { cells, netnames } = modules[0], driver = bit => Object.values(cells).find(c => c.port_directions?.Q === 'output' && c.connections.Q[0] === bit)?.type;
    assert.deepEqual(Object.values(cells).filter(c => /^SRL/.test(c.type)).map(c => c.type), []);
    for (const s of ['ack_s', 'armed_s', 'trig_s', 'done_s', 'arm_s']) assert.ok(netnames[`silinx_ila.${s}`].bits.every(b => /^FD/.test(driver(b))), s);
  });
}

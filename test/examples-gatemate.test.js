// The examples on the GateMate's board (#2431): each example's CCF made from the pins of Cologne Chip's evaluation board (its
// LEDs, switches and buttons on its headers, its display on its Pmods; vga on the gatemate-evb-vga), built by the Silinx
// toolchain to its .bit through nextpnr-himbaechel-gatemate and gmpack, the board's 10 MHz met. The bitstream read
// back by gmunpack: nextpnr's configuration, setting by setting (scripts/gatemate-measure.mjs compareConfigs), but a flip-flop's
// initial value (FF_INIT), which gmunpack may not read back (the measurement's). Their warnings: those of WARNINGS, nothing else.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, GATEMATE_TARGETS, exampleBoard, targetName, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';
import { designOf } from './compiled-diff.js';
import { toVerilog } from '../core/synth-verilog.js';
import { runGmunpack } from '@yowasp/nextpnr-himbaechel-gatemate';
import { compareConfigs, gmunpackRead, GMUNPACK_SHIFTS } from '../scripts/gatemate-measure.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-gatemate-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// the warnings of each example (seed 1): micro80's Yosys's of its RAM's port, widened to the block RAM's (Yosys 0.71's netlists:
// nextpnr places and routes every example with seed 1, uart's two crashes of Yosys 0.70's netlist gone, #5634)
const WARNINGS = {
  'micro80-fpga': ['WARNING:Yosys - Resizing cell port micro80_top.memory.0.0.B_DO from 10 bits to 20 bits.'],
};

test('the examples\' ports on the GateMate evaluation board: every one with a pin', () => {
  for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, exampleBoard(name, GATEMATE_TARGETS[0])).unmatched, [], name);
  assert.deepEqual(exampleBoard('vga-fpga', GATEMATE_TARGETS[0]), { board: 'gatemate-evb-vga' });
});

describe('the examples on the GateMate\'s board', { concurrency: 2 }, () => {
  for (const name of EXAMPLES) {
    for (const t of GATEMATE_TARGETS.map(x => exampleBoard(name, x))) {
      test(`example ${name} on the ${targetName(t)}: a CCF from the board, the Silinx toolchain builds the .bit, its warnings`, { timeout: 600000 }, async () => {
        const { dir, project } = exampleProject(name, t, tmp);
        assert.match(project.constraints, /\.ccf$/);
        const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'trce', 'bitgen']);
        const log = job.lines.join('\n');
        assert.equal(job.status, 'ok', log.slice(-3000));
        assert.match(log, /Device: ccgm1a1-fbga324: nextpnr-himbaechel-gatemate and gmpack\./);
        assert.match(log, /Placed and routed by nextpnr-himbaechel-gatemate in /);
        const m = new RegExp(`Bitstream: build/${project.top}\\.bit \\((\\d+) bytes, gmpack in `).exec(log);
        assert.ok(m, log.slice(-2000));
        const bit = fs.readFileSync(path.join(dir, 'build', `${project.top}.bit`));
        assert.equal(bit.length, +m[1]);
        // a clocked example: the board's 10 MHz met
        const clocked = /^# create_clock -period 100\.000 \[get_ports \{clk\}\]$/m.test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
        assert.equal(clocked, name !== 'gates-fpga');
        // (vga's pixels' clock, made by the PLL, by its name in vga_clock: judged against its own 25.2 MHz, #10609)
        if (clocked) assert.match(log, name === 'vga-fpga' ? /^Clock made\.clock\.fast: [\d.]+ MHz \(met, 25\.2 MHz asked\)$/m : /Clock clk: [\d.]+ MHz \(met, 10 MHz asked\)/);
        assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), WARNINGS[name] || []);
        // the bitstream read back: nextpnr's configuration
        // (read where gmunpack does not trap, #8582)
        const back = compareConfigs(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.cfg'), 'utf8'), (await gmunpackRead(bit)).text);
        assert.ok(back.settings > 0);
        assert.deepEqual([back.lost.filter(s => !/FF_INIT/.test(s)), back.added], [[], []], name);
      });
    }
  }
});

// (#10692) one of the family's primitives in a design, in VHDL and in Verilog: it stays an instance for Yosys, as the other families'
test('#10692 a CC_PLL and a CC_BUFG instantiated in a design are synthesized, in VHDL and in Verilog', async () => {
  const vhdl = `library IEEE; use IEEE.STD_LOGIC_1164.ALL; library cc_lib; use cc_lib.components.all;
entity t is port (clk : in std_logic; q : out std_logic); end t;
architecture a of t is signal c, g : std_logic; signal r : std_logic := '0'; begin
  p: CC_PLL generic map (REF_CLK => "10.0", OUT_CLK => "25.2") port map (CLK_REF => clk, CLK_FEEDBACK => '0', USR_CLK_REF => '0', USR_LOCKED_STDY_RST => '0', CLK0 => c);
  b: CC_BUFG port map (I => c, O => g);
  process (g) begin if rising_edge(g) then r <= not r; end if; end process; q <= r; end a;`;
  const verilog = `module t(input clk, output q); wire c, g; reg r = 0;
  CC_PLL #(.REF_CLK("10.0"), .OUT_CLK("25.2")) p(.CLK_REF(clk), .CLK_FEEDBACK(1'b0), .USR_CLK_REF(1'b0), .USR_LOCKED_STDY_RST(1'b0), .CLK0(c));
  CC_BUFG b(.I(c), .O(g)); always @(posedge g) r <= ~r; assign q = r; endmodule`;
  for (const [lang, text] of [['vhdl', vhdl], ['verilog', verilog]]) {
    const { text: v, warnings } = toVerilog(designOf([{ path: `t.${lang}`, lang, text }], 't'));
    assert.deepEqual([warnings, /\bCC_PLL\b/.test(v), /\bCC_BUFG\b/.test(v)], [[], true, true], lang);
  }
});

// (#8582) pong at LED_LOW true with its LEDs in one always block, inverted at its end (as it was before its two generate
// blocks, #8481): the same design but its bitstream, on which gmunpack traps (it reads 7 KB past each tile's block, and one lies
// at the end of WebAssembly's memory); read back at a shift of the heap, every setting of nextpnr's configuration read
test('#8582 pong at LED_LOW true, its LEDs in one always block: through the GateMate\'s flow, its bitstream read back where gmunpack traps', { timeout: 600000 }, async () => {
  const { dir, project } = exampleProject('pong-fpga', { board: 'gatemate-evb' }, path.join(tmp, '8582'));
  const file = path.join(dir, 'src', 'pong.v');
  const v = fs.readFileSync(file, 'utf8');
  assert.match(v, /parameter LED_LOW {2}= 1,/);
  const m = /    \/\/ the LEDs at the board's level[^\n]*\n    generate if \(LED_LOW\) begin : ledLow\n[\s\S]*?end else begin : ledHigh\n        always @\(\*\) begin\n([\s\S]*?)        end\n    end endgenerate\n/.exec(v);
  assert.ok(m, 'pong\'s LEDs in two generate blocks');
  fs.writeFileSync(file, v.replace(m[0], `    always @(*) begin\n${m[1].replace(/^    /gm, '')}        if (LED_LOW) led = ~led;\n    end\n`));
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'trce', 'bitgen']);
  assert.equal(job.status, 'ok', job.lines.slice(-20).join('\n'));
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
  const bit = fs.readFileSync(path.join(dir, 'build', `${project.top}.bit`));
  // gmunpack as it is: its trap (when a version of Peppercorn's no longer traps, the read back's shifts can go)
  await assert.rejects(runGmunpack(['design.bit', 'design.cfg'], { 'design.bit': bit }, { stdout: () => {}, stderr: () => {}, fetchProgress: () => {} }),
    e => e instanceof WebAssembly.RuntimeError && /memory access out of bounds/.test(e.message));
  await assert.rejects(gmunpackRead(bit, { shifts: [0] }), /^Error: gmunpack: memory access out of bounds at every shift of the heap \(0 bytes\)$/);
  const read = await gmunpackRead(bit);
  assert.ok(read.shift > 0 && GMUNPACK_SHIFTS.includes(read.shift));
  const back = compareConfigs(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.cfg'), 'utf8'), read.text);
  assert.ok(back.settings > 10000);
  assert.deepEqual([back.lost.filter(s => !/FF_INIT/.test(s)), back.added], [[], []]);
});

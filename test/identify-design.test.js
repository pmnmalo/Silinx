// Identify's design (#8232, core/identify-design.js): made for every board of the Silinx toolchain from its description,
// in Verilog and in VHDL, compiled and elaborated with no error or warning; the boards that cannot signal refused (the
// iCE40's, programmed into their flash; one with neither LEDs nor a display); its sign's words; simulated, in both
// languages, at a slow clock: the LEDs blink the candidate's number in binary twice a second, the display shows "b 2"
// (its digits scanned, each enable at its level), the EDGE Spartan 6's enables active high.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identifyDesign, identifyRefusal, identifySign, IDENTIFY_MAX } from '../core/identify-design.js';
import { resolveBoard } from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';

const REFUSED = {
  'papilio-one': 'the Gadget Factory Papilio One has neither LEDs nor a seven-segment display to signal with',
  'papilio-one-vga': 'the Gadget Factory Papilio One + VGA has neither LEDs nor a seven-segment display to signal with',
  icebreaker: 'the 1BitSquared iCEBreaker is programmed into its flash, not its FPGA alone: Identify would overwrite its design',
  'icebreaker-vga': 'the 1BitSquared iCEBreaker + PmodVGA is programmed into its flash, not its FPGA alone: Identify would overwrite its design',
  icestick: 'the Lattice iCEstick is programmed into its flash, not its FPGA alone: Identify would overwrite its design',
  'icestick-vga': 'the Lattice iCEstick + VGA is programmed into its flash, not its FPGA alone: Identify would overwrite its design',
  upduino: 'the tinyVision.ai UPduino v3 is programmed into its flash, not its FPGA alone: Identify would overwrite its design',
  'upduino-vga': 'the tinyVision.ai UPduino v3 + VGA is programmed into its flash, not its FPGA alone: Identify would overwrite its design',
};

test('#8232 every board: its design in Verilog and VHDL elaborated with no error or warning, its ports on its pins; the others refused', () => {
  for (const b of BOARDS) {
    const r = resolveBoard(b.id);
    assert.equal(identifyRefusal(r), REFUSED[b.id] ?? null, b.id);
    for (const lang of ['verilog', 'vhdl']) {
      const d = identifyDesign(r, 7, { lang });
      if (REFUSED[b.id]) { assert.deepEqual(d, { error: REFUSED[b.id] }, b.id); continue; }
      const lib = compile([{ path: d.path, lang, text: d.text }]);
      const des = elaborate(lib, d.top);
      assert.deepEqual([...lib.errors, ...des.diags].map(x => `${x.severity}: ${x.message}`), [], `${b.id} ${lang}`);
      assert.deepEqual(des.top.ports.map(p => p.name), d.ports.map(p => p.name), `${b.id} ${lang}`);
      // (every port on a pin of the board's)
      const a = boardAutoAssign(d.ports, { ...r.board, device: r.device, resources: r.resources });
      assert.deepEqual(a.unmatched, [], `${b.id}: its ports' pins`);
    }
  }
});

test('#8232 its number checked; its sign\'s words', () => {
  const r = resolveBoard('basys2');
  assert.deepEqual(identifyDesign(r, 0), { error: `a candidate's number is 1 to ${IDENTIFY_MAX}, not 0` });
  assert.deepEqual(identifyDesign(r, 100), { error: 'a candidate\'s number is 1 to 99, not 100' });
  assert.equal(identifySign(r, 2), 'LEDs blinking 10 (2 in binary), display "b 2"');
  assert.equal(identifySign(r, 12), 'LEDs blinking 1100 (12 in binary), display "b 12"');
  // (no display: the LEDs alone; the Mimas V2's three digits)
  assert.equal(identifySign(resolveBoard('arty-a7'), 3), 'LEDs blinking 11 (3 in binary)');
  assert.equal(identifySign(resolveBoard('mimas-v2'), 3), 'LEDs blinking 11 (3 in binary), display "b 3"');
  assert.equal(identifyRefusal(null), 'no board');
});

// a design run at 4 kHz (its blink every 1000 cycles, a digit every 4) from a Verilog test bench: the LEDs and the
// segments each digit enable shows, sampled
function run(board, lang, n) {
  const d = identifyDesign(resolveBoard(board), n, { lang, clkHz: 4000 });
  const w = d.ports.find(p => p.name === 'led').width, digits = d.ports.find(p => p.name === 'an').width;
  const tb = `module tb;
    reg clk = 0;
    wire [${w - 1}:0] led; wire [6:0] seg; wire [${digits - 1}:0] an; wire dp;
    identify uut (.clk(clk), .led(led), .seg(seg), .an(an), .dp(dp));
    always #5 clk = ~clk;
    integer i;
    initial begin
        #20;
        $display("led %b", led);
        #10000;
        $display("led %b dp %b", led, dp);
        for (i = 0; i < ${digits}; i = i + 1) begin #40; $display("an %b seg %b", an, seg); end
        $finish;
    end
endmodule
`;
  const all = [{ path: d.path, lang, text: d.text }, { path: 'tb.v', lang: 'verilog', role: 'sim', text: tb }];
  const lib = compile(all);
  const des = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...des.diags].map(x => x.message), [], `${board} ${lang}`);
  const sim = new Simulator(des, { files: new Map(all.map(s => [s.path, s.text])) });
  for (const s of des.signals) s.wave = null;
  sim.run(1e9);
  return sim.log.map(e => e.text).filter(l => /^(led|an) /.test(l));
}

test('#8232 simulated: the LEDs blink the number, the display shows "b 2", its digits scanned at their enables\' level', () => {
  for (const lang of ['verilog', 'vhdl']) {
    const log = run('basys2', lang, 2);
    assert.equal(log[0], 'led 00000000', lang);
    assert.equal(log[1], 'led 00000010 dp 1', lang);
    // (b leftmost, 2 rightmost, the others blank; a digit on at 0)
    assert.deepEqual(log.slice(2).sort(), ['an 0111 seg 0000011', 'an 1011 seg 1111111', 'an 1101 seg 1111111', 'an 1110 seg 0100100'], lang);
    // (the EDGE Spartan 6's enables active high)
    const edge = run('edge-spartan6', lang, 2);
    assert.deepEqual(edge.slice(2).sort(), ['an 0001 seg 0100100', 'an 0010 seg 1111111', 'an 0100 seg 1111111', 'an 1000 seg 0000011'], `edge ${lang}`);
  }
});

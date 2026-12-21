// The compiled simulator's model of the 7-series XADC (#9252, part of #5385: core/compiled-prims-xadc.js) against the
// event-driven engine's (packages/silinx-hdl/src/unisim-xc7.js), cycle by cycle, every output and every internal net of the
// same name: the sequencer's modes (the default one, a single channel, one pass, continuous), its DRP driven from the ports
// (reads of the status and configuration registers, writes of 40h-42h and 48h-49h, a write of 41h restarting it), RESET,
// CLKDIV; its analog values set while it runs (CompiledSim.poke, forced on the event-driven side); the design reading VAUX6
// (test/xadc-design.mjs) and the XADC Wizard's module in VHDL and in Verilog. The registers a run sets: kept through a
// reset, refused when the design has no such register; xadcNets (core/emulate-xadc.js) finds each XADC's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffCycles, compiledOf } from './compiled-diff.js';
import { XADC_TOP } from './xadc-design.mjs';
import { xadcModule } from '../core/xadc-wizard.js';
import { xadcNets } from '../core/emulate-xadc.js';

const hex = (n) => n.toString(16).toUpperCase().padStart(4, '0');
// an XADC with its DRP, RESET and outputs on the ports, its INIT_40, 41, 42, 48, 49 given
const XSEQ = ({ i40 = 0, i41 = 0, i42 = 0, i48 = 0, i49 = 0 }) => [{ path: 'xseq.vhd', lang: 'vhdl', role: 'design', text: `library ieee; use ieee.std_logic_1164.all;
library unisim; use unisim.vcomponents.all;
entity xseq is
  port (clk, rst, den, dwe : in std_logic; daddr : in std_logic_vector(6 downto 0); di : in std_logic_vector(15 downto 0);
        do : out std_logic_vector(15 downto 0); drdy, eoc, eos, busy : out std_logic; channel : out std_logic_vector(4 downto 0));
end xseq;
architecture rtl of xseq is
begin
  adc : XADC
    generic map (INIT_40 => X"${hex(i40)}", INIT_41 => X"${hex(i41)}", INIT_42 => X"${hex(i42)}", INIT_48 => X"${hex(i48)}", INIT_49 => X"${hex(i49)}")
    port map (DCLK => clk, RESET => rst, DEN => den, DWE => dwe, DADDR => daddr, DI => di, DO => do, DRDY => drdy,
              CHANNEL => channel, EOC => eoc, EOS => eos, BUSY => busy, VP => '0', VN => '0', VAUXP => (others => '0'), VAUXN => (others => '0'),
              CONVST => '0', CONVSTCLK => '0', ALM => open, OT => open, MUXADDR => open, JTAGBUSY => open, JTAGLOCKED => open, JTAGMODIFIED => open);
end rtl;
` }];
const QUIET = { rst: 0, den: 0, dwe: 0, daddr: 0, di: 0 };
// the analog values moved at a few cycles: each register a run sets
const moves = (at) => (k) => at[k] ?? {};
const ANALOG = moves({
  30: { 'adc.temp_mc': 85000, 'adc.vaux6_mv': 600, 'adc.vp_mv': 250, 'adc.vccint_mv': 950 },
  300: { 'adc.vaux6_mv': 1000, 'adc.vaux0_mv': 333, 'adc.vccaux_mv': 1890, 'adc.vccbram_mv': 1100 },
  700: { 'adc.temp_mc': -40000, 'adc.vaux15_mv': 777, 'adc.vp_mv': 1200 },
});

const same = async (src, top, opts) => {
  const r = await diffCycles(src, top, { nets: true, ...opts });
  assert.deepEqual(r.mismatches, []);
  assert.ok(r.bits > opts.cycles * 20, `compared: ${r.bits} bits`);
  return r;
};

test('#9252: the sequencer\'s modes, its outputs and every net the same as the event-driven model\'s, its analog values moved', async () => {
  // the default mode (the temperature, VCCINT, VCCAUX); a single channel (VAUX6), ADCCLK DCLK / 2; continuous over the
  // temperature, VP/VN, VCCBRAM, VAUX0, VAUX15; one pass (VCCINT, VAUX6), then stopped
  for (const init of [{}, { i40: 0x16, i41: 0x3000, i42: 0x0200 }, { i41: 0x2000, i42: 0x0300, i48: 0x4901, i49: 0x8001 }, { i41: 0x1000, i48: 0x0200, i49: 0x0040 }]) {
    await same(XSEQ(init), 'xseq', { cycles: 1000, inputs: () => QUIET, pokes: ANALOG });
  }
});

test('#9252: its DRP: the status and configuration registers read, 40h-42h and 48h-49h written (41h restarting it), RESET', async () => {
  // (a script of DRP accesses: a write of 49h (VAUX6) and 41h (continuous) restarting it, CLKDIV 3, reads of every register
  // as it runs, RESET held a while, then single channel on VAUX0)
  const drp = { 5: { den: 1, dwe: 1, daddr: 0x49, di: 0x0040 }, 6: { den: 1, dwe: 1, daddr: 0x48, di: 0x0100 }, 7: { den: 1, dwe: 1, daddr: 0x42, di: 0x0300 },
    8: { den: 1, dwe: 1, daddr: 0x41, di: 0x2000 }, 400: { rst: 1 }, 401: { rst: 1 }, 402: { rst: 1 }, 600: { den: 1, dwe: 1, daddr: 0x40, di: 0x0010 },
    601: { den: 1, dwe: 1, daddr: 0x41, di: 0x3000 } };
  const reads = [0x00, 0x01, 0x02, 0x03, 0x06, 0x10, 0x16, 0x1f, 0x40, 0x41, 0x42, 0x48, 0x49, 0x04, 0x7f];
  const inputs = (k) => ({ ...QUIET, ...(drp[k] ?? (k % 23 === 0 ? { den: 1, daddr: reads[(k / 23) % reads.length] } : {})) });
  await same(XSEQ({}), 'xseq', { cycles: 900, inputs, pokes: ANALOG });
});

test('#9252: the design reading VAUX6 (its code\'s top bits on the LEDs) the same on both engines, its input moved', async () => {
  const src = [{ path: 'adcled.vhd', lang: 'vhdl', role: 'design', text: XADC_TOP }];
  const at = { 50: { 'adc.vaux6_mv': 500 }, 400: { 'adc.vaux6_mv': 1000 }, 700: { 'adc.temp_mc': -12000 }, 900: { 'adc.vaux6_mv': 123 } };
  const r = await same(src, 'adcled', { cycles: 1300, pokes: moves(at) });
  // (0.123 V: code 503, its top 8 bits 31)
  assert.equal(r.sim.get('led'), BigInt(Math.floor(0.123 * 4096) >> 4));
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9252: the XADC Wizard's module in ${lang} the same on both engines: its channels' codes, EOS, its reset`, async () => {
    const { code } = xadcModule({ wizard: 'xadc', version: 1, name: 'adc', lang, family: 'artix7', dclkMHz: 100, dclk: 'clk', reset: 'rst', eos: 'eos',
      channels: [{ id: 'temp', port: 'temp' }, { id: 'vccint', port: 'vint' }, { id: 'vaux6', port: 'pot' }] });
    const src = [{ path: lang === 'vhdl' ? 'adc.vhd' : 'adc.v', lang, role: 'design', text: code }];
    const inputs = (k) => ({ rst: k >= 500 && k < 505 ? 1 : 0, pot_p: 0, pot_n: 0 });
    const r = await same(src, 'adc', { cycles: 1200, inputs, pokes: moves({ 20: { 'adc.vaux6_mv': 750 }, 600: { 'adc.vaux6_mv': 200, 'adc.vccint_mv': 1030 } }) });
    assert.deepEqual(['temp', 'vint', 'pot'].map((n) => Number(r.sim.get(n))), [Math.floor(298.15 * 4096 / 503.975), Math.floor(1.03 * 4096 / 3), Math.floor(0.2 * 4096)]);
  });
}

test('#9252: the registers a run sets: each XADC\'s found (xadcNets), kept through a reset, refused when there is none', async () => {
  const sim = await compiledOf([{ path: 'adcled.vhd', lang: 'vhdl', role: 'design', text: XADC_TOP }], 'adcled');
  const [x, ...more] = xadcNets(sim.model);
  assert.deepEqual([more, x.path, x.temp, x.vp, x.vaux.length, x.vaux[6]], [[], 'adc', 'adc.temp_mc', 'adc.vp_mv', 16, 'adc.vaux6_mv']);
  const leds = () => { sim.cycle(400); return Number(sim.get('led')); };
  sim.reset();
  leds();
  assert.equal(leds(), 0, '0 V at first');
  sim.poke('adc.vaux6_mv', 1000);
  leds();
  assert.equal(leds(), 0xff, 'full scale');
  sim.reset();
  leds();
  assert.equal(leds(), 0xff, 'still 1 V after a reset (a power cycle)');
  assert.throws(() => sim.poke('adc.code', 1), { message: "'adc.code' is not a register a run sets" });
  assert.throws(() => sim.poke('led', 1), { message: "'led' is not a register a run sets" });
  const plain = await compiledOf([{ path: 'c.v', lang: 'verilog', role: 'design', text: 'module c(input clk, output reg [3:0] q = 0); always @(posedge clk) q <= q + 1; endmodule' }], 'c');
  assert.deepEqual([[...plain.model.pokes.keys()], xadcNets(plain.model)], [[], []]);
});

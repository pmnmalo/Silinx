// The Lattice Nexus primitives' simulation models (#9212: packages/silinx-hdl/src/nexus-prims.js, nexus-bram.js, nexus-dsp.js,
// the native evaluation of its netlist cells in native-nexus.js): the logic, the flip-flops, the distributed RAM and the clocks against
// values computed here, instantiated from Verilog and from VHDL (test/lattice-prims-lib.mjs); when a design gets the Nexus
// library (primitiveSources); every model elaborated alone with no message; what is not modelled an error that names it. Against
// Yosys's own simulation library: test/nexus-prims-yosys.test.js; the block RAMs: test/nexus-bram.test.js, and as its synthesis
// maps them test/nexus-ram-yosys.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { NEXUS_SOURCE, NEXUS_CELLS, NEXUS_VHDL } from '../packages/silinx-hdl/src/nexus-prims.js';
import { rng, bit } from './lattice-prims-lib.mjs';
import { pins, ck, hex } from './nexus-prims-lib.mjs';

const N = ['<silinx>/nexus.vhd'];

test('the Nexus library: its cells, each elaborated alone with no message', () => {
  assert.deepEqual([...NEXUS_CELLS].sort(), ['BB', 'CCU2', 'DCC', 'DP16K', 'DPR16X4', 'DPSC512K', 'FD1P3BX', 'FD1P3DX', 'FD1P3IX', 'FD1P3JX', 'IB', 'INV',
    'LUT4', 'MULT18X18', 'MULT18X36', 'MULT36X36', 'MULT9X9', 'MULTADDSUB18X18', 'MULTADDSUB36X36', 'MULTADDSUB9X9WIDE', 'MULTPREADD18X18', 'MULTPREADD9X9',
    'OB', 'OBZ', 'OSCA', 'PDP16K', 'PDPSC16K', 'VHI', 'VLO', 'WIDEFN9']);
  const lib = compile([NEXUS_SOURCE]);
  assert.deepEqual(lib.errors, []);
  for (const n of NEXUS_CELLS) assert.deepEqual(elaborate(lib, n).diags.map((d) => d.message), [], n);
  assert.match(NEXUS_VHDL, /^package COMPONENTS is$/m);
});

test('primitiveSources: the Nexus library for a design that instantiates its cells (Verilog, VHDL libraries lifcl and lfd2nx), the shared names by their pins', () => {
  const v = (text) => primitiveSources([{ path: 'a.v', text }]).map((s) => s.path);
  assert.deepEqual(v('module a; CCU2 #(.INIT0("0x96AA")) c (.A0(a), .S0(s)); endmodule'), N);
  assert.deepEqual(v('module a; WIDEFN9 w (.A0(a), .Z(z)); endmodule'), N);
  // a LUT4 by its INIT, a "0x…" string: the ECP5's is a number, Gowin's and UNISIM's have other pins
  assert.deepEqual(v('module a; LUT4 #(\n    .INIT("0x8000")\n  ) \\u.l  (.A(a), .B(b), .C(c), .D(d), .Z(y)); endmodule'), N);
  assert.deepEqual(v("module a; LUT4 #(.INIT(16'h8000)) l (.A(a), .B(b), .C(c), .D(d), .Z(y)); endmodule"), ['<silinx>/ecp5.vhd']);
  assert.deepEqual(v("module a; LUT4 #(.INIT(16'h8000)) l (.F(y), .I0(a), .I1(b), .I2(c), .I3(d)); endmodule"), ['<silinx>/gowin.vhd']);
  // the ECP5's library not beside it, for the names both have
  assert.deepEqual(v('module a; LUT4 #(.INIT("0x8000")) l (.A(a), .Z(y)); FD1P3IX r (.D(d), .Q(q)); INV i (.A(a), .Z(n)); IB b (.I(p), .O(a)); endmodule'), N);
  // a multiplier by its Z, the oscillator by its pins: Gowin's DOUT and OSCOUT, UNISIM's P theirs
  for (const m of ['MULT9X9', 'MULT18X18', 'MULT36X36']) {
    assert.deepEqual(v(`module a; ${m} #(.REGINPUTA("BYPASS")) m (.A(a), .B(b), .Z(z)); endmodule`), N, m);
    assert.deepEqual(v(`module a; ${m} m (.A(a), .B(b), .DOUT(z)); endmodule`), ['<silinx>/gowin.vhd'], m);
  }
  assert.deepEqual(v('module a; MULT18X18 m (.A(a), .B(b), .P(z)); endmodule'), ['<silinx>/unisim.vhd']);
  assert.deepEqual(v('module a; OSCA #(.HF_CLK_DIV("8")) o (.HFOUTEN(1\'b1), .HFCLKOUT(c)); endmodule'), N);
  assert.deepEqual(v('module a; OSCA #(.FREQ_DIV(10)) o (.OSCOUT(c), .OSCEN(e)); endmodule'), ['<silinx>/gowin.vhd']);
  // the project's own module of that name: nothing
  assert.deepEqual(primitiveSources([{ path: 'a.v', text: 'module a; DCC m (.CLKI(z)); endmodule' }, { path: 'd.v', text: 'module DCC(input CLKI); endmodule' }]), []);
  const h = (text) => primitiveSources([{ path: 'a.vhd', text }]).map((s) => s.path);
  assert.deepEqual(h('library lifcl;\nuse lifcl.components.all;\nentity a is end;'), N);
  assert.deepEqual(h('library LFD2NX;\nentity a is end;'), N);
  assert.deepEqual(h('library ecp5u;\nentity a is end;'), ['<silinx>/ecp5.vhd']);
  assert.deepEqual(primitiveSources([{ path: 'a.vhd', text: 'library lifcl;' }, NEXUS_SOURCE]), []);
  assert.deepEqual(primitiveSources([{ path: 'a.v', text: 'module a; FD1P3IX r (.D(d)); endmodule' }, NEXUS_SOURCE]), []);
});

const ABCD = ['A', 'B', 'C', 'D'];
const nib = (names, k) => Object.fromEntries(names.map((p, i) => [p, bit(k, i)]));

test('LUT4 and WIDEFN9: every input, an unknown one X only when it changes Z; INV, VLO, VHI', () => {
  const cases = [];
  for (const init of [0x28ac, 0x6996, 0x8000, 0xfffe]) {
    const steps = Array.from({ length: 16 }, (_, k) => ({ in: nib(ABCD, k), out: { Z: String(bit(init, k)) } }));
    for (const k of [0, 6, 14]) {
      const [a, b] = [bit(init, k), bit(init, k | 1)];
      steps.push({ in: { ...nib(ABCD, k), A: 'x' }, out: { Z: a === b ? String(a) : 'x' } });
    }
    cases.push({ name: `LUT4_${init.toString(16)}`, cell: 'LUT4', params: [['INIT', { str: hex(init, 4) }]], pins: pins(ABCD, ['Z']), steps });
  }
  // (lower-case digits; the default, 0)
  cases.push({ name: 'LUT4_lower', cell: 'LUT4', params: [['INIT', { str: '0xabcd' }]], pins: pins(ABCD, ['Z']), steps: [1, 0, 9, 4].map((k) => ({ in: nib(ABCD, k), out: { Z: String(bit(0xabcd, k)) } })) });
  cases.push({ name: 'LUT4_default', cell: 'LUT4', pins: pins(ABCD, ['Z']), steps: [0, 15].map((k) => ({ in: nib(ABCD, k), out: { Z: '0' } })) });
  const [i0, i1] = [0x1ee7, 0xcafe], P0 = ABCD.map((p) => `${p}0`), P1 = ABCD.map((p) => `${p}1`), r = rng(9);
  const wide = Array.from({ length: 60 }, () => {
    const a = r(16), b = r(16), s = r(2);
    return { in: { ...nib(P0, a), ...nib(P1, b), SEL: s }, out: { Z: String(s ? bit(i1, b) : bit(i0, a)) } };
  });
  // (an unknown SEL: known when both LUTs agree)
  wide.push({ in: { ...nib(P0, 0), ...nib(P1, 1), SEL: 'x' }, out: { Z: '1' } }, { in: { ...nib(P1, 0) }, out: { Z: 'x' } });
  cases.push({ name: 'WIDEFN9', cell: 'WIDEFN9', params: [['INIT0', { str: hex(i0, 4) }], ['INIT1', { str: hex(i1, 4) }]], pins: pins([...P0, ...P1, 'SEL'], ['Z']), steps: wide });
  cases.push({ name: 'INV', cell: 'INV', pins: pins(['A'], ['Z']), steps: [[0, '1'], [1, '0'], ['x', 'x']].map(([a, z]) => ({ in: { A: a }, out: { Z: z } })) });
  cases.push({ name: 'VLO', cell: 'VLO', pins: pins([], ['Z']), steps: [{ out: { Z: '0' } }] }, { name: 'VHI', cell: 'VHI', pins: pins([], ['Z']), steps: [{ out: { Z: '1' } }] });
  ck(cases, 'logic');
});

test('CCU2: two LUT4s and their carry, INJECT cutting it; an adder\'s sums', () => {
  const P0 = ABCD.map((p) => `${p}0`), P1 = ABCD.map((p) => `${p}1`), r = rng(5), cases = [];
  for (const [i0, i1] of [[0x96aa, 0x96aa], [0x6a5c, 0x13f7]]) for (const inj of ['NO', 'YES']) {
    const half = (init, k, c) => {
      const f = bit(init, k), g = inj === 'YES' ? 0 : bit(init, k & 7), ci = inj === 'YES' ? 0 : c;
      return [f ^ ci, f ? c : g];
    };
    const steps = Array.from({ length: 80 }, () => {
      const a = r(16), b = r(16), c = r(2), [s0, c0] = half(i0, a, c), [s1, co] = half(i1, b, c0);
      return { in: { ...nib(P0, a), ...nib(P1, b), CIN: c }, out: { S0: String(s0), S1: String(s1), COUT: String(co) } };
    });
    cases.push({ name: `CCU2_${i0.toString(16)}_${inj}`, cell: 'CCU2', params: [['INJECT', { str: inj }], ['INIT0', { str: hex(i0, 4) }], ['INIT1', { str: hex(i1, 4) }]],
      pins: pins([...P0, ...P1, 'CIN'], ['S0', 'S1', 'COUT']), steps });
  }
  // (Yosys's arith_map_nexus.v's INIT, 0x96AA: B0 + C0 with D0 1, as a 2-bit adder: A the xor's other input at 0)
  const add = [];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (const c of [0, 1]) {
    const s = a + b + c;
    add.push({ in: { A0: 0, B0: bit(a, 0), C0: bit(b, 0), D0: 1, A1: 0, B1: bit(a, 1), C1: bit(b, 1), D1: 1, CIN: c }, sum: s });
  }
  // the LUT that adds: its 4-input part (D = 1) B xor C, its 3-input part (D = 0) the carry generated, B and C
  const init = Array.from({ length: 16 }, (_, k) => (k & 8 ? bit(k, 1) ^ bit(k, 2) : bit(k, 1) & bit(k, 2))).reduce((v, x, i) => v | (x << i), 0);
  cases.push({ name: 'CCU2_add', cell: 'CCU2', params: [['INJECT', { str: 'NO' }], ['INIT0', { str: hex(init, 4) }], ['INIT1', { str: hex(init, 4) }]],
    pins: pins([...P0, ...P1, 'CIN'], ['S0', 'S1', 'COUT']), steps: add.map(({ in: i, sum }) => ({ in: i, out: { S0: String(bit(sum, 0)), S1: String(bit(sum, 1)), COUT: String(bit(sum, 2)) } })) });
  ck(cases, 'CCU2');
});

test('FD1P3BX / DX / IX / JX: their initial value, the enable, the synchronous and asynchronous set and reset, both before the enable', () => {
  const cases = [], r = rng(3);
  for (const [k, pin, val, asyn] of [['BX', 'PD', 1, true], ['DX', 'CD', 0, true], ['IX', 'CD', 0, false], ['JX', 'PD', 1, false]]) {
    let q = val;
    const steps = [{ in: { D: 1 - val, SP: 0 }, out: { Q: String(val) } }];
    const put = (i, clk) => {
      if (i[pin] === 1 && (asyn || clk)) q = val; else if (clk && i.SP === 1) q = i.D;
      steps.push({ in: { ...i, CK: clk ? 1 : 0 }, out: { Q: String(q) } });
    };
    for (let n = 0; n < 60; n++) { const i = { D: r(2), SP: r(2), [pin]: r(4) === 0 ? 1 : 0 }; put(i, false); put(i, true); }
    // (the set / reset without the enable; an unknown D loaded)
    put({ D: 1 - val, SP: 1, [pin]: 0 }, false); put({ D: 1 - val, SP: 1, [pin]: 0 }, true);
    put({ D: 1 - val, SP: 0, [pin]: 1 }, false); put({ D: 1 - val, SP: 0, [pin]: 1 }, true);
    steps.push({ in: { D: 'x', SP: 1, [pin]: 0, CK: 0 }, out: { Q: String(val) } }, { in: { CK: 1 }, out: { Q: 'x' } });
    cases.push({ name: `FD1P3${k}`, cell: `FD1P3${k}`, pins: pins(['D', 'CK', 'SP', pin], ['Q']), steps });
  }
  // (beside a cell of the Nexus's alone: a Verilog design of these flip-flops only gets the ECP5's library, the same models)
  cases.push({ name: 'DCC', cell: 'DCC', pins: pins(['CLKI', 'CE'], ['CLKO']), steps: [{ in: { CLKI: 1 }, out: { CLKO: '1' } }] });
  ck(cases, 'flip-flops');
});

test('DPR16X4: its initial words (the last one too), read at once, written on WCK\'s edge with WRE', () => {
  const init = 0xfedcba9876543210n ^ 0x5a5a00ff12340000n, mem = Array.from({ length: 16 }, (_, i) => Number((init >> BigInt(4 * i)) & 15n)), r = rng(4);
  const b4 = (v) => v.toString(2).padStart(4, '0');
  const steps = mem.map((v, a) => ({ in: { RAD: a }, out: { DO: b4(v) } }));
  for (let n = 0; n < 60; n++) {
    const wa = r(16), d = r(16), we = r(3) ? 1 : 0, ra = r(2) ? wa : r(16);
    steps.push({ in: { WAD: wa, DI: d, WRE: we, RAD: ra, WCK: 0 }, out: { DO: b4(mem[ra]) } });
    if (we) mem[wa] = d;
    steps.push({ in: { WCK: 1 }, out: { DO: b4(mem[ra]) } });
  }
  ck([{ name: 'DPR16X4', cell: 'DPR16X4', params: [['INITVAL', { str: hex(init, 16) }]], pins: pins(['RAD:4', 'WAD:4', 'DI:4', 'WRE', 'WCK'], ['DO:4']), steps }], 'DPR16X4');
});

test('IB, OB, OBZ, BB: the pads, released with T; DCC: its clock, gated by CE only with DCCEN "1"', () => {
  ck([{ name: 'IB', cell: 'IB', pins: pins(['I'], ['O']), steps: [[0, '0'], [1, '1'], ['x', 'x']].map(([i, o]) => ({ in: { I: i }, out: { O: o } })) },
    { name: 'OB', cell: 'OB', pins: pins(['I'], ['O']), steps: [[0, '0'], [1, '1']].map(([i, o]) => ({ in: { I: i }, out: { O: o } })) },
    { name: 'OBZ', cell: 'OBZ', pins: pins(['I', 'T'], ['O']), steps: [[0, 0, '0'], [1, 0, '1'], [1, 1, 'z'], [0, 1, 'z']].map(([I, T, O]) => ({ in: { I, T }, out: { O } })) },
    { name: 'BB', cell: 'BB', pins: { ...pins(['I', 'T'], ['O']), B: { dir: 'inout', w: 1 } },
      steps: [{ in: { I: 1, T: 0 }, out: { B: '1', O: '1' } }, { in: { I: 0 }, out: { B: '0', O: '0' } }, { in: { T: 1, B: 1 }, out: { B: '1', O: '1' } }, { in: { B: 0 }, out: { O: '0' } }] },
    ...['0', '1'].map((en) => ({ name: `DCC_${en}`, cell: 'DCC', params: [['DCCEN', { str: en }]], pins: pins(['CLKI', 'CE'], ['CLKO']),
      steps: [[1, 1], [0, 1], [1, 0], [0, 0], [1, 1]].map(([c, ce]) => ({ in: { CLKI: c, CE: ce }, out: { CLKO: String(c && (en === '0' || ce) ? 1 : 0) } })) }))], 'I/O');
});

test('OSCA: HFCLKOUT at 450 MHz / (HF_CLK_DIV + 1) while HFOUTEN, LFCLKOUT at 32 kHz with LF_OUTPUT_EN; HFSDCOUT refused', () => {
  const tb = `\`timescale 1ns / 1ps
module tb; reg en = 0; wire hf, lf, off, none; integer h = 0, l = 0, o = 0;
  OSCA #(.HF_CLK_DIV("17"), .LF_OUTPUT_EN("ENABLED")) a (.HFOUTEN(en), .HFCLKOUT(hf), .LFCLKOUT(lf));
  OSCA #(.HF_CLK_DIV("17"), .HF_OSC_EN("DISABLED")) b (.HFOUTEN(1'b1), .HFCLKOUT(off), .LFCLKOUT(none));
  always @(posedge hf) h = h + 1; always @(posedge lf) l = l + 1; always @(posedge off or posedge none) o = o + 1;
  initial begin #100 $display("%b", hf); en = 1; #100000 en = 0; #200 $display("%0d %0d %0d %b", h, l, o, hf); $finish; end
endmodule`;
  const r = simulate([NEXUS_SOURCE, { path: 'tb.v', lang: 'verilog', text: tb }], 'tb', { until: 1e12 });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map((d) => d.message), []);
  const [first, last] = r.sim.log.map((e) => e.text);
  assert.equal(first, '0');
  const [h, l, o, hf] = last.split(' ');
  assert.ok(Math.abs(Number(h) - 2500) <= 1, `${h} edges in 100 us: 25 MHz`);
  assert.deepEqual([l, o, hf], ['3', '0', '0']);
  const sed = simulate([NEXUS_SOURCE, { path: 'tb.v', lang: 'verilog', text: 'module tb; OSCA o (.HFSDSCEN(1\'b1)); initial #10 $finish; endmodule' }], 'tb', { until: 1e6 });
  assert.deepEqual(sed.sim.log.map((e) => [e.kind, e.text]).filter(([k]) => k === 'error'), [['error', 'OSCA: its HFSDCOUT (HFSDSCEN) is not modelled']]);
});

test('what is not modelled: an option of a cell, an error that names it and its value; a cell with no model, an error that names it, in Verilog and in VHDL', () => {
  const messages = (inst) => {
    const src = [{ path: 'tb.v', lang: 'verilog', text: `module tb; ${inst} initial #10 $finish; endmodule` }];
    const r = simulate([...primitiveSources(src), ...src], 'tb', { until: 1e6 });
    return [...r.lib.errors.map((d) => d.message), ...r.design.diags.map((d) => d.message), ...(r.sim?.log || []).filter((e) => e.kind === 'error' || e.kind === 'warning').map((e) => e.text)];
  };
  assert.deepEqual(messages('DP16K #(.OUTREG_A("OUT_REG")) r ();'), ["DP16K: its output register (OUTREG_A 'OUT_REG') is not modelled"]);
  assert.deepEqual(messages('PDP16K #(.DATA_WIDTH_R("X32")) r ();'), ["PDP16K: DATA_WIDTH_R 'X32' is not X1, X2, X4, X9, X18 or X36"]);
  assert.deepEqual(messages('PDPSC16K #(.ECC("ENABLED")) r ();'), ['PDPSC16K: its ECC is not modelled']);
  assert.deepEqual(messages('DPSC512K r ();'), ["DPSC512K: its ECC (ECC_BYTE_SEL 'ECC_EN') is not modelled"]);
  // PLL: no model
  const v = [{ path: 'a.v', lang: 'verilog', text: 'module a(input c, output y); wire k; PLL p (.REFCK(c), .CLKOP(k)); LUT4 #(.INIT("0xAAAA")) l (.A(k), .Z(y)); endmodule' }];
  const lib = compile([...primitiveSources(v), ...v]);
  assert.deepEqual([...lib.errors, ...elaborate(lib, 'a').diags].filter((d) => d.severity === 'error').map((d) => d.message), ["module/entity 'PLL' not found (instance 'p')"]);
  const h = [{ path: 'a.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nlibrary lifcl; use lifcl.components.all;\nentity a is port (c : in std_logic; k : out std_logic); end;\narchitecture x of a is\n'
    + 'component PLL port (REFCK : in std_logic; CLKOP : out std_logic); end component;\nbegin\n  p : PLL port map (REFCK => c, CLKOP => k);\nend;' }];
  const hl = compile([...primitiveSources(h), ...h]);
  const said = [...hl.errors, ...elaborate(hl, 'a').diags];
  assert.deepEqual(said.map((d) => d.message), ["module/entity 'pll' not found (instance 'p')"]);
});

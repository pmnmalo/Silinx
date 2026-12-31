// The Gowin DSPs' registers where Silinx's gowin_pack departs from Apicula 0.32's: a reset mode or a BSEL_MODE left out is the
// primitive's default (#11456), a pre-adder's low half has its own clock, enable and reset (#11457), an ALU54D's B register its own
// synchronous reset (#11458), a register written 0 with no width is off (#11464). Built from Verilog on the Tang Nano 9K; the fuses are
// read back from the .fs by the test's own reader (test/gowin-fs-lib.mjs) and compared with the ones Apicula 0.32's database gives
// each attribute, named here by its number in Apicula's attrids.py.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DSP } from './fixtures/gowin-pack/designs.mjs';
import { build, database } from './gowin-pack-lib.mjs';
import { readFs, tileFuses, attributeFuses } from './gowin-fs-lib.mjs';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';

const SYNC = 7, ENABLE = 2, CLKIN1 = 11, CEIN1 = 8, RSTIN1 = 14;
const design = (top, body, ports = '', cst = '') => ({ cst: `IO_LOC "clk" 52;\nIO_LOC "led" 10;\n${cst}`,
  text: `module ${top}(input clk, output reg led${ports});\n  reg [53:0] c = 0; reg r = 0;\n  always @(posedge clk) begin c <= c + 54'h0123456789ABC; r <= c[7]; led <= ^{p, q}; end\n  wire [53:0] p, q;\n${body}endmodule\n` });
const mult = params => `  assign p[53:36] = 0, q = 0;\n  MULT18X18 #(${params}) u (.A(c[17:0]), .B(c[35:18]), .SIA(18'b0), .SIB(18'b0), .ASIGN(1'b0), .BSIGN(1'b0), .ASEL(1'b0), .BSEL(1'b0), .CE(1'b1), .CLK(clk), .RESET(r), .DOUT(p[35:0]));\n`;
const padd = (name, params, out, ctl) => `  PADD18 #(.ADD_SUB(1'b0), ${params}) ${name} (.A(c[17:0]), .B(c[35:18]), .SI(18'b0), .SBI(18'b0), .ASEL(1'b0), ${ctl}, .DOUT(${out}));\n`;

async function built(top, d) {
  const { r, log, files } = await build(top, d);
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
  const db = await database(), fs = readFs(files[`${top}.fs`], db), cells = Object.entries(JSON.parse(files['open/routed.json']).modules.top.cells);
  // whether the .fs has every fuse the database gives an attribute's value, in the cells of the DSP that has a cell of the design
  const has = (cell, attr, val) => {
    const [, x, y] = /^X(\d+)Y(\d+)\//.exec(cells.find(([n]) => n === cell)[1].attributes.NEXTPNR_BEL).map(Number);
    const of = attributeFuses(db, 'DSP', 'DSP0', attr, val), found = [];
    for (let col = x + 1; col <= x + 9; col++) {
      const wanted = of[db.grid[y][col - 1]];
      if (wanted) { const set = tileFuses(fs, db, y + 1, col); found.push(...wanted.map(f => set.has(f))); }
    }
    assert.ok(found.length, `no fuse for ${attr}=${val}`);
    return found.every(Boolean) ? true : found.some(Boolean) ? 'some' : false;
  };
  return { text: Buffer.from(files[`${top}.fs`]), has, cells, routed: files['open/routed.json'] };
}
const REGS = ".AREG(1'b1), .BREG(1'b1), .OUT_REG(1'b1)";
// RSTGENLMUX_ / RSTGENHMUX_ of the first multiplier's A and B registers and of its output's
const MULT_RESETS = { REGMA0: [112, 97], REGMB0: [114, 99], OREG0: [104, 89] };

test('#11456 a MULT18X18 without MULT_RESET_MODE: its registers\' resets synchronous, as with SYNC; asynchronous with ASYNC', { timeout: 120000 }, async () => {
  const none = await built('m_none', design('m_none', mult(REGS)));
  const async_ = await built('m_async', design('m_async', mult(`${REGS}, .MULT_RESET_MODE("ASYNC")`)));
  for (const [reg, ids] of Object.entries(MULT_RESETS)) for (const id of ids) {
    assert.equal(none.has('u', id, SYNC), true, reg);
    assert.equal(async_.has('u', id, SYNC), false, reg);
  }
});

describe('#11456 every DSP primitive: a reset mode left out gives the .fs of SYNC, not that of ASYNC', () => {
  for (const [name, mode] of Object.entries({ multalu1: 'MULT_RESET_MODE', multalu36: 'MULT_RESET_MODE', multaddalu: 'MULT_RESET_MODE', mult36: 'MULT_RESET_MODE',
    alu54: 'ALU_RESET_MODE', padd9: 'PADD_RESET_MODE', padd18: 'PADD_RESET_MODE' })) test(name, { timeout: 120000 }, async () => {
    const { files } = await build(name, DSP[name]), type = Object.keys(DSP[name].cells)[0];
    const pack = async v => {
      const net = JSON.parse(files['open/routed.json']);
      for (const c of Object.values(net.modules.top.cells)) if (c.type.startsWith(type) && c.parameters) { delete c.parameters[mode]; if (v) c.parameters[mode] = v; }
      return gowinPack(net, await database());
    };
    const none = await pack();
    assert.ok(none === await pack('SYNC'), 'not SYNC\'s');
    assert.ok(none !== await pack('ASYNC'), 'ASYNC\'s');
  });
});

test('#11456 a PADD18 without BSEL_MODE: its B input as with 1, the default', { timeout: 120000 }, async () => {
  const one = async (top, params) => {
    const { has } = await built(top, design(top, `  assign p[53:18] = 0, q = 0;\n${padd('u', params, 'p[17:0]', ".CE(1'b1), .CLK(clk), .RESET(r)")}`));
    return [has('u', 181, ENABLE), has('u', 182, ENABLE)];   // (PRAD_MUXB_0, PRAD_MUXB_1)
  };
  assert.deepEqual(await one('b_none', ".AREG(1'b1)"), [false, true]);
  assert.deepEqual(await one('b_one', ".AREG(1'b1), .BSEL_MODE(1'b1)"), [false, true]);
  assert.deepEqual(await one('b_zero', ".AREG(1'b1), .BSEL_MODE(1'b0)"), [true, false]);
});

test('#11457 two PADD18 in one DSP on two clocks, enables and resets: both halves of the second on its own', { timeout: 120000 }, async () => {
  const P = ".AREG(1'b1), .BREG(1'b1)";
  const { has, cells } = await built('p_two', design('p_two', `  assign p[53:18] = 0, q[53:18] = 0;\n${padd('u', P, 'p[17:0]', ".CE(1'b1), .CLK(clk), .RESET(1'b0)")}${
    padd('v', P, 'q[17:0]', '.CE(c[40]), .CLK(clk2), .RESET(r)')}`, ', input clk2', 'IO_LOC "clk2" 25;\n'));
  // (the PADD18 with a control net on its second index: which of the two is as nextpnr meets their nets)
  const second = ([, c]) => ['CLK', 'CE', 'RESET'].some(k => parseInt(c.attributes[k], 2) === 1);
  const [name, v] = cells.filter(([n]) => n === 'v' || n === 'u').sort(([a], [b]) => (a < b ? 1 : -1)).find(second) ?? cells.find(([n]) => n === 'v'), at = Number(/(\d)$/.exec(v.attributes.NEXTPNR_BEL)[1]), index = k => parseInt(v.attributes[k], 2);
  // the registers' own numbers: [low half, high half] of REGA0 and REGB0, then REGA1 and REGB1; the multiplier's REGMA0 and REGMA1 low
  const own = { CLK: [[61, 47], [63, 49], [62, 48], [64, 50]], CE: [[17, 3], [19, 5], [18, 4], [20, 6]], RESET: [[151, 137], [153, 139], [152, 138], [154, 140]] };
  const multiplier = { CLK: [65, 66], CE: [21, 22], RESET: [155, 156] }, value = { CLK: CLKIN1, CE: CEIN1, RESET: RSTIN1 };
  assert.ok(['CLK', 'CE', 'RESET'].some(k => index(k) === 1), 'no control net on its second index: the design shows nothing');
  for (const k of ['CLK', 'CE', 'RESET']) {
    assert.ok(index(k) < 2, `${k} ${index(k)}`);
    for (const pair of own[k].slice(2 * at, 2 * at + 2)) for (const id of pair) assert.equal(has(name, id, value[k]), index(k) === 1, `${k} of ${id}`);
    for (const id of multiplier[k]) assert.equal(has(name, id, value[k]), false, `${k} of the multiplier's ${id}`);
  }
});

test('#11458 an ALU54D with synchronous resets: each operand\'s registers have their own', { timeout: 120000 }, async () => {
  const alu = (a, b) => `  assign q = 0;\n  ALU54D #(.ALUD_MODE(0), .AREG(1'b${a}), .BREG(1'b${b}), .OUT_REG(1'b0), .B_ADD_SUB(1'b0), .C_ADD_SUB(1'b0), .ALU_RESET_MODE("SYNC")) u (.A(c), .B({c[20:0], c[53:21]}), .ASIGN(1'b0), .BSIGN(1'b0), .ACCLOAD(1'b0), .CASI(55'b0), .CLK(clk), .CE(1'b1), .RESET(r), .DOUT(p));\n`;
  // RSTGENLMUX_REGC0, REGMA0 and REGMB0 low and high; RSTGENHMUX_REGC0, REGMA1 and REGMB1 low and high
  const A = [111, 112, 97, 114, 99], B = [95, 113, 98, 115, 100];
  for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) {
    const top = `alu_${a}${b}`, { has } = await built(top, design(top, alu(a, b)));
    assert.deepEqual([A.map(n => has('u', n, SYNC)), B.map(n => has('u', n, SYNC))], [A.map(() => a === 1), B.map(() => b === 1)], top);
  }
});

test('#11464 a register written 0 or 1 with no width: off or on, the .fs of 1\'b0 or 1\'b1', { timeout: 120000 }, async () => {
  const all = v => ['AREG', 'BREG', 'OUT_REG', 'PIPE_REG', 'ASIGN_REG', 'BSIGN_REG', 'SOA_REG'].map(k => `.${k}(${v})`).join(', ');
  const of = async v => built('wide', design('wide', mult(all(v))));
  const [zero, one, bit0, bit1] = [await of('0'), await of('1'), await of("1'b0"), await of("1'b1")];
  assert.equal(zero.has('u', 214, ENABLE), true);   // (IRNS_IREG0AL_0: the A register's low half passed by)
  assert.equal(one.has('u', 214, ENABLE), false);
  assert.ok(zero.text.equals(bit0.text) && one.text.equals(bit1.text) && !zero.text.equals(one.text));
});

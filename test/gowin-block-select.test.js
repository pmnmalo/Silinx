// The Gowin's single-port block RAMs selected by a net (#10658, packages/silinx-fpga/src/gowin-block-select.js): the LUT that decodes the
// selection into CE does not depend on an input nothing drives, and the routed design is held to its source in simulation. Such an input
// reads what the chip has there, by nextpnr's authors another LUT's output; the models take it as unknown. No real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinBlockSelects } from '../packages/silinx-fpga/src/gowin-block-select.js';
import { route, same } from './gowin-ram-lib.mjs';

const pins = (...n) => Object.fromEntries(['clk', 'en', 'we', 'sel', 's', 'q'].map((p, i) => [p, n[i]]));
const N9 = { dev: { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, pins: pins(52, 25, 26, 27, 28, 41) };
const N4 = { dev: { device: 'gw1nsr-4c', pkg: 'qn48', speed: '-6' }, pins: pins(45, 19, 18, 17, 13, 10) };
// a single port of `width` bits, its block 2 (or 3 of 3 nets, all selecting) chosen by `sel`; data and addresses of a shift register fed by s.
// Of 16 bits and more every byte is written: a write of no byte is not this test's matter
const LOW = { 8: "3'b000", 9: "3'b000", 16: "4'b0011", 18: "4'b0011", 32: "5'b01111", 36: "5'b01111" };
const single = (width, { mode = 0, blk = "{1'b0, sel, 1'b0}" } = {}) => `module t(input clk, en, we, sel, s, output reg q = 0);
  reg [40:0] r = 41'h15A3C715A3C;
  wire [${width % 9 ? 31 : 35}:0] d;
  always @(posedge clk) begin r <= {r[39:0], r[40] ^ r[37] ^ s}; q <= ^d[${width - 1}:0]; end
  ${width % 9 ? 'SP' : 'SPX9'} #(.BIT_WIDTH(${width}), .READ_MODE(1'b${mode}), .WRITE_MODE(2'b00), .BLK_SEL(3'b010), .RESET_MODE("SYNC")) ram (.CLK(clk), .CE(en), .OCE(1'b1), .RESET(1'b0),
    .WRE(we), .BLKSEL(${blk}), .AD({r[2:0], ${LOW[width]}} | 14'b0), .DI(r[${width % 9 ? 36 : 40}:5]), .DO(d));
endmodule
`;
const often = (a, b) => `x[${a}] | x[${b}]`;
const INPUTS = { en: often(8, 9), we: 'x[3]', sel: often(17, 18), s: 'x[2]' };

// the inputs of the routed LUTs that give a RAM's CE that nothing drives, and on which what the LUT gives depends
function openInputs(json) {
  const all = Object.values(JSON.parse(typeof json === 'string' ? json : new TextDecoder().decode(json)).modules).flatMap(m => Object.values(m.cells || {}));
  const ces = new Set(all.filter(c => c.type === 'SP').map(c => c.connections.CE[0]));
  const luts = all.filter(c => /^LUT/.test(c.type) && ces.has(c.connections.F?.[0]));
  assert.equal(luts.length, 1, 'the decoder');
  const init = parseInt(luts[0].parameters.INIT.slice(-16), 2), at = n => (init >> n) & 1;
  return [0, 1, 2, 3].filter(i => !luts[0].connections[`I${i}`]?.length && Array.from({ length: 16 }, (_, n) => n).some(n => at(n) !== at(n ^ (1 << i)))).map(i => `I${i}`);
}

for (const [what, text, B] of [
  ['8 bits', single(8), N9], ['8 bits, with its output register', single(8, { mode: 1 }), N9], ['9 bits', single(9), N9], ['9 bits, with its output register', single(9, { mode: 1 }), N9],
  ['16 bits', single(16), N9], ['18 bits', single(18), N9], ['18 bits, with its output register', single(18, { mode: 1 }), N9], ['18 bits, by two nets', single(18, { blk: "{r[30], sel, 1'b0}" }), N9],
  ['32 bits', single(32), N9], ['36 bits', single(36), N9], ['18 bits, on the Tang Nano 4K', single(18), N4], ['36 bits, divided, on the Tang Nano 4K', single(36), N4]]) {
  test(`#10658 a single port of ${what}, selected by a net: its decoder depends on no open input in the routed design, no warning, the source's behaviour`, async () => {
    const { r, log, files } = await route(text, B.pins, B.dev);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    const open = openInputs(files['open/routed.json']);
    assert.deepEqual([open, await same(text, files['open/routed.json'], INPUTS, ['q'], 'q')], [[], ['bad 0', 'q alive']]);
  });
}

test('#10658 the package pinned still has the fault: from Yosys\'s own netlist the decoder depends on two open inputs (on none: nextpnr is corrected, and gowin-block-select.js goes)', async () => {
  const { r, own, again } = await route(single(18), N9.pins, N9.dev);
  assert.ok(r.ok, r.error);
  assert.deepEqual(openInputs((await again(own))['routed.json']), ['I1', 'I2']);
});

const ram = (conns = {}, type = 'SPX9') => JSON.stringify({ modules: { t: { ports: { q: { direction: 'output', bits: [20] } }, cells: {
  gnd: { type: 'GND', port_directions: { G: 'output' }, connections: { G: [30] } }, vcc: { type: 'VCC', port_directions: { V: 'output' }, connections: { V: [31] } },
  ram: { type, parameters: { BLK_SEL: '101' }, attributes: { src: 't.v:3' }, port_directions: { DO: 'output' }, connections: { CLK: [2], CE: [4], OCE: ['1'], BLKSEL: [7, 8, 9], DO: [20], ...conns } } } } } });
const changed = conns => { const c = JSON.parse(gowinBlockSelects(ram(conns), 'GW1N-9C')).modules.t.cells; return [c.ram.connections.CE, c.ram.connections.BLKSEL, c.ram_blksel_lut]; };

test('#10658 the netlist: the bits that nets drive in a LUT with CE, each then the constant that selects the RAM; the LUT\'s other inputs at 0', () => {
  const lut = (INIT, connections) => ({ hide_name: 0, type: 'LUT4', parameters: { INIT }, attributes: { src: 't.v:3' }, port_directions: { I0: 'input', I1: 'input', I2: 'input', I3: 'input', F: 'output' }, connections });
  assert.deepEqual(changed(), [[32], ['1', '0', '1'], lut('0010000000000000', { I0: [7], I1: [8], I2: [9], I3: [4], F: [32] })]);
  assert.deepEqual(changed({ BLKSEL: ['1', 8, 31] }), [[32], ['1', '0', 31], lut('0000000100000000', { I0: [8], I1: ['0'], I2: ['0'], I3: [4], F: [32] })]);
  assert.deepEqual(changed({ CE: ['1'], BLKSEL: [7, 30, 9] }), [[32], ['1', 30, '1'], lut('0000100000000000', { I0: [7], I1: [9], I2: ['0'], I3: ['1'], F: [32] })]);
});

test('#10658 the other netlists are given as they are: a selection of constants, a CE at 0 or open, a dual port, the GW5A', () => {
  for (const [what, text, family = 'GW1N-9C'] of [['constants', ram({ BLKSEL: ['1', 30, 31] })], ['CE 0', ram({ CE: ['0'] })], ['CE a net at 0', ram({ CE: [30] })], ['CE open', ram({ CE: undefined })],
    ['no BLKSEL', ram({ BLKSEL: undefined })], ['a dual port', ram({}, 'DPX9B')], ['the GW5A', ram(), 'GW5A-25A']]) assert.equal(gowinBlockSelects(text, family), text, what);
});

// An instantiated Gowin block RAM's initial values with no INIT_RAM_00 (#11453): any INIT_RAM_xx is enough for them to be in the .fs
// (Apicula 0.32's gowin_pack, and Silinx's port of it, wanted INIT_RAM_00). Built from Verilog by the flow on the Tang Nano 9K, the
// words read back from the .fs by the test's own reader (test/gowin-fs-lib.mjs) and compared with the source's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, database } from './gowin-pack-lib.mjs';
import { readFs, initWords } from './gowin-fs-lib.mjs';

const CST = 'IO_LOC "clk" 52;\nIO_LOC "led" 10;\n';
const hex = v => v.toString(16).padStart(64, '0');
// no two bytes alike, not symmetric
const word = seed => Array.from({ length: 32 }, (_, i) => BigInt((seed * 37 + i * 59 + (i >> 3)) & 0xFF)).reduce((a, b) => (a << 8n) | b, 0n);
const inits = o => Object.entries(o).map(([k, v]) => `, .INIT_RAM_${k}(256'h${hex(v)})`).join('');
const sp = (name, o, out) => `  SP #(.BIT_WIDTH(16), .READ_MODE(1'b0), .WRITE_MODE(2'b00), .BLK_SEL(3'b000), .RESET_MODE("SYNC")${inits(o)}) ${name} (.DO({h${name}, ${out}}), .DI(32'b0), .BLKSEL(3'b0), .AD({c, 4'b0011}), .WRE(1'b0), .CLK(clk), .CE(1'b1), .OCE(1'b1), .RESET(1'b0));\n`;
const rom = (name, o, out) => `  pROM #(.BIT_WIDTH(16), .READ_MODE(1'b0), .RESET_MODE("SYNC")${inits(o)}) ${name} (.DO({h${name}, ${out}}), .AD({c, 4'b0000}), .CLK(clk), .CE(1'b1), .OCE(1'b1), .RESET(1'b0));\n`;
const design = (top, body) => ({ cst: CST, text: `module ${top}(input clk, output reg led);\n  reg [9:0] c = 0;\n  wire [15:0] p, q, hu, hv;\n  always @(posedge clk) begin c <= c + 1; led <= ^{p, q}; end\n${body}endmodule\n` });

async function contents(top, body) {
  const { r, log, files } = await build(top, design(top, body));
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
  const db = await database(), fs = readFs(files[`${top}.fs`], db), out = {};
  for (const [name, c] of Object.entries(JSON.parse(files['open/routed.json']).modules.top.cells)) {
    if (!/^(SP|ROM)$/.test(c.type)) continue;
    const [, x, y] = /^X(\d+)Y(\d+)\//.exec(c.attributes.NEXTPNR_BEL).map(Number);
    out[name] = initWords(fs, db, y + 1, x + 1);
  }
  return { out, text: files[`${top}.fs`] };
}
const words = o => Array.from({ length: 64 }, (_, i) => o[i.toString(16).toUpperCase().padStart(2, '0')] ?? 0n);

test('#11453 a RAM and a ROM with no INIT_RAM_00: every word given is in the .fs, the others 0', { timeout: 120000 }, async () => {
  const u = { '01': word(1), '0A': word(2), '3F': word(3) }, v = { '02': word(4) };
  const { out } = await contents('init_none', sp('u', u, 'p') + rom('v', v, 'q'));
  assert.deepEqual(out, { u: words(u), v: words(v) });
});

test('#11453 the .fs is the same with an INIT_RAM_00 of zeros given', { timeout: 120000 }, async () => {
  const u = { '01': word(5), '20': word(6) };
  const without = await contents('init_zero', sp('u', u, 'p') + "  assign q = 0;\n");
  const given = await contents('init_zero', sp('u', { '00': 0n, ...u }, 'p') + "  assign q = 0;\n");
  assert.ok(Buffer.from(without.text).equals(Buffer.from(given.text)), 'the two .fs differ');
});

test('#11453 one RAM with INIT_RAM_00 and one without: both have their words', { timeout: 120000 }, async () => {
  const u = { '00': word(7), '11': word(8) }, v = { '01': word(9) };
  const { out } = await contents('init_mixed', sp('u', u, 'p') + sp('v', v, 'q'));
  assert.deepEqual(out, { u: words(u), v: words(v) });
});

test('#11453 no INIT_RAM_xx at all: no lines of initial values, as before', { timeout: 120000 }, async () => {
  const { out, text } = await contents('init_empty', sp('u', {}, 'p') + "  assign q = 0;\n");
  assert.deepEqual(out, { u: words({}) });
  assert.equal(readFs(text, await database()).rows.length, (await database()).height);
});

// (#10551's gowin-unused-address.js gives nextpnr such a RAM as two of 16 bits, each with all the INIT_RAM_xx: the word's halves by AD4)
test('#11453 a RAM of 32 bits divided in two on the GW1NS-4, with no INIT_RAM_00: both halves have the words', { timeout: 120000 }, async () => {
  const u = { '01': word(10), '2B': word(11) };
  const text = `module init_half(input clk, output reg led);\n  reg [8:0] c = 0;\n  wire [31:0] p;\n  always @(posedge clk) begin c <= c + 1; led <= ^p; end\n  SP #(.BIT_WIDTH(32), .READ_MODE(1'b0), .WRITE_MODE(2'b00), .BLK_SEL(3'b000), .RESET_MODE("SYNC")${inits(u)}) u (.DO(p), .DI(32'b0), .BLKSEL(3'b0), .AD({c, 5'b01111}), .WRE(1'b0), .CLK(clk), .CE(1'b1), .OCE(1'b1), .RESET(1'b0));\nendmodule\n`;
  const { r, log, files } = await build('init_half', { text, cst: 'IO_LOC "clk" 45;\nIO_LOC "led" 10;\n' }, { device: 'gw1nsr-4c', pkg: 'qn48', speed: '-6' });
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
  const db = await database('GW1NS-4'), fs = readFs(files['init_half.fs'], db), out = {};
  for (const [name, c] of Object.entries(JSON.parse(files['open/routed.json']).modules.top.cells)) {
    if (c.type !== 'SP') continue;
    const [, x, y] = /^X(\d+)Y(\d+)\//.exec(c.attributes.NEXTPNR_BEL).map(Number);
    out[name] = initWords(fs, db, y + 1, x + 1);
  }
  assert.deepEqual(out, { u: words(u), u_AUX: words(u) });
});

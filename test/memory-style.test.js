// A memory's rom_style and ram_style (#7065): read from the HDL (a VHDL attribute specification, its value a generic's; a
// Verilog attribute instance), written on the memory's declaration of the synthesis input (packages/silinx-hdl/src/elab-instance.js,
// synth-module.js), and honoured by the Silinx synthesis where the device has the resource: "block" a block RAM, "distributed" a
// RAM's LUT RAM and a ROM's LUTs (XST's; Yosys's "logic"), "logic" LUTs. A style the device cannot build is left out, said
// (packages/silinx-fpga/src/synth-mem-style.js): distributed RAM on the iCE40 (Yosys finds no mapping) and on the GW5A (none in
// its flow), a block RAM read with no clock. light8080's microcode ROM (rom_style "distributed", its generic's default) is in LUTs,
// micro80-fpga's in a block RAM (its top's generic map, "block": #7179).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { flowFrontEnd } from '../core/synth-front.js';
import { runFlow, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { withoutStyle } from '../packages/silinx-fpga/src/synth-mem-style.js';

// a ROM of 512 words of 32 bits read on a clock edge (light8080's microcode's size), in VHDL; its style a generic's
const ROM_VHD = style => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity r is generic (STYLE : string := "${style}"); port (clk : in std_logic; a : in unsigned(8 downto 0); q : out std_logic_vector(31 downto 0)); end;
architecture x of r is
  type t is array (0 to 511) of std_logic_vector(31 downto 0);
  function f return t is variable v : t; begin for i in 0 to 511 loop v(i) := std_logic_vector(to_unsigned((i * 2654435761) mod 2**31, 32)); end loop; return v; end;
  signal rom : t := f;
  attribute rom_style : string;
  attribute rom_style of rom : signal is STYLE;
  attribute keep : string;
  attribute keep of x : architecture is "true";
begin process (clk) begin if rising_edge(clk) then q <= rom(to_integer(a)); end if; end process; end;`;
// a RAM of 256 bytes, written and read on a clock edge, in Verilog
const RAM_V = style => `module m(input clk, input we, input [7:0] a, input [7:0] d, output reg [7:0] q);
  (* ram_style = "${style}", keep *) reg [7:0] mem [0:255];
  (* keep = 1 *) reg [7:0] other;
  always @(posedge clk) begin if (we) mem[a] <= d; q <= mem[a]; other <= d; end
endmodule`;

const front = (src, top) => { const fe = flowFrontEnd([src], top); assert.deepEqual(fe.errors, []); return fe.input().text; };
const rom = style => [{ path: 'r.vhd', lang: 'vhdl', text: ROM_VHD(style) }, 'r'];
const ram = style => [{ path: 'm.v', lang: 'verilog', text: RAM_V(style) }, 'm'];

test('the front end: a VHDL signal\'s rom_style (its generic\'s value) and a Verilog memory\'s ram_style on the memory\'s declaration; a ROM\'s "distributed" Yosys\'s "logic"; the other attributes not', () => {
  const decl = text => text.split('\n').filter(l => /\(\*/.test(l));
  assert.deepEqual(decl(front(...rom('block'))), ['  (* rom_style = "block" *) logic [31:0] rom [0:511];']);
  assert.deepEqual(decl(front(...rom('Distributed'))), ['  (* rom_style = "logic" *) logic [31:0] rom [0:511];']);
  assert.deepEqual(decl(front(...ram('distributed'))), ['  (* ram_style = "distributed" *) logic [7:0] mem [0:255];']);
  assert.deepEqual(decl(front(...ram('block'))), ['  (* ram_style = "block" *) logic [7:0] mem [0:255];']);
  // (no attribute: none written, as before)
  assert.deepEqual(decl(front({ path: 'm.v', lang: 'verilog', text: RAM_V('x').replace(/\(\* ram_style = "x", keep \*\) /, '') }, 'm')), []);
  // (light8080's: its generic UCODE_ROM_STYLE's default, "distributed", alone; micro80's generic map, "block")
  const srcs = ['light8080_ucode_pkg.vhdl', 'light8080.vhdl', 'program.vhd', 'sevenseg.vhd', 'micro80_top.vhd']
    .map(f => ({ path: `src/${f}`, lang: 'vhdl', text: fs.readFileSync(new URL(`../examples/micro80-fpga/src/${f}`, import.meta.url), 'utf8') }));
  const styles = top => {
    const fe = flowFrontEnd(srcs, top);
    assert.deepEqual(fe.errors, []);
    return fe.input().text.split('\n').filter(l => /_style/.test(l));
  };
  assert.deepEqual(styles('light8080'), ['  (* rom_style = "logic" *) logic [31:0] rom [0:511];']);
  assert.deepEqual(styles('micro80_top'), ['  (* rom_style = "block" *) logic [31:0] \\cpu.rom  [0:511];']);
});

test('withoutStyle: a memory\'s declaration without its styles, by its name (escaped or not); another memory\'s or none: null', () => {
  const text = '  (* rom_style = "block" *) logic [7:0] \\u.rom  [0:3];\n  (* ram_style = "distributed" *) logic [7:0] mem [0:3];\n  logic [7:0] x [0:3];';
  assert.deepEqual(withoutStyle(text, 'u.rom'), { text: '  logic [7:0] \\u.rom  [0:3];\n  (* ram_style = "distributed" *) logic [7:0] mem [0:3];\n  logic [7:0] x [0:3];', styles: [['rom_style', 'block']] });
  assert.deepEqual(withoutStyle(text, 'mem').styles, [['ram_style', 'distributed']]);
  assert.equal(withoutStyle(text, 'x'), null);
  assert.equal(withoutStyle(text, 'me'), null);
});

// the flow's synthesis on a device: its cells (those of memories and LUTs), its warnings
const DEVICES = { spartan3e: ['xc3s100e', 'cp132', '-4'], ice40: ['ice40up5k', 'sg48', ''], gowin: ['gw5a-25a', 'mg121', '-1'], gw1n: ['gw1nr-9c', 'qn88', '-6'] };
async function synth([src, top], dev = 'spartan3e') {
  const [device, pkg, speed] = DEVICES[dev], log = [], files = {};
  const io = { log: l => log.push(l), sources: () => [src], frontEnd: flowFrontEnd, ucf: '', ucfName: `${top}.ucf`, yosys: yosysNode,
    write: (n, x) => { files[n] = x; return n; }, read: n => files[n] ?? null, save: () => {} };
  const r = await runFlow({ top, family: dev === 'gw1n' ? 'gowin' : dev, device, pkg, speed, steps: ['synth'] }, io);
  assert.ok(r.ok, r.error);
  const cells = {};
  for (const c of Object.values(JSON.parse(files[`open/${top}.json`]).modules[top].cells)) if (/RAM|LUT|SDP|SP|DP/.test(c.type)) cells[c.type] = (cells[c.type] || 0) + 1;
  return { cells, warnings: log.filter(l => /WARNING|ERROR/.test(l)) };
}
const has = (cells, re) => Object.keys(cells).some(k => re.test(k));
const luts = cells => Object.entries(cells).filter(([k]) => /^LUT/.test(k)).reduce((n, [, v]) => n + v, 0);

test('the Spartan-3E: a ROM "block" in a block RAM, "distributed" in LUTs (no block RAM); a RAM "distributed" in LUT RAM, "block" in a block RAM; no warnings', { timeout: 300000 }, async () => {
  const romBlock = await synth(rom('block')), romDist = await synth(rom('distributed'));
  assert.deepEqual([romBlock.cells.RAMB16_S36, romBlock.warnings], [1, []]);
  assert.deepEqual([has(romDist.cells, /^RAMB/), romDist.warnings], [false, []]);
  assert.ok(luts(romDist.cells) > 500, JSON.stringify(romDist.cells));
  const ramDist = await synth(ram('distributed')), ramBlock = await synth(ram('block'));
  assert.deepEqual([ramDist.cells.RAM64X1S, has(ramDist.cells, /^RAMB/), ramDist.warnings], [32, false, []]);
  assert.deepEqual([ramBlock.cells.RAMB16_S9, ramBlock.warnings], [1, []]);
});

test('a style the device cannot build: left out, said: distributed RAM on the iCE40 (no mapping) and on the GW5A (none in its flow), a block RAM read with no clock; the GW1N\'s LUT RAM', { timeout: 300000 }, async () => {
  const said = (name, style, why) => `WARNING:Synthesis - the memory ${name}: its ${style} cannot be built on this device (${why}): synthesized as Yosys chooses`;
  const ice = await synth(ram('distributed'), 'ice40');
  assert.deepEqual([ice.cells.SB_RAM40_4K, ice.warnings], [1, [said('mem', 'ram_style "distributed"', 'Yosys finds no mapping for it')]]);
  const gw5a = await synth(ram('distributed'), 'gowin');
  assert.deepEqual([has(gw5a.cells, /^RAM16/), gw5a.warnings], [false, [said('mem', 'ram_style "distributed"', 'no distributed RAM')]]);
  const gw1n = await synth(ram('distributed'), 'gw1n');
  assert.deepEqual([gw1n.cells.RAM16SDP4, gw1n.warnings], [32, []]);
  const async = await synth([{ path: 'a.v', lang: 'verilog', text: 'module a(input clk, input we, input [3:0] wa, input [3:0] ra, input [7:0] d, output [7:0] q);\n  (* ram_style = "block" *) reg [7:0] mem [0:15];\n  always @(posedge clk) if (we) mem[wa] <= d;\n  assign q = mem[ra];\nendmodule\n' }, 'a']);
  assert.deepEqual([async.cells.RAM16X1D, async.warnings], [8, [said('mem', 'ram_style "block"', 'Yosys finds no mapping for it')]]);
});

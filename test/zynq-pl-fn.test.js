// A function of a Zynq's PS program in the PL's top (#9246, step 2: core/zynq-pl-top.js's `fn`, core/zynq-pl-slaves.js): the
// module Silinx HLS makes of it on M_AXI_GP0, alone or beside a register map's slave, told apart by the address. The top in
// VHDL and in Verilog compiled, elaborated and simulated with the generated modules against a stand-in of the PS7, whose
// accesses are AXI3 handshakes: one at a time, and queued (the next address given before the last response is taken, a write
// and a read at the same time, the responses taken late): each response the slave's that was asked, with its ID, in order. The
// expected values are computed here. Then built by the Silinx toolchain for the Zybo Z7. No error and no warning in each.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { zynqPlTop, GP0 } from '../core/zynq-pl-top.js';
import { moveToPl } from '../core/zynq-partition.js';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { otherPs7Ports } from './ps7-standin.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-pl-fn-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;

const LANGS = ['vhdl', 'verilog'], ext = (l) => (l === 'vhdl' ? 'vhd' : 'v');
const PROGRAM = `#include <stdint.h>
uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }
int main(void) { return gcd(48, 36); }
`;
const moved = Object.fromEntries(LANGS.map((lang) => [lang, moveToPl(PROGRAM, 'gcd', { lang })]));
// (a smaller one of the same name for the toolchain's build: 8 bits, no divider)
const SMALL = 'unsigned char gcd(unsigned char a, unsigned char b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }\nint main(void) { return gcd(48, 36); }\n';
const fnOf = (r) => ({ name: r.gen.top, aw: r.gen.axi.lite[0].aw, base: r.base });
const MAP = normalizeRegmap({ name: 'led_regs', bus: 'axi', registers: [{ name: 'level', addr: 0, width: 4, access: 'rw', reset: 0 }, { name: 'twice', addr: 4, width: 5, access: 'ro' }] });
const MODULE = { name: 'leds', ports: [{ name: 'level', dir: 'in', width: 4 }, { name: 'twice', dir: 'out', width: 5 }, { name: 'led', dir: 'out', width: 4 }] };
const ALONE = { name: 'leds', ports: [{ name: 'sw', dir: 'in', width: 4 }, { name: 'led', dir: 'out', width: 4 }] };
const SRC = {
  vhdl: (m) => `library IEEE;\nuse IEEE.STD_LOGIC_1164.ALL;\n\nentity leds is\n    Port ( ${m ? 'level' : 'sw'} : in  STD_LOGIC_VECTOR (3 downto 0);\n${m ? '           twice : out STD_LOGIC_VECTOR (4 downto 0);\n' : ''}           led : out STD_LOGIC_VECTOR (3 downto 0));\nend leds;\n
architecture rtl of leds is\nbegin\n    led <= ${m ? 'level' : 'sw'};\n${m ? '    twice <= level & \'0\';\n' : ''}end rtl;\n`,
  verilog: (m) => `module leds (\n    input  wire [3:0] ${m ? 'level' : 'sw'},\n${m ? '    output wire [4:0] twice,\n' : ''}    output wire [3:0] led\n);\n    assign led = ${m ? 'level' : 'sw'};\n${m ? '    assign twice = {level, 1\'b0};\n' : ''}endmodule\n`,
};

test('#9246 what cannot be in the top with a function of the program: said', () => {
  const fn = fnOf(moved.vhdl);
  const errors = (over, module = MODULE, map = MAP) => zynqPlTop({ module, map, fn: { ...fn, ...over } }).errors;
  assert.deepEqual(fn, { name: 'gcd', aw: 6, base: 0x43C10000 });
  assert.deepEqual([errors({}), errors({}, ALONE, null)], [[], []]);
  assert.deepEqual(errors({ base: MAP.base }), ['the function gcd\'s window, 0x43C00000, is the register map led_regs\'s']);
  for (const base of [0x43C10010, 0x3FFFF000, 0x80000000, undefined]) assert.deepEqual(errors({ base }), ['the function gcd\'s window is not a 4 KB page of M_AXI_GP0\'s 0x40000000 to 0x7FFFFFFF']);
  assert.deepEqual(errors({ aw: 13 }), ['the function gcd\'s registers have an address of 13 bits: 5 to 12 fit its 4 KB window']);
  assert.deepEqual(errors({ name: 'LEDS' }), ['the function LEDS in the PL makes a module LEDS, the name of the device\'s own: rename one of them']);
  assert.deepEqual(errors({ name: 'led_regs' }), ['the function led_regs in the PL makes a module led_regs, the register map\'s name: rename one of them']);
  assert.deepEqual(errors({}, { ...ALONE, name: 'gcd_core' }, null), ['the function gcd in the PL makes a module gcd_core, the name of the device\'s own: rename one of them']);
  assert.deepEqual(zynqPlTop({ module: ALONE }).errors, ['leds has no PS–PL register map and no EMIO line: its PL needs no top of Silinx\'s']);
});

// ---- the PS7's stand-in: queues of writes and of reads on M_AXI_GP0, each channel on its own; `late` clocks before a response is taken
const OWN = new Set(['FCLKCLK', 'FCLKRESETN', ...GP0.map(([s]) => `MAXIGP0${s}`)]);
function standin(lang, writes, reads, { late = 0 } = {}) {
  const N = writes.length, M = reads.length;
  const hs = (v, r) => [`      @(posedge FCLKCLK[0]); while (!(${v} && ${r})) @(posedge FCLKCLK[0]);`, '      @(negedge FCLKCLK[0]);'];
  return ['`timescale 1ns/1ps', 'module BUFG (input I, output O); assign O = I; endmodule',
    `module PS7 (output reg [3:0] FCLKCLK = 0, output reg [3:0] FCLKRESETN = 0, ${[...GP0.map(([s, d, w]) => `${d === 'out' ? 'output reg' : 'input'} ${w === 1 ? '' : `[${w - 1}:0] `}MAXIGP0${s}${d === 'out' ? ' = 0' : ''}`), ...otherPs7Ports(OWN, lang)].join(', ')});`,
    `  reg [31:0] wa [0:${N - 1}], wd [0:${N - 1}], ra [0:${Math.max(M, 1) - 1}]; integer i, j, k, m, n; reg up = 0; integer done = 0;`,
    '  always #5 FCLKCLK[0] = ~FCLKCLK[0];',
    '  initial begin', ...writes.map(([a, d], q) => `    wa[${q}] = 32'd${a}; wd[${q}] = 32'd${d};`), ...reads.map((a, q) => `    ra[${q}] = 32'd${a};`),
    '    repeat (4) @(negedge FCLKCLK[0]); FCLKRESETN = 4\'hf; @(negedge FCLKCLK[0]); up = 1;', '  end',
    `  initial begin @(posedge up); for (i = 0; i < ${N}; i = i + 1) begin MAXIGP0AWADDR = wa[i]; MAXIGP0AWID = 12'h100 + i; MAXIGP0AWVALID = 1;`, ...hs('MAXIGP0AWVALID', 'MAXIGP0AWREADY'), '    end MAXIGP0AWVALID = 0; end',
    `  initial begin MAXIGP0WSTRB = 4'hf; @(posedge up); for (j = 0; j < ${N}; j = j + 1) begin MAXIGP0WDATA = wd[j]; MAXIGP0WVALID = 1;`, ...hs('MAXIGP0WVALID', 'MAXIGP0WREADY'), '    end MAXIGP0WVALID = 0; end',
    `  initial begin @(posedge up); for (k = 0; k < ${N}; k = k + 1) begin while (!MAXIGP0BVALID) @(negedge FCLKCLK[0]); repeat (${late}) @(negedge FCLKCLK[0]); MAXIGP0BREADY = 1;`,
    '      $display("w %h %b", MAXIGP0BID, MAXIGP0BRESP); @(negedge FCLKCLK[0]); MAXIGP0BREADY = 0;', '    end done = done + 1; end',
    `  initial begin @(posedge up); repeat (${M ? 120 : 0}) @(negedge FCLKCLK[0]); for (m = 0; m < ${M}; m = m + 1) begin MAXIGP0ARADDR = ra[m]; MAXIGP0ARID = 12'h200 + m; MAXIGP0ARVALID = 1;`, ...hs('MAXIGP0ARVALID', 'MAXIGP0ARREADY'), '    end MAXIGP0ARVALID = 0; end',
    `  initial begin @(posedge up); for (n = 0; n < ${M}; n = n + 1) begin while (!MAXIGP0RVALID) @(negedge FCLKCLK[0]); repeat (${late}) @(negedge FCLKCLK[0]); MAXIGP0RREADY = 1;`,
    '      $display("r %h %b %b %0d", MAXIGP0RID, MAXIGP0RLAST, MAXIGP0RRESP, MAXIGP0RDATA); @(negedge FCLKCLK[0]); MAXIGP0RREADY = 0;', '    end done = done + 1; end',
    '  always @(posedge FCLKCLK[0]) if (done == 2) $finish;', 'endmodule', ''].join('\n');
}
const VCOMP = { path: 'vcomponents.vhd', text: 'package VCOMPONENTS is\nend VCOMPONENTS;\n' };
const topOf = (lang, map, f = moved[lang]) => zynqPlTop({ module: map ? MODULE : ALONE, map, fn: fnOf(f), lang, fixedIo: false });
function filesOf(lang, map, f = moved[lang]) {
  const t = topOf(lang, map, f);
  assert.deepEqual(t.errors, []);
  const s = map && generateRegmap(map, { lang });
  return [...(s ? [{ path: s.file, text: s.code }] : []), { path: `gcd.${ext(lang)}`, text: f.gen.hdl }, { path: `leds.${ext(lang)}`, text: SRC[lang](!!map) }, { path: t.file, text: t.code }];
}
/** The top run with the PS7's queues: { w: the writes' responses, r: the reads' }. */
function ran(lang, map, writes, reads, opt) {
  const files = [VCOMP, ...filesOf(lang, map), { path: 'standin.v', text: standin(lang, writes, reads, opt) }];
  const lib = compile(files), d = elaborate(lib, 'leds_zynq');
  assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), [], lang);
  const tb = `\`timescale 1ns/1ps\nmodule tb; wire [3:0] led; leds_zynq dut (${map ? '' : '.sw(4\'d5), '}.led(led)); endmodule\n`;
  const r = simulate([...files, { path: 'tb.v', text: tb }], 'tb', { until: 1e8 });
  assert.deepEqual(r.errors, [], lang);
  const log = r.sim.log.map((l) => l.text);
  assert.match(log.pop(), /^simulation finished/, 'every response came');
  return { w: log.filter((l) => l.startsWith('w ')), r: log.filter((l) => l.startsWith('r ')) };
}
const F = 0x43C10000, G = MAP.base;
const wrote = (n) => Array.from({ length: n }, (_, i) => `w ${(0x100 + i).toString(16)} 00`);
const read = (vs) => vs.map((v, i) => `r ${(0x200 + i).toString(16)} 1 00 ${v}`);

for (const lang of LANGS) {
  const L = lang === 'vhdl' ? 'VHDL' : 'Verilog';
  test(`#9246 the top with a function alone in ${L}: its arguments written, started, its result read; no error, no warning`, () => {
    const t = topOf(lang, null);
    assert.match(t.code, /its M_AXI_GP0 bridged to the registers of its program's\n(--|\/\/) function gcd \(Silinx HLS\), at 0x43C10000, and the module\. Generated \(edit gcd's C and the module, not this file\)/);
    assert.doesNotMatch(t.code, /gp0_map|gp0_fn/);
    for (const late of [0, 3]) {
      const x = ran(lang, null, [[F + 0x18, 48], [F + 0x20, 36], [F, 1]], [F, F + 0x10, F + 0x18, F], { late });
      // (ap_done and ap_ready with ap_idle, read once: cleared by the read, ap_idle left)
      assert.deepEqual(x, { w: wrote(3), r: read([14, 12, 48, 4]) });
    }
  });

  test(`#9246 the top with a register map and a function in ${L}: each access its own slave's, queued, the responses taken at once or late; no error, no warning`, () => {
    for (const late of [0, 1, 4]) {
      const x = ran(lang, MAP, [[G, 9], [F + 0x18, 1071], [F + 0x20, 462], [G, 6], [F, 1], [G, 11]],
        [G, F + 0x10, G + 4, F + 0x18, F + 0x20, G + 4, G, F], { late });
      assert.deepEqual(x, { w: wrote(6), r: read([11, 21, 22, 1071, 462, 22, 11, 14]) }, `${late} clocks late`);
    }
    // (an address of neither window: the map's slave's, as with no function)
    assert.deepEqual(ran(lang, MAP, [[0x40000000, 7]], [G, 0x40000004]), { w: wrote(1), r: read([7, 14]) });
  });

  test(`#9246 the top with a register map and a function built by the Silinx toolchain in ${L}, for the Zybo Z7: no error, no warning; its bitstream`, { timeout: 600000 }, async () => {
    const name = `fn_${lang}`;
    await call('new_project', { name, board: 'zybo-z7' });
    const small = moveToPl(SMALL, 'gcd', { lang });
    assert.deepEqual(small.errors, []);
    for (const f of filesOf(lang, MAP, small)) assert.equal((await call('write_file', { project: name, path: `zybo-z7/src/${f.path}`, text: f.text })).isError, false);
    assert.equal((await call('set_top', { project: name, top: 'leds_zynq', update_constraints: true })).isError, false);
    const xdc = ['M14', 'M15', 'G14', 'D18'].map((pin, i) => `set_property -dict { PACKAGE_PIN ${pin} IOSTANDARD LVCMOS33 } [get_ports {led[${i}]}]`).join('\n');
    const files = (await P.fileTree(name)).filter((f) => f.endsWith('.xdc'));
    assert.equal(files.length, 1);
    assert.equal((await call('write_file', { project: name, path: files[0], text: `${xdc}\n` })).isError, false);
    const r = await call('run_process', { project: name, process: 'bitstream', toolchain: 'silinx' });
    assert.equal(r.isError, false, r.content[0].text);
    assert.deepEqual([r.structuredContent.errors, r.structuredContent.warnings], [[], []]);
    assert.ok(fs.existsSync(path.join(P.projectDir(name), 'build/leds_zynq.bit')), 'its bitstream');
  });
}

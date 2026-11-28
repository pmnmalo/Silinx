// A Zynq node's PL top (#4688, part 2; core/zynq-pl-top.js): the PS7, its M_AXI_GP0 bridged to the register map's AXI4-Lite
// slave (core/regmap-axi.js), the student's module (its registers' ports wired, its clk FCLK_CLK0, its other ports the
// board's). Its wiring checked (a register with no port, the wrong direction or width, said); the top in VHDL and in
// Verilog compiled, elaborated and simulated with the slave and a module, against a stand-in of the PS7 (its MAXIGP0
// signals driven as the A9's word accesses are: AXI3 single beats with their IDs; FCLK_CLK0 and its reset) and of the
// BIBUF and the BUFG: written, the module's count read back, each response's ID the request's, RLAST high, OKAY.
// Vivado's build of the top with the real PS7 is a board check of its own (#4688's part 2 issue).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zynqPlTop, plTopWiring, GP0 } from '../core/zynq-pl-top.js';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { PS7_PORTS } from '../packages/silinx-hdl/src/unisim-ps7-ports.js';
import { ps7Ports, installedCellsXtra } from '../scripts/ps7-ports.mjs';
import { otherPs7Ports } from './ps7-standin.mjs';

const MAP = normalizeRegmap({ name: 'cnt_regs', bus: 'axi', registers: [{ name: 'enable', addr: 0, width: 1, access: 'rw', reset: 0 },
  { name: 'count', addr: 4, width: 16, access: 'ro' }, { name: 'clear', addr: 8, width: 1, access: 'wo', strobe: true }] });
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'enable', dir: 'in', width: 1 }, { name: 'clear', dir: 'in', width: 1 }, { name: 'clear_wr', dir: 'in', width: 1 },
  { name: 'count', dir: 'out', width: 16 }, { name: 'led', dir: 'out', width: 4 }];
const MODULE = { name: 'counter', ports: PORTS };
// the student's module: a counter, enabled, cleared by the strobe; its four high bits on the LEDs
const COUNTER = { vhdl: `library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity counter is
    Port ( clk      : in  STD_LOGIC;
           enable   : in  STD_LOGIC;
           clear    : in  STD_LOGIC;
           clear_wr : in  STD_LOGIC;
           count    : out STD_LOGIC_VECTOR (15 downto 0);
           led      : out STD_LOGIC_VECTOR (3 downto 0));
end counter;

architecture rtl of counter is
    signal c : unsigned (15 downto 0) := (others => '0');
begin
    process (clk)
    begin
        if rising_edge(clk) then
            if clear_wr = '1' and clear = '1' then
                c <= (others => '0');
            elsif enable = '1' then
                c <= c + 1;
            end if;
        end if;
    end process;
    count <= std_logic_vector(c);
    led <= std_logic_vector(c(15 downto 12));
end rtl;
`, verilog: `module counter (
    input  wire        clk,
    input  wire        enable,
    input  wire        clear,
    input  wire        clear_wr,
    output wire [15:0] count,
    output wire [3:0]  led
);
    reg [15:0] c = 16'd0;
    always @(posedge clk)
        if (clear_wr && clear) c <= 16'd0;
        else if (enable) c <= c + 16'd1;
    assign count = c;
    assign led = c[15:12];
endmodule
` };

test('#4688 the PL top\'s wiring: the registers to the module\'s ports, its clk FCLK_CLK0, the others the board\'s; what does not meet, said', () => {
  const w = plTopWiring(MODULE, MAP);
  assert.deepEqual([w.slave, w.fclk, w.board.map((p) => p.name), w.errors], [[['enable', 'enable'], ['count', 'count'], ['clear', 'clear'], ['clear_wr', 'clear_wr']], 'clk', ['led'], []]);
  // (clk on a board's pin: the board's)
  assert.deepEqual(plTopWiring(MODULE, MAP, { clk: 'K17' }).board.map((p) => p.name), ['clk', 'led']);
  const bad = (ports) => zynqPlTop({ module: { name: 'counter', ports }, map: MAP }).errors;
  assert.deepEqual(bad(PORTS.filter((p) => p.name !== 'count')), ['the module counter has no port count for the register map cnt_regs\'s count']);
  assert.deepEqual(bad(PORTS.map((p) => (p.name === 'enable' ? { ...p, dir: 'out' } : p))), ['counter\'s enable is an output: the register map cnt_regs\'s enable is written by the PS, an input of the module']);
  assert.deepEqual(bad(PORTS.map((p) => (p.name === 'count' ? { ...p, width: 8 } : p))), ['counter\'s count is 8 bit(s), the register map cnt_regs\'s count 16']);
  assert.deepEqual(bad(PORTS.filter((p) => p.name !== 'clear_wr')), ['the module counter has no port clear_wr for the register map cnt_regs\'s clear\'s strobe']);
  assert.deepEqual(zynqPlTop({ module: MODULE, map: { ...MAP, bus: 'spi' } }).errors, ['the register map cnt_regs is not on AXI4-Lite: its bus is spi']);
  const t = zynqPlTop({ module: MODULE, map: MAP, lang: 'verilog' });
  assert.deepEqual([t.top, t.file, t.errors], ['counter_zynq', 'counter_zynq.v', []]);
  assert.equal(zynqPlTop({ module: MODULE, map: MAP }).file, 'counter_zynq.vhd');
});

// the stand-ins: the PS7 (FCLK_CLK0 at 100 MHz, its reset released; the A9's word accesses on M_AXI_GP0), BIBUF, BUFG
// (the VHDL top's `use UNISIM.VCOMPONENTS.ALL`: the package, empty as Silinx's own; its components the stand-ins below)
const VCOMP = { path: 'vcomponents.vhd', text: 'package VCOMPONENTS is\nend VCOMPONENTS;\n' };
// (every other port of the PS7's for the Verilog top, which connects them all, #6044: test/ps7-standin.mjs)
const STANDIN_OWN = new Set(['MIO', 'PSCLK', 'PSPORB', 'PSSRSTB', 'DDRA', 'DDRBA', 'DDRCASB', 'DDRCKE', 'DDRCKN', 'DDRCKP', 'DDRCSB', 'DDRDM', 'DDRDQ', 'DDRDQSN', 'DDRDQSP',
  'DDRDRSTB', 'DDRODT', 'DDRRASB', 'DDRVRN', 'DDRVRP', 'DDRWEB', 'FCLKCLK', 'FCLKRESETN', ...GP0.map(([s]) => `MAXIGP0${s}`)]);
const standins = (lang) => ['`timescale 1ns/1ps',
  'module BIBUF (inout IO, inout PAD); endmodule', 'module BUFG (input I, output O); assign O = I; endmodule',
  `module PS7 (inout [53:0] MIO, inout PSCLK, inout PSPORB, inout PSSRSTB, inout [14:0] DDRA, inout [2:0] DDRBA, inout DDRCASB, inout DDRCKE, inout DDRCKN, inout DDRCKP, inout DDRCSB,
  inout [3:0] DDRDM, inout [31:0] DDRDQ, inout [3:0] DDRDQSN, inout [3:0] DDRDQSP, inout DDRDRSTB, inout DDRODT, inout DDRRASB, inout DDRVRN, inout DDRVRP, inout DDRWEB,
  output reg [3:0] FCLKCLK = 0, output reg [3:0] FCLKRESETN = 0,
  ${[...GP0.map(([s, d, wd]) => `${d === 'out' ? 'output reg' : 'input'} ${wd === 1 ? '' : `[${wd - 1}:0] `}MAXIGP0${s}${d === 'out' ? ' = 0' : ''}`),
    ...otherPs7Ports(STANDIN_OWN, lang)].join(', ')});`,
  '  always #5 FCLKCLK[0] = ~FCLKCLK[0];',
  '  task wr(input [31:0] a, input [31:0] d, input [11:0] id); begin',
  '    @(negedge FCLKCLK[0]); MAXIGP0AWADDR = a; MAXIGP0AWID = id; MAXIGP0AWVALID = 1; MAXIGP0WDATA = d; MAXIGP0WSTRB = 4\'hf; MAXIGP0WVALID = 1;',
  '    @(posedge FCLKCLK[0]); while (!(MAXIGP0AWREADY && MAXIGP0WREADY)) @(posedge FCLKCLK[0]);',
  '    @(negedge FCLKCLK[0]); MAXIGP0AWVALID = 0; MAXIGP0WVALID = 0; MAXIGP0BREADY = 1;',
  '    while (!MAXIGP0BVALID) @(negedge FCLKCLK[0]);', '    $display("write %h: BID %h BRESP %b", a, MAXIGP0BID, MAXIGP0BRESP);', '    @(negedge FCLKCLK[0]); MAXIGP0BREADY = 0;', '  end endtask',
  '  task rd(input [31:0] a, input [11:0] id, output [31:0] v); begin',
  '    @(negedge FCLKCLK[0]); MAXIGP0ARADDR = a; MAXIGP0ARID = id; MAXIGP0ARVALID = 1;', '    @(posedge FCLKCLK[0]); while (!MAXIGP0ARREADY) @(posedge FCLKCLK[0]);',
  '    @(negedge FCLKCLK[0]); MAXIGP0ARVALID = 0; MAXIGP0RREADY = 1;', '    while (!MAXIGP0RVALID) @(negedge FCLKCLK[0]);',
  '    v = MAXIGP0RDATA; $display("read %h: RID %h RLAST %b RRESP %b", a, MAXIGP0RID, MAXIGP0RLAST, MAXIGP0RRESP);', '    @(negedge FCLKCLK[0]); MAXIGP0RREADY = 0;', '  end endtask',
  '  reg [31:0] v1, v2;',
  '  initial begin',
  '    repeat (4) @(negedge FCLKCLK[0]); FCLKRESETN = 4\'hf;',
  '    wr(32\'h43c00000, 1, 12\'h0a1);',   // (enable)
  '    repeat (20) @(negedge FCLKCLK[0]);',
  '    rd(32\'h43c00004, 12\'h0b2, v1);',
  '    wr(32\'h43c00000, 0, 12\'h0a3);', '    rd(32\'h43c00004, 12\'h0b4, v2);', '    wr(32\'h43c00008, 1, 12\'h0a5);',   // (stopped, read, cleared)
  '    rd(32\'h43c00004, 12\'h0b6, v1);',
  '    $display("count %0d then %0d (counting: %b); after clear %0d", v2 - 0, v2, v2 > 20, v1);', '    $finish;', '  end', 'endmodule', ''].join('\n');
const STANDINS = { vhdl: standins('vhdl'), verilog: standins('verilog') };

test('#4688 the PL top in VHDL and in Verilog: compiled and elaborated, no error nor warning; simulated against the PS7\'s stand-in: written, the count read back, each ID given back', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const t = zynqPlTop({ module: MODULE, map: MAP, lang });
    const slave = generateRegmap(MAP, { lang });
    const files = [{ path: slave.file, text: slave.code }, { path: `counter.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: COUNTER[lang] }, { path: t.file, text: t.code }];
    const lib = compile([VCOMP, ...files, { path: 'standins.v', text: STANDINS[lang] }]);
    const d = elaborate(lib, 'counter_zynq');
    // (no error and no warning, the compiler's and the elaboration's; the lint left out: the PS7's stand-in drives nothing it
    // knows of, so its nets would look sourceless; Vivado's build with the real PS7 is the board check's)
    assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), [], lang);
    const r = simulate([VCOMP, ...files, { path: 'standins.v', text: STANDINS[lang] }, { path: 'tb.v', text: '`timescale 1ns/1ps\nmodule tb; wire [53:0] mio; wire [3:0] led; counter_zynq dut (.FIXED_IO_mio(mio), .led(led)); endmodule\n' }],
      'tb', { until: 1e7 });
    assert.deepEqual(r.errors, [], lang);
    const log = r.sim.log.map((l) => l.text);
    assert.match(log.pop(), /^simulation finished \(\$finish\) at \d+ [nu]s$/);
    const counted = log.find((l) => l.startsWith('count ')).match(/^count \d+ then (\d+) \(counting: 1\); after clear (\d+)$/);
    assert.ok(counted, log.join('\n'));
    assert.deepEqual(log.filter((l) => !l.startsWith('count ')), ['write 43c00000: BID 0a1 BRESP 00', 'read 43c00004: RID 0b2 RLAST 1 RRESP 00', 'write 43c00000: BID 0a3 BRESP 00',
      'read 43c00004: RID 0b4 RLAST 1 RRESP 00', 'write 43c00008: BID 0a5 BRESP 00', 'read 43c00004: RID 0b6 RLAST 1 RRESP 00'], lang);
    assert.equal(Number(counted[2]), 0, `${lang}: cleared`);
  }
});

test('#4688 the PL top for the Silinx toolchain (fixedIo false): no fixed IO, no BIBUF, the PS7\'s MIO and DDR left unconnected; still simulated the same', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const t = zynqPlTop({ module: MODULE, map: MAP, lang, fixedIo: false });
    assert.doesNotMatch(t.code, /FIXED_IO_|DDR_|BIBUF/, lang);
    // (the PS7's MIO: left out of the VHDL top's component; on a wire of its own in the Verilog top, which connects every port, #6044)
    if (lang === 'vhdl') assert.doesNotMatch(t.code, /\bMIO\b/);
    else assert.match(t.code, /^        \.MIO\(ps7_nc_mio\),$/m);
    assert.match(t.code, lang === 'vhdl' ? /MAXIGP0AWADDR => gp0_awaddr/ : /\.MAXIGP0AWADDR\(gp0_awaddr\)/);
    const slave = generateRegmap(MAP, { lang });
    const r = simulate([VCOMP, { path: slave.file, text: slave.code }, { path: `counter.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: COUNTER[lang] }, { path: t.file, text: t.code },
      { path: 'standins.v', text: STANDINS[lang] }, { path: 'tb.v', text: '`timescale 1ns/1ps\nmodule tb; wire [3:0] led; counter_zynq dut (.led(led)); endmodule\n' }], 'tb', { until: 1e7 });
    assert.deepEqual(r.errors, [], lang);
    assert.deepEqual(r.sim.log.map((l) => l.text).filter((l) => /^(write|read) /.test(l)).map((l) => l.split(':')[1].trim().split(' ')[1]), ['0a1', '0b2', '0a3', '0b4', '0a5', '0b6'], lang);
  }
});

// the PS7's ports as the Verilog top connects them: { name: its net or constant }
const ps7Connections = (code) => Object.fromEntries([...code.slice(code.indexOf('    PS7 ps7_i (')).split('\n    );')[0].matchAll(/^        \.(\w+)\((.*?)\),?$/gm)].map((m) => [m[1], m[2]]));

test('#6044 the PS7\'s ports: its 620 of Yosys\'s cells_xtra.v (325 inputs, 274 outputs, 21 inouts), the table the installed Yosys\'s', () => {
  const count = (d) => PS7_PORTS.filter(([, x]) => x === d).length;
  assert.deepEqual([PS7_PORTS.length, count('in'), count('out'), count('inout')], [620, 325, 274, 21]);
  assert.deepEqual(new Set(PS7_PORTS.map(([n]) => n)).size, 620);
  for (const [n, d, w] of [['MIO', 'inout', 54], ['FCLKCLK', 'out', 4], ['FCLKRESETN', 'out', 4], ['MAXIGP0RDATA', 'in', 32], ['MAXIGP0ARADDR', 'out', 32], ['IRQF2P', 'in', 20], ['EMIOGPIOO', 'out', 64]])
    assert.deepEqual(PS7_PORTS.find(([x]) => x === n), [n, d, w]);
  assert.deepEqual(ps7Ports(installedCellsXtra()), PS7_PORTS);
});

for (const fixedIo of [true, false]) {
  test(`#6044 the Verilog top${fixedIo ? '' : ' for the Silinx toolchain (no fixed IO)'}: every PS7 port connected once; those it does not use, the inputs tied low, the outputs and inouts on wires of their own; the VHDL top's component only those it uses`, () => {
    const t = zynqPlTop({ module: MODULE, map: MAP, lang: 'verilog', fixedIo });
    const c = ps7Connections(t.code);
    assert.deepEqual(Object.keys(c).sort(), PS7_PORTS.map(([n]) => n).sort());
    const used = new Set(['FCLKCLK', 'FCLKRESETN', ...GP0.map(([s]) => `MAXIGP0${s}`), ...(fixedIo ? ['MIO', 'PSCLK', 'PSPORB', 'PSSRSTB', 'DDRA', 'DDRBA', 'DDRCASB', 'DDRCKE',
      'DDRCKN', 'DDRCKP', 'DDRCSB', 'DDRDM', 'DDRDQ', 'DDRDQSN', 'DDRDQSP', 'DDRDRSTB', 'DDRODT', 'DDRRASB', 'DDRVRN', 'DDRVRP', 'DDRWEB'] : [])]);
    for (const [n, d, w] of PS7_PORTS) {
      if (used.has(n)) { assert.doesNotMatch(c[n], /^ps7_nc_|1'b0/, n); continue; }
      if (d === 'in') assert.equal(c[n], w === 1 ? '1\'b0' : `{${w}{1'b0}}`, n);
      else {
        assert.equal(c[n], `ps7_nc_${n.toLowerCase()}`, n);
        assert.match(t.code, new RegExp(`^    wire ${w === 1 ? '' : `\\[${w - 1}:0\\]`}\\s*ps7_nc_${n.toLowerCase()};$`, 'm'), n);
      }
    }
    assert.equal(Object.values(c).filter((v) => /1'b0/.test(v)).length, PS7_PORTS.filter(([n, d]) => d === 'in' && !used.has(n)).length);
    // (the VHDL top: its component and its port map the ports it uses alone, as before)
    const v = zynqPlTop({ module: MODULE, map: MAP, lang: 'vhdl', fixedIo }).code;
    assert.equal([...v.slice(v.indexOf('ps7_i : PS7')).split(');')[0].matchAll(/^\s+(\w+) =>/gm)].length, used.size);
  });
}

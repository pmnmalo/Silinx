// A module's port renamed where the project names it outside its drawing (#7644): its instances' named associations in
// the HDL sources (core/port-rename-hdl.js renamePortInSource: VHDL's port maps, any letter case, an architecture and a
// generic map before them, a component declaration's ports; Verilog's .port(sig), a parameter list and an instance array
// before them; positional instances, other modules' instances, comments and strings left alone; an instance by .* said),
// and its net in a device's constraints, each format's own syntax (core/rename-signal-project.js renameNetInConstraints:
// UCF, XDC, SDC, PCF, LPF, CST; a bus's bits; comment lines and longer names left alone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renamePortInSource } from '../core/port-rename-hdl.js';
import { renameNetInConstraints } from '../core/rename-signal-project.js';
import { compile, elaborate } from '../core/compile.js';

const LOCK_VHD = `library ieee; use ieee.std_logic_1164.all;
entity lock is port (clk, enter : in std_logic; pos : out std_logic_vector(1 downto 0)); end lock;
architecture rtl of lock is begin pos <= enter & enter; end rtl;
`;
const LOCK_V = 'module lock (input clk, input enter, output [1:0] pos); assign pos = {enter, enter}; endmodule\n';

test('#7644 VHDL: a port map\'s and a component\'s named port renamed, in any letter case; positional, other modules\', comments and strings left', () => {
  const text = `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, b : in std_logic; p, q : out std_logic_vector(1 downto 0)); end top;
architecture a of top is
  component lock port (clk, Enter : in std_logic; pos : out std_logic_vector(1 downto 0)); end component;
  signal enter : std_logic; -- enter => a comment
  constant s : string := "enter => text";
begin
  enter <= b;
  u1 : lock port map (clk => clk, enter => enter, pos => p);
  u2 : entity work.lock(rtl) port map (clk => clk, ENTER => b, pos => q);
  u4 : lock port map (clk, enter, open);
end a;
`;
  const r = renamePortInSource(text, 'vhdl', 'lock', 'enter', 'press');
  assert.equal(r.count, 3);
  assert.equal(r.wildcards, 0);
  assert.equal(r.text, text.replace('clk, Enter :', 'clk, press :').replace('enter => enter', 'press => enter').replace('ENTER => b', 'press => b'));
  // (the renamed sources compile and elaborate with the renamed module, as before with the old one)
  const diags = (t, l) => { const lib = compile([{ path: 'lock.vhd', lang: 'vhdl', text: l }, { path: 'top.vhd', lang: 'vhdl', text: t }]); return [...lib.errors, ...elaborate(lib, 'top').diags].map((d) => d.message); };
  assert.deepEqual(diags(text, LOCK_VHD), []);
  assert.deepEqual(diags(r.text, LOCK_VHD.replaceAll('enter', 'press')), []);
  // (another module's instance and a port of another name: nothing)
  assert.deepEqual(renamePortInSource(text, 'vhdl', 'other', 'enter', 'press'), { text, count: 0, wildcards: 0 });
  assert.equal(renamePortInSource(text, 'vhdl', 'lock', 'ent', 'x').count, 0);
});

test('#7644 Verilog: .port(sig) renamed in the module\'s instances (parameters, an array); positional, other modules\', comments left; .* said', () => {
  const text = `module top (input clk, input b, output [1:0] p, output [1:0] q);
  wire enter = b; // .enter(z)
  lock u1 (.clk(clk), .enter(enter), .pos(p));
  lock u2 (.clk (clk), . enter (b), .pos(q));
  other u3 (.enter(b));
endmodule
module other (input enter); endmodule
`;
  const r = renamePortInSource(text, 'verilog', 'lock', 'enter', 'press');
  assert.equal(r.count, 2);
  assert.equal(r.text, text.replace('.enter(enter)', '.press(enter)').replace('. enter (b)', '. press (b)'));
  const diags = (t, l) => { const lib = compile([{ path: 'lock.v', lang: 'verilog', text: l }, { path: 'top.v', lang: 'verilog', text: t }]); return [...lib.errors, ...elaborate(lib, 'top').diags].map((d) => d.message); };
  assert.deepEqual(diags(text, LOCK_V), []);
  assert.deepEqual(diags(r.text, LOCK_V.replaceAll('enter', 'press')), []);
  const arr = 'module t; lock #(.N(2)) u2 [1:0] (.enter (e)); lock u4 (clk, enter, p); lock u5 (.*); endmodule';
  assert.deepEqual(renamePortInSource(arr, 'verilog', 'lock', 'enter', 'press'), { text: arr.replace('.enter (e)', '.press (e)'), count: 1, wildcards: 1 });
});

test('#7644 constraints: each format\'s own lines (UCF NET, XDC / SDC get_ports, PCF set_io, LPF LOCATE COMP / IOBUF PORT, CST IO_LOC / IO_PORT), a bus\'s bits, comments and longer names left', () => {
  const cases = {
    ucf: ['NET "enter" LOC = "P11";  # enter button\n# NET "enter" old\nNET "enter_x" LOC = "B2";\nnet enter IOSTANDARD = LVCMOS33;\nNET "clk" TNM_NET = "enter";\nNET "enter<1>" LOC = "C3";',
      'NET "press" LOC = "P11";  # enter button\n# NET "enter" old\nNET "enter_x" LOC = "B2";\nnet press IOSTANDARD = LVCMOS33;\nNET "clk" TNM_NET = "enter";\nNET "press<1>" LOC = "C3";', 3],
    xdc: ['set_property PACKAGE_PIN W19 [get_ports enter]\nset_property IOSTANDARD LVCMOS33 [get_ports {enter[0] enter2 enter}]\n# [get_ports enter]\nset_property PACKAGE_PIN U18 [get_ports enterx]',
      'set_property PACKAGE_PIN W19 [get_ports press]\nset_property IOSTANDARD LVCMOS33 [get_ports {press[0] enter2 press}]\n# [get_ports enter]\nset_property PACKAGE_PIN U18 [get_ports enterx]', 3],
    sdc: ['create_clock -period 10 [get_ports enter]', 'create_clock -period 10 [get_ports press]', 1],
    pcf: ['set_io enter 12\nset_io -nowarn enter[0] 13\nset_io enterx 14\n# set_io enter 1', 'set_io press 12\nset_io -nowarn press[0] 13\nset_io enterx 14\n# set_io enter 1', 2],
    lpf: ['LOCATE COMP "enter" SITE "A2";\nIOBUF PORT "enter" IO_TYPE=LVCMOS33;\nLOCATE COMP "enter[1]" SITE "B1";\nLOCATE COMP "entered" SITE "C1";',
      'LOCATE COMP "press" SITE "A2";\nIOBUF PORT "press" IO_TYPE=LVCMOS33;\nLOCATE COMP "press[1]" SITE "B1";\nLOCATE COMP "entered" SITE "C1";', 3],
    cst: ['IO_LOC "enter" 12;\nIO_PORT "enter" IO_TYPE=LVCMOS33;\nIO_LOC "enter[2]" 4;\nIO_LOC "enterx" 3;\n// IO_LOC "enter" 1;',
      'IO_LOC "press" 12;\nIO_PORT "press" IO_TYPE=LVCMOS33;\nIO_LOC "press[2]" 4;\nIO_LOC "enterx" 3;\n// IO_LOC "enter" 1;', 3],
  };
  for (const [ext, [text, want, n]] of Object.entries(cases)) assert.deepEqual(renameNetInConstraints(text, ext, 'enter', 'press'), { text: want, count: n }, ext);
});

test('#7694 constraints: the GateMate\'s CCF (NET / Pin_in / Pin_out / Pin_inout) and Quartus\'s QSF (-to, quoted or not) renamed too, a bus\'s bits, comments and longer names left', async () => {
  const cases = {
    ccf: ['Pin_in "enter" Loc = "IO_EB_B0" | PULLUP=true;\nNET "enter[1]" Loc = "IO_EB_B1";\npin_inout "enter" Loc = "IO_EB_B2";\nPin_out "enterx" Loc = "IO_EB_B3";\n# Pin_in "enter" Loc = "IO_EB_B4";',
      'Pin_in "press" Loc = "IO_EB_B0" | PULLUP=true;\nNET "press[1]" Loc = "IO_EB_B1";\npin_inout "press" Loc = "IO_EB_B2";\nPin_out "enterx" Loc = "IO_EB_B3";\n# Pin_in "enter" Loc = "IO_EB_B4";', 3],
    qsf: ['set_location_assignment PIN_A8 -to enter\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to "enter[0]"\nset_location_assignment PIN_B8 -to enterx\n# set_location_assignment PIN_C8 -to enter',
      'set_location_assignment PIN_A8 -to press\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to "press[0]"\nset_location_assignment PIN_B8 -to enterx\n# set_location_assignment PIN_C8 -to enter', 2],
  };
  for (const [ext, [text, want, n]] of Object.entries(cases)) assert.deepEqual(renameNetInConstraints(text, ext, 'enter', 'press'), { text: want, count: n }, ext);
  const { HAND_WRITTEN } = await import('../core/rename-signal-project.js');
  for (const f of ['a.ccf', 'a.qsf', 'a.ucf', 'a.cst', 'a.pdc']) assert.ok(HAND_WRITTEN.test(f), f);
  // (a format with no rule: nothing)
  assert.deepEqual(renameNetInConstraints('enter', 'txt', 'enter', 'press'), { text: 'enter', count: 0 });
});

test('#9212 constraints: the Lattice Nexus\'s PDC, its get_ports (braced or not) renamed, a bus\'s bits, comments and longer names left', () => {
  const text = 'ldc_set_location -site {L13} [get_ports {enter}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {enter[1]}]\n'
    + 'create_clock -name {enter} -period 83.333 [get_ports enter]\nldc_set_location -site {E17} [get_ports {enterx}]\n# ldc_set_location -site {F13} [get_ports {enter}]';
  assert.deepEqual(renameNetInConstraints(text, 'pdc', 'enter', 'press'), {
    text: 'ldc_set_location -site {L13} [get_ports {press}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {press[1]}]\n'
      + 'create_clock -name {enter} -period 83.333 [get_ports press]\nldc_set_location -site {E17} [get_ports {enterx}]\n# ldc_set_location -site {F13} [get_ports {enter}]',
    count: 3,
  });
});

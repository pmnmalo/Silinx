// A register of VHDL's type bit or bit_vector with no value written (#11567): XST gives an internal signal's and a process
// variable's INIT 0 on the Spartan-3E and 3A and none on the Spartan-6, and none to a port's, an inner unit's too;
// an array of bit's INIT 0 too, none to an array of bit_vector's nor to a record's field. The front end lists them beside the Verilog, whose text
// is the same for every family; their synthesis writes the zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { withBitStarts } from '../packages/silinx-fpga/src/synth-bit-starts.js';
import { synthesizeOpen } from './synth-open-lib.mjs';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, tmp, openFlow } from './open-flow-lib.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';

const design = (text, lang = 'vhdl') => elaborate(compile([{ path: `e.${lang === 'vhdl' ? 'vhd' : 'sv'}`, lang, text }]), 'e');
// the INIT of the flip-flop that drives the output port
function initOf(r, port) {
  const { cells, ports } = JSON.parse(r.files['e.json']).modules.e;
  const driver = bit => Object.values(cells).find(c => (c.connections.Q ?? c.connections.O)?.[0] === bit);
  let c = driver(ports[port].bits[0]);
  while (!/^FD/.test(c.type)) c = driver(c.connections.I[0]);
  return String(c.parameters.INIT ?? 'x').at(-1);
}
const M = design(`entity u is port (c, d : in bit; i : in bit; q : out bit); end; architecture a of u is begin process (c) begin if c'event and c = '1' then q <= d xor i; end if; end process; end;
library ieee; use ieee.std_logic_1164.all;
entity e is port (c, r : in std_logic; d : in bit; dv : in bit_vector(3 downto 0); o, y : out bit; yv : out bit_vector(3 downto 0); s : out std_logic); end;
architecture a of e is
  signal q, w, z, uo, ci, \\x+y\\ : bit; signal g : bit := '1'; signal k : bit := '0'; signal v : bit_vector(3 downto 0); signal l : std_logic;
  type mem is array (0 to 1) of bit; signal m : mem; signal mg : mem := (others => '0'); type vec is array (0 to 1) of bit_vector(1 downto 0); signal mv : vec;
  type rec is record f : bit; end record; signal n : rec;
begin
  process (c, r) variable x : bit; variable xa : mem; variable xg : bit := '0'; variable xs : std_logic; begin
    if r = '1' then q <= '1'; v <= "1010"; o <= '1'; l <= '1'; g <= '1'; k <= '1';
    elsif c'event and c = '1' then q <= d xor x xor xg xor xa(1); x := d; xa(1) := d; xg := d; xs := c; v <= dv; o <= d; l <= c; g <= d; k <= d; end if;
  end process;
  process (c) begin if c'event and c = '1' then \\x+y\\ <= d; m(0) <= d; mg(1) <= d; mv(1) <= dv(1 downto 0); n.f <= d; end if; end process;
  ci <= d; u0 : entity work.u port map (ci, d, q, uo);
  w <= q xor d xor uo;
  y <= w xor g xor k xor z xor \\x+y\\ xor m(0) xor mg(1) xor mv(1)(0) xor n.f; yv <= v; s <= l;
end;`);

test('#11567 the list: the internal registers of type bit with no value written; the variables and the arrays of bit too; no port, no wire, no std_logic, no record, no array of bit_vector, none given a value', () => {
  const input = synthesisInput(M);
  assert.deepEqual(input.bitStarts.map(n => n.replace(/\\/g, '').replace(/^p\d+_v\d+$/, 'p_v')).sort(), ['m', 'p_v', 'p_v', 'q', 'v', 'x+y']);
  assert.deepEqual(input.warnings, []);
});

test('#11567 the Spartan-3E: the zero in those declarations alone; the Spartan-6 and the others: the text as it is', () => {
  const input = synthesisInput(M), was = input.text.split('\n'), now = withBitStarts(input, 'spartan3e').text.split('\n');
  assert.equal(now.length, was.length);
  const changed = now.filter((l, i) => l !== was[i]);
  assert.equal(changed.length, 6, changed.join('\n'));
  assert.deepEqual(changed.filter(l => / \[0:1\]/.test(l)).map(l => l.replace(/p\d+_v\d+/g, 'p_v')).sort(), ["  logic [0:0] m [0:1]; initial begin m[0] = 1'h0; m[1] = 1'h0; end", "  reg [0:0] p_v [0:1]; initial begin p_v[0] = 1'h0; p_v[1] = 1'h0; end"], 'on one line: the lines stay as they are');
  for (const l of changed.filter(l => !/ \[0:1\]/.test(l))) assert.match(l, /^  (?:logic|reg) (\[0:0\] \S+ += 1'h0|\[3:0\] \S+ += 4'h0);$/);
  assert.deepEqual(was.filter(l => / = [14]'h0;$/.test(l) && /^  logic/.test(l)).length, 1, "k alone, := '0' written");
  assert.equal(withBitStarts(input, 'spartan3a').text, now.join('\n'), 'the Spartan-3A as the Spartan-3E');
  for (const f of ['spartan6', 'artix7', 'ice40']) assert.equal(withBitStarts(input, f), input, f);
  assert.equal(withBitStarts(input).text, now.join('\n'), 'the Spartan-3E is the default family');
  const none = { text: 'x', top: 'e' };
  assert.equal(withBitStarts(none, 'spartan3e'), none, 'an input with no list');
});

test('#11567 SystemVerilog\'s bit is not in the list: it starts at 0 in every family', () => {
  const input = synthesisInput(design('module e(input logic c, input bit d, output logic y); bit q; always_ff @(posedge c) q <= d; assign y = q; endmodule', 'verilog'));
  assert.deepEqual(input.bitStarts, []);
});

test('#11567 the Spartan-3E\'s netlist: INIT 0 on a preset register of an internal signal, none on a port\'s; no latch, no warning', { timeout: 180000 }, async () => {
  const d = design(`entity e is port (c, r : in bit; d : in bit; y, o : out bit); end; architecture a of e is signal q : bit; begin
process (c, r) begin if r = '1' then q <= '1'; o <= '1'; elsif c'event and c = '1' then q <= d; o <= not d; end if; end process; y <= q; end;`);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual([r.cells.FDPE, r.cells.LDCE, r.cells.LDPE], [2, undefined, undefined], JSON.stringify(r.cells));
  assert.deepEqual([initOf(r, 'y'), initOf(r, 'o')], ['0', 'x']);
});

// (XST 14.7, xc3s100e and xc3s50a: m(0) and the variable's v(0) FDP with INIT 0, n.f and w(0)(0) FDP with none)
test('#11567 the Spartan-3E\'s netlist: INIT 0 on an array of bit, a process\'s variable too, none on a record\'s field nor on an array of bit_vector; a memory of bits still a RAM', { timeout: 180000 }, async () => {
  const d = design(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity e is port (c, r : in std_logic; d : in bit; a : in unsigned(4 downto 0); ym, yn, yw, yr, yv : out bit); end; architecture x of e is
  type m_t is array (0 to 1) of bit; signal m : m_t; type r_t is record f : bit; g : bit_vector(1 downto 0); end record; signal n : r_t;
  type w_t is array (0 to 1) of bit_vector(1 downto 0); signal w : w_t; type ram_t is array (0 to 31) of bit; signal ram : ram_t;
begin
  process (c, r) begin if r = '1' then m(0) <= '1'; n.f <= '1'; w(0)(0) <= '1'; elsif c'event and c = '1' then m(0) <= d; n.f <= not d; w(0)(0) <= d xor n.f; end if; end process;
  process (c, r) variable v : m_t; begin if r = '1' then v(0) := '1'; elsif c'event and c = '1' then yv <= v(0); v(0) := d xor m(0); end if; end process;
  process (c) begin if c'event and c = '1' then ram(to_integer(a)) <= d; end if; end process;
  ym <= m(0); yn <= n.f; yw <= w(0)(0); yr <= ram(to_integer(a));
end;`);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings.map(w => w.replace(/ See .*/, '')).sort(), ['m', 'p1_v0', 'w'].map(n => `Warning: Replacing memory \\${n} with list of registers.`));
  assert.deepEqual([r.cells.FDPE, r.cells.RAM32X1S, r.cells.LDCE, r.cells.LDPE], [4, 1, undefined, undefined], JSON.stringify(r.cells));
  assert.deepEqual(['ym', 'yn', 'yw'].map(p => initOf(r, p)), ['0', 'x', 'x']);
  const presets = Object.values(JSON.parse(r.files['e.json']).modules.e.cells).filter(c => c.type === 'FDPE').map(c => String(c.parameters.INIT ?? 'x').at(-1));
  assert.deepEqual(presets.sort(), ['0', '0', 'x', 'x'], 'm(0) and v(0)');
});

// (the whole flow: a preset or set flip-flop with no INIT starts at its library's 1 there, #11726, so the bit's 0 is one written)
test('#11567 the Spartan-3E\'s routed design: an internal bit with a preset or a set starts at 0, a std_logic and an output port at 1; no warning', { timeout: 300000 }, () => {
  const dir = path.join(tmp, 'bit-starts'), out = path.join(tmp, 'bit-starts-out'), from = path.join(ROOT, 'test/fixtures/open-flow');
  fs.mkdirSync(dir, { recursive: true });
  const project = JSON.parse(fs.readFileSync(path.join(from, 'feat_iob_ddr_v/silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...project, files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }] }));
  fs.writeFileSync(path.join(dir, 'top.vhd'), `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, p : in std_logic; sw : in std_logic_vector(5 downto 0); led : out std_logic_vector(4 downto 0); o_port : out bit); end;
architecture a of top is signal b_pre, b_set, b_one : bit; signal l_pre, l_set : std_logic; begin
  process (clk, p) begin
    if p = '1' then b_pre <= '1'; l_pre <= '1'; o_port <= '1'; elsif rising_edge(clk) then b_pre <= to_bit(sw(0)); l_pre <= sw(2); o_port <= to_bit(sw(5)); end if;
  end process;
  process (clk) begin if rising_edge(clk) then if p = '1' then b_set <= '1'; l_set <= '1'; else b_set <= to_bit(sw(1)); l_set <= sw(3); end if; b_one <= to_bit(sw(4)); end if; end process;
  led <= (0 => to_stdulogic(b_pre), 1 => to_stdulogic(b_set), 2 => l_pre, 3 => l_set, 4 => to_stdulogic(b_one));
end;
`);
  const pins = fs.readFileSync(path.join(from, 'basys2.ucf'), 'utf8').split('\n').filter(l => /"(clk|sw<[0-5]>|led<[0-4]>)/.test(l));
  fs.writeFileSync(path.join(dir, 'top.ucf'), `${pins.join('\n')}\nNET "p" LOC = "G12" | IOSTANDARD = LVCMOS33 ;\nNET "o_port" LOC = "N13" | IOSTANDARD = LVCMOS33 ;\n`);
  const r = openFlow(dir, out);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.deepEqual(r.warnings, []);
  // the start of the flip-flop on each output pad's net, of the routed design
  const design = parseXdl(fs.readFileSync(path.join(out, 'routed.xdl'), 'utf8')), cells = Object.values(JSON.parse(fs.readFileSync(path.join(out, 'top.json'), 'utf8')).modules).find(m => Number(m.attributes?.top));
  const starts = new Map(design.insts.flatMap(i => i.cfg.filter(c => /^FF[XY]$/.test(c.attr) && c.value === '#FF').map(c => [c.name, i.cfg.find(k => k.attr === `${c.attr}_INIT_ATTR`).value])));
  const startOf = bit => {
    const [name, c] = Object.entries(cells.cells).find(([, k]) => k.port_directions[/^FD/.test(k.type) ? 'Q' : 'O'] === 'output' && k.connections[/^FD/.test(k.type) ? 'Q' : 'O'][0] === bit);
    return /^FD/.test(c.type) ? starts.get(name.replace(/:/g, '_')) : startOf(c.connections.I[0]);
  };
  assert.deepEqual([...cells.ports.led.bits, ...cells.ports.o_port.bits].map(startOf), ['INIT0', 'INIT0', 'INIT1', 'INIT1', 'INIT0', 'INIT1'], 'b_pre, b_set, l_pre, l_set, b_one, o_port');
});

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

// a VHDL design `top` through the whole flow, the ports of more than its LEDs at the pins given: the flow's result, and the start in
// the routed design of the flip-flop or latch that each output is
function routed(name, text, pins) {
  const dir = path.join(tmp, name), out = path.join(tmp, `${name}-out`), from = path.join(ROOT, 'test/fixtures/open-flow');
  fs.mkdirSync(dir, { recursive: true });
  const project = JSON.parse(fs.readFileSync(path.join(from, 'feat_iob_ddr_v/silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...project, files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }] }));
  fs.writeFileSync(path.join(dir, 'top.vhd'), text);
  const board = fs.readFileSync(path.join(from, 'basys2.ucf'), 'utf8').split('\n').filter(l => /"(clk|sw<[0-5]>|led<\d>)/.test(l) && text.includes(/"(\w+)/.exec(l)[1]) && !(/"led<(\d)>/.exec(l)?.[1] > /led : out std_logic_vector\((\d)/.exec(text)[1]));
  fs.writeFileSync(path.join(dir, 'top.ucf'), `${board.join('\n')}\n${Object.entries(pins).map(([p, l]) => `NET "${p}" LOC = "${l}" | IOSTANDARD = LVCMOS33 ;\n`).join('')}`);
  const r = openFlow(dir, out);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const design = parseXdl(fs.readFileSync(path.join(out, 'routed.xdl'), 'utf8')), top = Object.values(JSON.parse(fs.readFileSync(path.join(out, 'top.json'), 'utf8')).modules).find(m => Number(m.attributes?.top));
  const starts = new Map(design.insts.flatMap(i => i.cfg.filter(c => /^FF[XY]$/.test(c.attr) && /^#(FF|LATCH)$/.test(c.value)).map(c => [c.name, i.cfg.find(k => k.attr === `${c.attr}_INIT_ATTR`).value])));
  const startOf = bit => {
    const from = b => Object.entries(top.cells).find(([, k]) => k.connections[/^(FD|LD)/.test(k.type) ? 'Q' : 'O']?.[0] === b), [cell, c] = from(bit);
    // (a variable's reader: a LUT, one input the latch)
    if (/^LUT/.test(c.type)) return startOf(Object.entries(c.connections).find(([p, [b]]) => /^I\d/.test(p) && /^(FD|LD)/.test(from(b)?.[1].type))[1][0]);
    return /^(FD|LD)/.test(c.type) ? starts.get(cell.replace(/:/g, '_')) : startOf(c.connections.I[0]);
  };
  return { warnings: r.warnings, startsOf: port => top.ports[port].bits.map(startOf) };
}

// (the whole flow: a preset or set flip-flop with no INIT starts at its library's 1 there, #11726, so the bit's 0 is one written)
test('#11567 the Spartan-3E\'s routed design: an internal bit with a preset or a set starts at 0, a std_logic and an output port at 1; no warning', { timeout: 300000 }, () => {
  const r = routed('bit-starts', `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, p : in std_logic; sw : in std_logic_vector(5 downto 0); led : out std_logic_vector(4 downto 0); o_port : out bit); end;
architecture a of top is signal b_pre, b_set, b_one : bit; signal l_pre, l_set : std_logic; begin
  process (clk, p) begin
    if p = '1' then b_pre <= '1'; l_pre <= '1'; o_port <= '1'; elsif rising_edge(clk) then b_pre <= to_bit(sw(0)); l_pre <= sw(2); o_port <= to_bit(sw(5)); end if;
  end process;
  process (clk) begin if rising_edge(clk) then if p = '1' then b_set <= '1'; l_set <= '1'; else b_set <= to_bit(sw(1)); l_set <= sw(3); end if; b_one <= to_bit(sw(4)); end if; end process;
  led <= (0 => to_stdulogic(b_pre), 1 => to_stdulogic(b_set), 2 => l_pre, 3 => l_set, 4 => to_stdulogic(b_one));
end;
`, { p: 'G12', o_port: 'N13' });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual([...r.startsOf('led'), ...r.startsOf('o_port')], ['INIT0', 'INIT0', 'INIT1', 'INIT1', 'INIT0', 'INIT1'], 'b_pre, b_set, l_pre, l_set, b_one, o_port');
});

// (XST 14.7 on the XC3S250E: LDP with INIT 0 for the bit, and with none, so 1, for the std_logic; the others 0)
const LATCHES = `library ieee; use ieee.std_logic_1164.all;
entity top is port (g, p : in std_logic; sw : in std_logic_vector(5 downto 0); led : out std_logic_vector(5 downto 0)); end;
architecture a of top is signal b_pre, b_clr, b_non : bit; signal s_pre, s_clr, s_non : std_logic; begin
  process (g, p, sw) begin if p = '1' then b_pre <= '1'; elsif g = '1' then b_pre <= to_bit(sw(0)); end if; end process;
  process (g, p, sw) begin if p = '1' then b_clr <= '0'; elsif g = '1' then b_clr <= to_bit(sw(1)); end if; end process;
  process (g, sw) begin if g = '1' then b_non <= to_bit(sw(2)); end if; end process;
  process (g, p, sw) begin if p = '1' then s_pre <= '1'; elsif g = '1' then s_pre <= sw(3); end if; end process;
  process (g, p, sw) begin if p = '1' then s_clr <= '0'; elsif g = '1' then s_clr <= sw(4); end if; end process;
  process (g, sw) begin if g = '1' then s_non <= sw(5); end if; end process;
  led <= s_non & s_clr & s_pre & to_stdulogic(b_non) & to_stdulogic(b_clr) & to_stdulogic(b_pre);
end;
`;
const latchesSaid = warnings => warnings.map(w => /Latch inferred for signal `\\\w+\.\\([^']+)'/.exec(w)?.[1] ?? w).sort();
test('#11567 the Spartan-3E\'s routed design: a latch of an internal bit starts at 0, with a preset too, a std_logic\'s with a preset at 1; the latches\' warnings alone', { timeout: 300000 }, () => {
  const r = routed('bit-latches', LATCHES, { g: 'C11', p: 'G12' });
  assert.deepEqual(latchesSaid(r.warnings), ['b_clr', 'b_non', 'b_pre', 's_clr', 's_non', 's_pre']);
  assert.deepEqual(r.startsOf('led'), ['INIT0', 'INIT0', 'INIT0', 'INIT1', 'INIT0', 'INIT0'], 'b_pre, b_clr, b_non, s_pre, s_clr, s_non');
});

test('#11567 the latches listed are those the synthesis makes: some bits of a vector, one at a variable index, a case; a variable\'s; no signal assigned on every path, no port, none given a value', { timeout: 180000 }, async () => {
  const d = design(`library ieee; use ieee.std_logic_1164.all;
entity e is port (g, p : in std_logic; i : in integer range 0 to 3; d : in bit_vector(5 downto 0); q : out bit_vector(12 downto 0); o : out bit); end;
architecture a of e is signal two, half : bit_vector(1 downto 0); signal dyn : bit_vector(3 downto 0); signal cas, full, w, self : bit; signal gv : bit := '1'; begin
  process (d) begin two(0) <= d(0); end process;
  process (d) begin two(1) <= d(1); end process;
  process (g, d) begin half(0) <= d(2) xor d(3); if g = '1' then half(1) <= d(2); end if; end process;
  process (g, d, i) begin if g = '1' then dyn(i) <= d(3); end if; end process;
  process (i, d) begin case i is when 0 => cas <= d(4); when 1 => cas <= d(5); when others => null; end case; end process;
  process (g, d) variable v : bit; begin full <= '0'; if g = '1' then full <= d(5); v := d(0); end if; q(12) <= v; end process;
  w <= d(0) and d(5);
  self <= d(1) when g = '1' else self;
  process (g, p, d) begin if p = '1' then gv <= '0'; elsif g = '1' then gv <= d(1); end if; end process;
  process (g, p, d) begin if p = '1' then o <= '1'; elsif g = '1' then o <= d(1); end if; end process;
  q(11 downto 0) <= gv & self & w & full & cas & dyn & half & (two(1) xor two(0));
end;`);
  assert.deepEqual(synthesisInput(d).bitStarts.map(n => n.trim().replace(/^p\d+_/, '')).sort(), ['cas', 'dyn', 'half', 'self', 'v0']);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  const made = latchesSaid(r.warnings);
  assert.deepEqual(made.filter(n => !/^p\d+_/.test(n)), ['cas', 'dyn [0]', 'dyn [1]', 'dyn [2]', 'dyn [3]', 'gv', 'half [1]', 'o', 'self']);
  assert.equal(made.length, 10, 'and the variable\'s');
});

test('#11567 a vector with one bit latched and the other always assigned: the latch starts at 0, the other bit stays the logic it is; the latch\'s warning alone', { timeout: 180000 }, async () => {
  const d = design(`library ieee; use ieee.std_logic_1164.all;
entity e is port (g : in std_logic; d : in bit_vector(2 downto 0); q : out bit_vector(1 downto 0)); end;
architecture a of e is signal half : bit_vector(1 downto 0); begin
  process (g, d) begin half(0) <= d(0) xor d(1); if g = '1' then half(1) <= d(2); end if; end process;
  q <= half;
end;`);
  assert.deepEqual(synthesisInput(d).bitStarts.map(n => n.trim()), ['half']);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(latchesSaid(r.warnings), ['half [1]']);
  const m = Object.values(JSON.parse(r.files['e.json']).modules).find(x => Number(x.attributes?.top)), cells = Object.values(m.cells);
  const driver = bit => { const c = cells.find(k => k.connections.O?.[0] === bit || k.connections.Q?.[0] === bit); return c?.type === 'OBUF' ? driver(c.connections.I[0]) : c; };
  const [free, kept] = m.ports.q.bits.map(driver);
  assert.deepEqual([free.type, parseInt(free.parameters.INIT, 2), kept.type, parseInt(kept.parameters.INIT, 2)], ['LUT2', 6, 'LDCE', 0]);
  assert.equal(cells.filter(c => /^(LUT|LD|FD)/.test(c.type)).length, 2);
});

// (XST 14.7 on the XC3S250E and the XC3S50A: INIT 0 for each of the bits, however its latch is written; none, so 1, for the std_logic)
test('#11567 the Spartan-3E\'s routed design: a latch of a bit starts at 0 in a concurrent assignment, through a procedure, as a variable and in an array of bit, a variable too; a std_logic\'s at 1', { timeout: 300000 }, () => {
  const r = routed('bit-latches-2', `library ieee; use ieee.std_logic_1164.all;
entity top is port (g, p : in std_logic; sw : in std_logic_vector(5 downto 0); led : out std_logic_vector(7 downto 0)); end;
architecture a of top is
  type bits_t is array (0 to 1) of bit;
  signal b_conc, b_par, b_own, o_var, o_avar : bit; signal b_arr : bits_t; signal s_conc : std_logic;
  procedure w(signal s : out bit; v : in bit) is begin s <= v; end;
begin
  b_conc <= '1' when p = '1' else to_bit(sw(0)) when g = '1' else b_conc;
  process (g, p, sw) begin if p = '1' then w(b_par, '1'); elsif g = '1' then w(b_par, to_bit(sw(1))); end if; end process;
  process (g, p, sw)
    procedure own(v : in bit) is begin b_own <= v; end;
  begin if p = '1' then own('1'); elsif g = '1' then own(to_bit(sw(2))); end if; end process;
  process (g, p, sw) variable v : bit; begin if p = '1' then v := '1'; elsif g = '1' then v := to_bit(sw(3)); end if; o_var <= v; end process;
  process (g, p, sw) begin if p = '1' then b_arr <= "11"; elsif g = '1' then b_arr(0) <= to_bit(sw(4)); b_arr(1) <= to_bit(sw(5)); end if; end process;
  s_conc <= '1' when p = '1' else sw(5) when g = '1' else s_conc;
  process (g, p, sw) variable v : bits_t; begin if p = '1' then v := "11"; elsif g = '1' then v(0) := to_bit(sw(0) xor sw(1)); v(1) := '0'; end if; o_avar <= v(0); end process;
  led <= to_stdulogic(o_avar) & s_conc & to_stdulogic(b_arr(1)) & to_stdulogic(b_arr(0)) & to_stdulogic(o_var) & to_stdulogic(b_own) & to_stdulogic(b_par) & to_stdulogic(b_conc);
end;
`, { g: 'C11', p: 'G12' });
  // (the arrays' own warning: Yosys makes registers of their words; v0_now: the copy that the variable's process works on, #10745)
  const arrays = r.warnings.filter(w => /Replacing memory/.test(w)).map(w => /Replacing memory \\(\S+)/.exec(w)[1].replace(/^p\d+_/, ''));
  assert.deepEqual(arrays.sort(), ['b_arr', 'v0', 'v0_now']);
  assert.deepEqual(latchesSaid(r.warnings.filter(w => !/Replacing memory/.test(w))).map(n => n.replace(/^p\d+_/, '')).sort(), ['b_arr[0]', 'b_arr[1]', 'b_conc', 'b_own', 'b_par', 's_conc', 'v0', 'v0[0]', 'v0[1]']);
  assert.deepEqual(r.startsOf('led'), ['INIT0', 'INIT0', 'INIT0', 'INIT0', 'INIT0', 'INIT0', 'INIT1', 'INIT0'], 'b_conc, b_par, b_own, o_var, b_arr(0), b_arr(1), s_conc, o_avar');
});

test('#11567 no latch, no name: bits given on every path through procedures, their loops and a return, and a variable given first; a vector\'s bit that is a preset register of another type keeps its start', { timeout: 180000 }, async () => {
  const d = design(`library ieee; use ieee.std_logic_1164.all;
entity e is port (clk, g, p : in std_logic; d : in bit_vector(5 downto 0); q : out bit_vector(6 downto 0); y : out bit); end;
architecture a of e is
  type r_t is record f : bit; end record; signal r : r_t; signal s : std_logic; signal half, vec, m, n : bit_vector(1 downto 0); signal x, c : bit;
  procedure put(signal s : out bit_vector; i : in integer; v : in bit) is begin s(i) <= v; end;
  procedure fill(signal s : out bit_vector; v : in bit) is begin for i in s'range loop s(i) <= v; end loop; end;
  procedure calc(signal s : out bit; v, w : in bit) is variable t : bit; begin t := not v; s <= t; if w = '1' then return; end if; s <= v and w; end;
begin
  process (clk, p) begin if p = '1' then r.f <= '1'; s <= '1'; elsif rising_edge(clk) then r.f <= d(0); s <= to_stdulogic(d(1)); end if; end process;
  process (g, p, d, r) begin half(0) <= r.f; if p = '1' then half(1) <= '1'; elsif g = '1' then half(1) <= d(2); end if; end process;
  vec(0) <= to_bit(s);
  process (clk, p) begin if p = '1' then vec(1) <= '1'; elsif rising_edge(clk) then vec(1) <= d(3); end if; end process;
  process (g, d) begin if g = '1' then put(m, 0, d(3)); put(m, 1, d(4)); else put(m, 1, '0'); put(m, 0, '1'); end if; end process;
  process (g, d) begin fill(n, d(5)); if g = '1' then put(n, 0, '1'); end if; end process;
  process (d) begin calc(c, d(1), d(4)); end process;
  process (d) variable t : bit; begin t := d(1); x <= t xor d(2); end process;
  q <= half & vec & m & (n(0) xor n(1)); y <= x xor c;
end;`);
  assert.deepEqual(synthesisInput(d).bitStarts.map(n => n.trim()).sort(), ['half', 'vec']);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(latchesSaid(r.warnings), ['half [1]']);
  const m = Object.values(JSON.parse(r.files['e.json']).modules).find(x => Number(x.attributes?.top)), cells = Object.values(m.cells);
  const start = bit => { const c = cells.find(k => k.connections.O?.[0] === bit || k.connections.Q?.[0] === bit); return c.type === 'OBUF' ? start(c.connections.I[0]) : `${c.type} ${c.parameters.INIT}`; };
  assert.deepEqual(m.ports.q.bits.slice(3).map(start), ['FDPE x', 'FDPE 0', 'FDPE x', 'LDPE 0'], 'vec(0), vec(1), half(0), half(1)');
});

test('#11871 a procedure\'s constant argument, a boolean, an enumeration\'s value or an integer, is known in its body: what it always assigns is no latch, what it never assigns none', () => {
  for (const [type, on, off, is] of [['boolean', 'true', 'false', 'x'], ['mode', 'run', 'idle', 'x = run'], ['integer', '3', '-3', 'x = 3'], ['bit', "'1'", "'0'", "x = '1'"]]) {
    const starts = (first, second) => synthesisInput(design(`library ieee; use ieee.std_logic_1164.all;
entity e is port (g : in std_logic; d : in bit; q : out bit_vector(1 downto 0)); end;
architecture a of e is type mode is (idle, wait_1, run); signal s, t : bit; begin
  process (g, d) procedure p(x : in ${type}; signal o : out bit) is begin if ${is} then o <= d; end if; end; begin
    ${first} if g = '1' then ${second} end if; end process;
  q <= s & t;
end;`)).bitStarts.map(n => n.trim()).sort();
    assert.deepEqual(starts(`p(${on}, s);`, `p(${on}, t);`), ['t'], `${type}: s on every path, t on one`);
    assert.deepEqual(starts(`p(${on}, s); p(${off}, s);`, `p(${off}, t); p(${on}, t);`), ['t'], `${type}: with a call that assigns nothing`);
  }
});

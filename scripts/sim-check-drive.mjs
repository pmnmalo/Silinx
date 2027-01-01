// The bench that drives a design alone by its ports (#11114), for the designs with none of their own: the same inputs in Verilog, in VHDL, in
// C++ (Verilator's model called by itself) and in JavaScript (Silinx's compiled engine), and the same lines, `T<cycle> <output> <output>…`.
// The inputs are xorshift32 generators' numbers, one for each 32 bits, new each cycle; the reset is on in the first cycle, then off. The clock's
// period is 20 ns; the inputs change 1 ns after the outputs are read, which is 1 ns after the falling edge.

const seedOf = (i, j) => (Math.imul(i * 64 + j + 1, 0x9E3779B9) >>> 0) || 1;
const next = x => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; };
const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
const of = (o, n) => Object.entries(o ?? {}).find(([k]) => same(k, n))?.[1];

/** What to drive: the ports [{ name, dir, ...type }] of the design d, { top, clock, reset, resetActive, generics, fixed: { input: value } }. */
export function plan(ports, d) {
  const real = ports.filter(p => p.w > 0 || p.kind === 'int'), empty = ports.filter(p => p.dir === 'in' && !real.includes(p));
  const ins = real.filter(p => p.dir === 'in' && !same(p.name, d.clock)).map((p, i) => {
    const on = d.resetActive === 'low' ? 0 : 1, isReset = same(d.reset, p.name), fixed = isReset ? 1 - on : of(d.fixed, p.name);
    return { ...p, fixed, start: isReset ? on : fixed, words: fixed === undefined ? Array.from({ length: Math.ceil(p.w / 32) }, (_, j) => ({ id: `s${i}_${j}`, seed: seedOf(i, j) })) : [] };
  });
  return { ...d, ins, outs: real.filter(p => p.dir === 'out'), empty, words: ins.flatMap(i => i.words) };
}

const vName = n => (/^[A-Za-z_][\w$]*$/.test(n) ? n : `\\${n} `);
export function verilogBench(p, cycles) {
  const clk = p.clock ? vName(p.clock) : 'clk0', lit = (x, w) => `${w}'d${x}`;
  const drive = i => [...i.words.map(s => `${s.id} = nxt(${s.id});`),
    `${vName(i.name)} = ${i.start === undefined ? '' : `b == 0 ? ${lit(i.start, i.w)} : `}${i.words.length ? `{${i.words.map(s => s.id).reverse().join(', ')}}` : lit(i.fixed, i.w)};`].join(' ');
  const generics = Object.entries(p.generics ?? {}).map(([k, x]) => `.${k}(${+x})`).join(', ');
  return `\`timescale 1ns/1ps
module drive_tb;
  reg ${clk} = 0;
${p.ins.map(i => `  reg [${i.w - 1}:0] ${vName(i.name)} = 0;`).join('\n')}
${p.outs.map(o => `  wire [${o.w - 1}:0] ${vName(o.name)};`).join('\n')}
${p.words.map(s => `  reg [31:0] ${s.id} = 32'd${s.seed};`).join('\n')}
  integer b;
  function [31:0] nxt(input [31:0] a); reg [31:0] x; begin x = a; x = x ^ (x << 13); x = x ^ (x >> 17); x = x ^ (x << 5); nxt = x; end endfunction
  ${p.top} ${generics ? `#(${generics}) ` : ''}uut(${[...(p.clock ? [{ name: p.clock }] : []), ...p.ins, ...p.outs].map(x => `.${vName(x.name)}(${vName(x.name)})`).join(', ')});
  initial begin
    #1;
    for (b = 0; b < ${cycles}; b = b + 1) begin
${p.ins.map(i => `      ${drive(i)}`).join('\n')}
      #10 ${clk} = 1; #10 ${clk} = 0;
      #1 $display("T%0d${' %b'.repeat(p.outs.length)}", b${p.outs.map(o => `, ${vName(o.name)}`).join('')});
      #1;
    end
    $finish;
  end
endmodule
`;
}

export function vhdlBench(p, cycles) {
  const clk = p.clock || 'clk0', bit = p.bits ? 'bit' : 'std_logic', isInt = x => x.kind === 'int', lo = x => x.rlo ?? 0;
  const vector = x => (p.bits ? 'bit_vector' : x.mark || 'std_logic_vector');
  const type = x => (isInt(x) ? (x.rlo === undefined ? 'integer' : `integer range ${x.rlo} to ${x.rhi}`) : x.scalar ? bit : `${vector(x)}(${x.left} ${x.desc ? 'downto' : 'to'} ${x.right})`);
  // (a std_logic_vector e as the port's type: an integer in its range, a bit, a vector)
  const as = (e, x) => {
    if (isInt(x)) return `${lo(x)} + to_integer(resize(unsigned(${e}), 30)) mod ${Math.min((x.rhi ?? 2 ** 31 - 1) - lo(x) + 1, 2 ** 30)}`;
    if (x.scalar) return p.bits ? `to_bit(bit0(${e}))` : `bit0(${e})`;
    return p.bits ? `to_bitvector(${e})` : vector(x) === 'std_logic_vector' ? e : `${x.mark}(${e})`;
  };
  const number = (n, x) => (isInt(x) ? `${n}` : as(`std_logic_vector(to_unsigned(${n}, ${x.w}))`, x));
  const random = i => as(i.words.length === 1 ? `std_logic_vector(resize(${i.words[0].id}, ${i.w}))` : `std_logic_vector(resize(unsigned'(${i.words.map(s => s.id).reverse().join(' & ')}), ${i.w}))`, i);
  const drive = i => [...i.words.map(s => `${s.id} := nxt(${s.id});`), ...(i.start === undefined ? [`${i.name} <= ${random(i)};`]
    : [`if b = 0 then ${i.name} <= ${number(i.start, i)}; else ${i.name} <= ${i.words.length ? random(i) : number(i.fixed, i)}; end if;`])].join(' ');
  const read = o => (isInt(o) ? `std_logic_vector(to_signed(${o.name}, ${o.w}))` : p.bits ? `${o.scalar ? 'to_stdulogic' : 'to_stdlogicvector'}(${o.name})`
    : o.scalar || vector(o) === 'std_logic_vector' ? o.name : `std_logic_vector(${o.name})`);
  const generics = Object.entries(p.generics ?? {}).map(([k, x]) => `${k} => ${x}`).join(', ');
  return `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use std.textio.all;
entity drive_tb is end;
architecture sim of drive_tb is
  signal ${clk} : ${bit} := '0';
${p.ins.map(i => `  signal ${i.name} : ${type(i)} := ${isInt(i) ? lo(i) : i.scalar ? "'0'" : "(others => '0')"};`).join('\n')}
${p.outs.map(o => `  signal ${o.name} : ${type(o)};`).join('\n')}
  function nxt(a : unsigned(31 downto 0)) return unsigned is variable x : unsigned(31 downto 0) := a;
  begin x := x xor shift_left(x, 13); x := x xor shift_right(x, 17); x := x xor shift_left(x, 5); return x; end function;
  function bit0(v : std_logic_vector) return std_logic is begin return v(v'right); end function;
  function ch(s : std_logic) return character is
  begin case s is when '0' | 'L' => return '0'; when '1' | 'H' => return '1'; when 'Z' => return 'z'; when others => return 'x'; end case; end function;
  function str(v : std_logic_vector) return string is variable r : string(1 to v'length); variable k : integer := 1;
  begin for i in v'range loop r(k) := ch(v(i)); k := k + 1; end loop; return r; end function;
  function str(s : std_logic) return string is variable r : string(1 to 1); begin r(1) := ch(s); return r; end function;
begin
  uut : entity work.${p.top} ${generics ? `generic map (${generics}) ` : ''}port map (${[...(p.clock ? [{ name: p.clock }] : []), ...p.ins, ...p.outs].map(x => `${x.name} => ${x.name}`).concat(p.empty.map(x => `${x.name} => ""`)).join(', ')});
  process
    variable l : line;
${p.words.map(s => `    variable ${s.id} : unsigned(31 downto 0) := x"${s.seed.toString(16).padStart(8, '0')}";`).join('\n')}
  begin
    wait for 1 ns;
    for b in 0 to ${cycles - 1} loop
${p.ins.map(i => `      ${drive(i)}`).join('\n')}
      wait for 10 ns; ${clk} <= '1'; wait for 10 ns; ${clk} <= '0'; wait for 1 ns;
      write(l, string'("T")); write(l, b);
${p.outs.map(o => `      write(l, string'(" ")); write(l, str(${read(o)}));`).join('\n')}
      writeline(output, l);
      wait for 1 ns;
    end loop;
    wait;
  end process;
end;
`;
}

const CPP = new Set('long short int char bool auto register union struct class new delete this template operator private public default switch case float double signed unsigned volatile'.split(' '));
const cName = n => (CPP.has(n) ? `__SYM__${n}` : n.replace(/\W/g, c => `__0${c.charCodeAt(0).toString(16)}`));
/** Verilator's model called from C++: every input at 0 is evaluated once first, or the first edge of an input used as a clock is not seen. */
export function cppMain(p, cycles) {
  const clk = p.clock && `t->${cName(p.clock)}`, mask = w => (w % 32 ? ` & 0x${((2 ** (w % 32)) - 1).toString(16)}u` : '');
  const number = (i, n) => (i.w <= 64 ? `t->${cName(i.name)} = ${n};` : `for (int k = 0; k < ${Math.ceil(i.w / 32)}; k++) t->${cName(i.name)}[k] = 0; t->${cName(i.name)}[0] = ${n};`);
  const random = i => (i.w <= 32 ? `t->${cName(i.name)} = ${i.words[0].id}${mask(i.w)};`
    : i.w <= 64 ? `t->${cName(i.name)} = ((uint64_t)(${i.words[1].id}${mask(i.w)}) << 32) | ${i.words[0].id};`
      : i.words.map((s, k) => `t->${cName(i.name)}[${k}] = ${s.id}${k === i.words.length - 1 ? mask(i.w) : ''};`).join(' '));
  const drive = i => `${i.words.map(s => `${s.id} = nxt(${s.id}); `).join('')}${i.start === undefined ? random(i) : `if (b == 0) { ${number(i, i.start)} } else { ${i.words.length ? random(i) : number(i, i.fixed)} }`}`;
  return `#include "Vtop.h"
#include "verilated.h"
#include <cstdint>
#include <cstdio>
static uint32_t nxt(uint32_t x) { x ^= x << 13; x ^= x >> 17; x ^= x << 5; return x; }
template <class T> static void pr(const T& v, int w) { putchar(' '); for (int i = w - 1; i >= 0; i--) putchar('0' + (int)((v >> i) & 1)); }
template <std::size_t N> static void pr(const VlWide<N>& v, int w) { putchar(' '); for (int i = w - 1; i >= 0; i--) putchar('0' + (int)((v[i / 32] >> (i % 32)) & 1)); }
int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv); Vtop* t = new Vtop;
${p.words.map(s => `  uint32_t ${s.id} = ${s.seed}u;`).join('\n')}
  ${clk ? `${clk} = 0; ` : ''}t->eval();
  for (long b = 0; b < ${cycles}; b++) {
${p.ins.map(i => `    ${drive(i)}`).join('\n')}
    t->eval();
    ${clk ? `${clk} = 1; t->eval(); ${clk} = 0; t->eval();` : ''}
    printf("T%ld", b);${p.outs.map(o => ` pr(t->${cName(o.name)}, ${o.w});`).join('')} putchar('\\n');
  }
  t->final(); delete t; return 0;
}
`;
}

/** Silinx's compiled engine (compileDesign's simulator) driven the same: its lines. */
export function driveCompiled(sim, p, cycles) {
  // (an integer port's value in its range, as vhdlBench gives it)
  const valueOf = (i, words) => {
    const v = words.reduceRight((a, x) => (a << 32n) | BigInt(x), 0n);
    return i.kind === 'int' ? BigInt(i.rlo ?? 0) + (BigInt.asUintN(Math.min(i.w, 30), v) % BigInt(Math.min((i.rhi ?? 2 ** 31 - 1) - (i.rlo ?? 0) + 1, 2 ** 30))) : v;
  };
  // (an output integer has the bits its range needs: the sign of one that may be negative)
  const readOf = o => {
    const v = BigInt(sim.get(o.name));
    if (o.kind !== 'int' || !(o.rlo < 0)) return v;
    return BigInt.asIntN(1 + Math.max((-o.rlo - 1).toString(2).length, Math.max(o.rhi, 0).toString(2).length), v);
  };
  const state = p.ins.map(i => i.words.map(s => s.seed)), out = [];
  for (let b = 0; b < cycles; b++) {
    p.ins.forEach((i, n) => {
      state[n] = state[n].map(next);
      sim.set(i.name, b === 0 && i.start !== undefined ? BigInt(i.start) : i.words.length ? valueOf(i, state[n]) : BigInt(i.fixed));
    });
    sim.cycle(p.clock ? 1 : 0);
    out.push(`T${b}${p.outs.map(o => ` ${BigInt.asUintN(o.w, readOf(o)).toString(2).padStart(o.w, '0')}`).join('')}`);
  }
  return out;
}

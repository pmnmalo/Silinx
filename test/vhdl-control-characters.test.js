// The names of VHDL's control characters, LF, CR, NUL… (#12091; IEEE 1076-1993, 14.2), in Check Syntax, the simulation and the circuit.
// The values are GHDL 6.1.0's (--std=93; to_string's --std=08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const source = (text, standard) => [{ path: 't.vhd', lang: 'vhdl', text, ...(standard && { standard }) }];
const check = (text, standard) => hdlCheck({ path: 't.vhd', sources: source(text, standard), lint: false }).diags.map(x => x.message);
const said = (s, { v = '', d = '', units = '', standard } = {}) => {
  const text = `${units}\nentity tb is end;\narchitecture a of tb is\n${d}\nbegin\nprocess\n${v}\nbegin\n${s}\nwait; end process;\nend;`;
  assert.deepEqual(check(text, standard), []);
  const r = simulate(source(text, standard), 'tb', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind !== 'note').map(l => l.text), []);
  return r.sim.log.map(l => l.text);
};
const NAMES = 'NUL SOH STX ETX EOT ENQ ACK BEL BS HT LF VT FF CR SO SI DLE DC1 DC2 DC3 DC4 NAK SYN ETB CAN EM SUB ESC FSP GSP RSP USP'.split(' ');

test('#12091 each name is its character, and its image is its name', () => {
  const all = [...NAMES, 'DEL', 'C128', 'C159'], code = [...NAMES.keys(), 127, 128, 159];
  assert.deepEqual(said(all.map(n => `report integer'image(character'pos(${n})) & " " & character'image(${n});`).join('\n')), all.map((n, k) => `${code[k]} ${n.toLowerCase()}`));
  assert.deepEqual(said(`report character'image('a') & character'image(' ') & character'image(character'val(10));`), ["'a'' 'lf"]);
});

test('#12091 in a string, an aggregate, a comparison, a case, a range, and by std.standard', () => {
  assert.deepEqual(said(`s := "a" & LF & CR; report "x" & LF & "y"; if s(2) = lf and z(3) = NUL and k = ESC then report "same"; end if;
    case s(3) is when LF => report "lf"; when CR => report "cr"; when others => report "no"; end case;
    for c in NUL to STX loop report character'image(c); end loop;`,
  { v: 'variable s, z : string(1 to 3) := (others => NUL);', d: 'constant k : character := std.standard.esc;' }), ['x\ny', 'same', 'cr', 'nul', 'soh', 'stx']);
});

test("#12091 the design's own signal, state, function or loop parameter of such a name hides it", () => {
  assert.deepEqual(said(`so <= not si; wait for 1 ns; report bit'image(so) & integer'image(can + em(1)) & st'image(s); for bel in 7 to 7 loop report integer'image(bel); end loop;`,
    { d: `signal si, so : bit := '0'; signal can : integer := 3; type st is (idle, syn, ack); signal s : st := ack;
      function em(x : integer) return integer is begin return x + 1; end;` }), ["'1'5ack", '7']);
  assert.deepEqual(said("if s = syn then report st'image(s) & integer'image(st'pos(ack)); end if;",
    { units: 'package p is type st is (idle, syn, ack); end;\nuse work.p.all;', d: 'signal s : st := syn;' }), ['syn2']);
});

test("#12091 VHDL-2008: to_string of a character is the character, a control one's too", () => {
  assert.deepEqual(said(`report "x" & to_string(c) & to_string(d);`, { v: "variable c : character := 'a'; variable d : character := LF;", standard: '2008' }), ['xa\n']);
});

test('#12091 such a name is no number, and no other name is made one', () => {
  assert.equal(check('entity t is end;\narchitecture a of t is signal x : integer; begin x <= lf; end;').length, 1);
  assert.deepEqual(check('entity t is end;\narchitecture a of t is signal x : character; begin x <= nbsp; end;'), ["'nbsp' is not declared"]);
});

test('#12091 the circuit has them', async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity g is port (a : in std_logic; y : out std_logic_vector(7 downto 0)); end;
architecture r of g is type m is array (0 to 1) of character; constant k : m := (CR, ESC);
begin y <= std_logic_vector(to_unsigned(character'pos(k(0)), 8)) when a = '1' else std_logic_vector(to_unsigned(character'pos(LF), 8)); end;`;
  const lines = [], syn = await synthesizeOpen(elaborate(compile(source(text)), 'g'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: [], sim: {}, stim: [0n, 1n].map(a => ({ a })), outs: ['y'] });
  assert.deepEqual(out.map(o => Number(o.y.v)), [10, 13]);
});

test('#12091 a signal si, so, can… that is not declared is said so, where VHDL takes no character', async () => {
  const { vhdlTypeText } = await import('../web/js/i18n-vhdl-types.js');
  const of = s => [...new Set(check(`library ieee; use ieee.std_logic_1164.all;\nentity t is end;\narchitecture a of t is signal x, y : std_logic; begin\n${s}\nend;`))];
  const no = n => `'${n}' is not declared, and VHDL has a character of that name.`;
  assert.deepEqual(of('x <= si;'), [`x is a std_logic, and si is a character: ${no('si')}`]);
  assert.deepEqual(of('x <= can and y;'), [`No 'and' takes a character and a std_logic: ${no('can')}`]);
  assert.deepEqual(of('x <= not so;'), [`No 'not' takes a character: ${no('so')}`]);
  for (const s of ["si <= '1';", 'process (si) begin end process;', 'x <= si(0);']) assert.deepEqual(of(s), ["'si' is not declared"]);
  assert.equal(vhdlTypeText(of('x <= si;')[0]), "x é um std_logic, e si é um character: 'si' não está declarado, e o VHDL tem um carácter com esse nome.");
});

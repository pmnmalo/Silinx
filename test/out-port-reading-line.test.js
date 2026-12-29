// Where an output port's reading is said in VHDL-93 (#11591): a process's sensitivity list that names the port reads it, and a
// statement over several lines is said at the line that names it. XST 14.7 names the same lines of the first sheet below
// (HDLParsers:1401 the list, 1411 the operand; Spartan-3E, 2026-12-29).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';

const HEAD = `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b : in std_logic; q, n : out std_logic; v, m : out std_logic_vector(3 downto 0)); end t;
architecture r of t is
`;
const LINE = 5;   // (the body's first)
// the errors of an architecture's body, each as [the body's line from 1, column, port]
const errors = (body, { decl = '', ...more } = {}) => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `${HEAD}${decl}begin\n${body}\nend r;\n`, ...more }], lib = compile(sources), d = elaborate(lib, 't');
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })].filter(x => x.severity === 'error')
    .map(x => { const m = /^Object <(\w+)> of mode OUT can not be read\.$/.exec(x.message); assert.ok(m, x.message); return [x.line - LINE + 1, x.col, m[1]]; })
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
};

test('#11591 the sensitivity list and the operand, each at its own line, as XST', () => {
  assert.deepEqual(errors('process (a, q) begin\n  q <= a and\n    not q;\nend process;'), [[1, 13, 'q'], [3, 9, 'q']]);
});

test('#11591 a sensitivity list alone reads the port: whole, a bit, a slice, in any case, with a label, over lines', () => {
  const DRIVE = '  q <= a; v <= "0000";\nend process;';
  assert.deepEqual(errors(`process (a, q) begin\n${DRIVE}`), [[1, 13, 'q']]);
  assert.deepEqual(errors(`process (v(1), a) begin\n${DRIVE}`), [[1, 10, 'v']]);
  assert.deepEqual(errors(`process (a, v(2 downto 1)) begin\n${DRIVE}`), [[1, 13, 'v']]);
  assert.deepEqual(errors(`lb : process (a, -- q\n  Q) begin\n${DRIVE}`), [[2, 3, 'q']]);
  assert.deepEqual(errors(`postponed process (a, q, v) begin\n${DRIVE}`), [[1, 23, 'q'], [1, 26, 'v']]);
  // (a wait's list; its condition)
  assert.deepEqual(errors("process begin\n  q <= a;\n  wait on b,\n    q;\nend process;"), [[4, 5, 'q']]);
  assert.deepEqual(errors("process begin\n  q <= a;\n  wait until b = '1' and\n    q = '1';\nend process;"), [[4, 5, 'q']]);
});

test('#11591 a statement that reads the port, at the line that names it; one message a process, the first reading\'s', () => {
  for (const [body, want] of Object.entries({
    'q <= a;\nn <= b and -- q\n  q;': [[3, 3, 'q']],
    "q <= a;\nn <= b when a = '1' else\n  q;": [[3, 3, 'q']],
    "q <= a;\nwith q select n <=\n  a when '1',\n  b when others;": [[2, 6, 'q']],
    'v <= "0000";\nm(3 downto 1) <= v(3 downto 1);\nm(0) <= a and\n  v(0);': [[2, 18, 'v'], [4, 3, 'v']],
    "process (a, b) begin\n  q <= a;\n  if a = '1'\n    and q = '1' then\n    n <= q;\n  end if;\nend process;": [[4, 9, 'q']],
    "process (a, b) begin\n  q <= a;\n  if a = '1' then n <= a;\n  elsif b = '1' and\n    q = '1' then n <= b;\n  end if;\nend process;": [[5, 5, 'q']],
    "process (a, b) begin\n  q <= a;\n  case\n    q is\n    when '1' => n <= a;\n    when others => n <= b;\n  end case;\nend process;": [[4, 5, 'q']],
    "process (a, b) begin\n  v <= \"0000\";\n  for i in 0 to 3 loop\n    m(i) <= a or\n      v(i);\n  end loop;\nend process;": [[5, 7, 'v']],
  })) assert.deepEqual(errors(body), want, body);
});

test('#11591 what is not a reading: the target, a variable of the name, the length, a string and a comment; VHDL-2008', () => {
  for (const body of [
    'process (a) begin\n  q <= a; -- q\nend process;',
    'process (a)\n  variable q : std_logic;\nbegin\n  q := a;\n  n <= q;\nend process;',
    "process (a) begin\n  for i in 0 to v'length - 1 loop v(i) <= a; end loop;\nend process;",
    'process (a) begin\n  q <= a;\n  report "q";\nend process;',
  ]) assert.deepEqual(errors(body), [], body);
  assert.deepEqual(errors('process (a, q) begin\n  q <= a and\n    not q;\nend process;', { vhdl2008: true }), []);
  // (the port through a signal, as the quick fix writes it)
  assert.deepEqual(errors('process (a, q_int) begin\n  q_int <= a and not q_int;\nend process;\nq <= q_int;', { decl: 'signal q_int : std_logic;' }).length, 0);
});

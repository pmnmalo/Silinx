// Test helper (not a test file): functions, procedures, processes and tasks that leave their loops early (#10732, #10742), each
// an output y<i> of one design of an input c (5 downto 0), with its value worked out here: test/synth-leave.test.js (the
// synthesis against the simulator), test/ise/language.test.js (XST, a design of each: vhdlOf).
const bit = (c, i) => (c >> i) & 1;
const first = (c, none) => { for (let i = 0; i < 6; i++) if (bit(c, i)) return i; return none; };
const last = (c) => { for (let i = 5; i > 0; i--) if (bit(c, i)) return i; return 0; };
const zeros = (c) => 6 - [0, 1, 2, 3, 4, 5].reduce((n, i) => n + bit(c, i), 0);
const pairs = (c) => { let r = 0; for (let i = 0; i < 3; i++) { const p = (c >> (2 * i)) & 3; if (p === 3) return i; if (p === 2) r++; } return r + 4; };
const both = (c) => { for (let i = 0; i < 6; i++) { if (bit(c, i)) return i; if (bit(c, 5) && i === 2) return 7; } return 1; };
const skips = (c) => { let r = 0; for (let i = 0; i < 6; i++) { if (i === 2) continue; if (bit(c, i)) return i; r++; } return r; };
const nested = (c) => { const i = first(c, -1); return i < 0 ? 3 : i + 1; };
const nextOuter = (c) => { let r = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { if (bit(c, 2 * i + j)) break; r++; } return r; };

// a function's body (r its integer, from 0; p two bits) and its value; `xst`: the error XST
// refuses it with, a limit of its own, not VHDL's: no reference for that form, whose value is this file's and the simulator's
const FUNCTIONS = [
  ["for i in 5 downto 1 loop if v(i) = '1' then return i; end if; end loop; return 0;", last],
  ["for i in 0 to 5 loop if v(i) = '1' then return r; end if; r := r + 1; end loop; r := r + 1; return r;", (c) => first(c, 7)],
  ["for i in 0 to 2 loop for j in 0 to 1 loop if v(2 * i + j) = '1' then return 2 * i + j + 1; end if; end loop; r := r + 1; end loop; return r;", nested],
  ['for i in 0 to 2 loop p := v(2 * i + 1 downto 2 * i); case p is when "11" => return i; when "10" => r := r + 1; when others => null; end case; end loop; return r + 4;', pairs],
  ["for i in 0 to 5 loop if v(i) = '1' then return i; end if; if v(5) = '1' and i = 2 then r := 6; exit; end if; end loop; return r + 1;", both, { xst: ["Xst:823", "'Return' statement must be the last statement in a function"] }],
  ["for i in 0 to 5 loop if i = 2 then next; end if; if v(i) = '1' then return i; end if; r := r + 1; end loop; return r;", skips],
  ["for i in 0 to 5 loop if v(i) = '1' then exit; end if; r := r + 1; end loop; return r;", (c) => first(c, 6)],
  ["for i in 0 to 5 loop exit when v(i) = '1'; r := r + 1; end loop; return r;", (c) => first(c, 6)],
  ["for i in 0 to 5 loop next when v(i) = '1'; r := r + 1; end loop; return r;", zeros],
  ["o : for i in 0 to 2 loop for j in 0 to 1 loop if v(2 * i + j) = '1' then exit o; end if; r := r + 1; end loop; end loop; return r;", (c) => first(c, 6)],
  ["o : for i in 0 to 2 loop for j in 0 to 1 loop next o when v(2 * i + j) = '1'; r := r + 1; end loop; end loop; return r;", nextOuter],
];
// a procedure's body (r its out parameter, n its integer, from 0) and the value it gives
const NO_RETURN = { xst: ['Xst:822', "'Return' statement not allowed for procedures."] };
const PROCEDURES = [
  ["r := 7; if v(0) = '1' then return; end if; r := 1;", (c) => (bit(c, 0) ? 7 : 1), NO_RETURN],
  ["r := 7; for i in 0 to 5 loop if v(i) = '1' then r := i; return; end if; end loop; r := 6;", (c) => first(c, 6), NO_RETURN],
  ["r := 7; for i in 0 to 5 loop if v(i) = '1' then return; end if; r := n; n := n + 1; end loop;", (c) => (c ? first(c, 0) || 8 : 6) - 1, NO_RETURN],
];
// a process's statements (r its variable, given to the output)
const PROCESSES = [
  ["r := 0; for i in 0 to 5 loop exit when c(i) = '1'; r := r + 1; end loop;", (c) => first(c, 6)],
  ["r := 0; o : for i in 0 to 2 loop for j in 0 to 1 loop if c(2 * i + j) = '1' then exit o; end if; r := r + 1; end loop; end loop;", (c) => first(c, 6)],
  // a procedure that returns called in each turn: the loop goes on
  ["r := 0; for i in 0 to 5 loop one(c(i), r); end loop;", (c) => 6 - zeros(c), NO_RETURN],
];
export const VHDL_CASES = [...FUNCTIONS, ...PROCEDURES, ...PROCESSES];
const at = [FUNCTIONS.length, FUNCTIONS.length + PROCEDURES.length];
const output = (i, body) => `  process (c)\n    variable r : integer range 0 to 7;\n  begin\n    ${body}\n    y${i} <= std_logic_vector(to_unsigned(r, 3));\n  end process;\n`;
/** The VHDL design `leave` of the cases `only` (their numbers), all of them by default. */
export function vhdlOf(only = VHDL_CASES.map((_, i) => i)) {
  const pick = (list, from, f) => list.map(([x], k) => (only.includes(from + k) ? f(x, k, from + k) : '')).join('');
  return `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity leave is
  port (c : in std_logic_vector(5 downto 0)${only.map((i) => `;\n        y${i} : out std_logic_vector(2 downto 0)`).join('')});
end leave;

architecture rtl of leave is
${pick(FUNCTIONS, 0, (x, k) => `  function f${k}(v : std_logic_vector(5 downto 0)) return integer is\n    variable r : integer range 0 to 15 := 0;${/\bp\b/.test(x) ? '\n    variable p : std_logic_vector(1 downto 0);' : ''}\n  begin\n    ${x}\n  end f${k};\n`)}${pick(PROCEDURES, at[0], (x, k) => `  procedure p${k}(v : in std_logic_vector(5 downto 0); r : out integer) is\n    variable n : integer range 0 to 15 := 0;\n  begin\n    ${x}\n  end p${k};\n`)}${pick(PROCESSES, at[1], (x) => (/\bone\(/.test(x) ? "  procedure one(b : in std_logic; r : inout integer) is\n  begin\n    if b = '0' then return; end if;\n    r := r + 1;\n  end one;\n" : ''))}begin
${pick(FUNCTIONS, 0, (x, k, i) => output(i, `r := f${k}(c);`))}${pick(PROCEDURES, at[0], (x, k, i) => output(i, `p${k}(c, r);`))}${pick(PROCESSES, at[1], (x, k, i) => output(i, x))}end rtl;
`;
}
export const VHDL = vhdlOf();

// SystemVerilog: a function's body, a task's, and statements of an always (r an integer; its result)
const SV_FUNCTIONS = [
  ['for (int i = 5; i > 0; i--) if (v[i]) return i; return 0;', last],
  ['for (int i = 0; i < 6; i++) begin if (v[i]) return r; r = r + 1; end r = r + 1; return r;', (c) => first(c, 7)],
  ['for (int i = 0; i < 3; i++) begin for (int j = 0; j < 2; j++) if (v[2*i+j]) return 2*i + j + 1; r = r + 1; end return r;', nested],
  ['for (int i = 0; i < 3; i++) case (v[2*i +: 2]) 3: return i; 2: r = r + 1; default: ; endcase return r + 4;', pairs],
  ['for (int i = 0; i < 6; i++) begin if (v[i]) return i; if (v[5] && i == 2) begin r = 6; break; end end return r + 1;', both],
  ['for (int i = 0; i < 6; i++) begin if (i == 2) continue; if (v[i]) return i; r = r + 1; end return r;', skips],
  ['for (int i = 0; i < 6; i++) begin if (v[i]) continue; r = r + 1; end return r;', zeros],
  // the loop's variable after a break: as it was then
  ['integer k; for (k = 0; k < 6; k = k + 1) if (v[k]) break; return k;', (c) => first(c, 6)],
];
const SV_TASKS = [['r = 7; for (int i = 0; i < 6; i++) if (v[i]) begin r = i; return; end r = 6;', (c) => first(c, 6)]];
const SV_ALWAYS = [['r = 0; for (int i = 0; i < 6; i++) begin if (c[i]) break; r = r + 1; end', (c) => first(c, 6)]];
export const SV_CASES = [...SV_FUNCTIONS, ...SV_TASKS, ...SV_ALWAYS];
const always = (i, body) => `  always_comb begin : b${i}\n    integer r;\n    ${body}\n    y${i} = r[2:0];\n  end\n`;
export const SYSTEMVERILOG = `module leave(input logic [5:0] c${SV_CASES.map((_, i) => `, output logic [2:0] y${i}`).join('')});
${SV_FUNCTIONS.map(([x], i) => `  function automatic integer f${i}(input [5:0] v);\n    ${x.startsWith('integer') ? x.replace(';', ';\n   ') : `integer r;\n    r = 0; ${x}`}\n  endfunction\n`).join('')}${SV_TASKS.map(([x], i) => `  task automatic t${i}(input [5:0] v, output integer r);\n    ${x}\n  endtask\n`).join('')}
${SV_FUNCTIONS.map((_, i) => always(i, `r = f${i}(c);`)).join('')}${SV_TASKS.map((_, i) => always(SV_FUNCTIONS.length + i, `t${i}(c, r);`)).join('')}${SV_ALWAYS.map(([x], i) => always(SV_FUNCTIONS.length + SV_TASKS.length + i, x)).join('')}endmodule
`;

/** The first wrong value of each case, of get(c, i), its output y<i> for the input c. */
export const wrongOf = (cases, get) => cases.flatMap(([s, f], i) => Array.from({ length: 64 }, (_, c) => [c, get(c, i), f(c)])
  .filter(([, got, want]) => got !== want).slice(0, 1).map(([c, got, want]) => `y${i}: ${got}, not ${want}, for ${c}: ${s}`));

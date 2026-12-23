// The faults the writers' random comparisons (#9760, test/corpus/writers.mjs) find that have an open issue: they do not
// fail a run, which counts them with their issue's number. An entry:
//   issue   its number
//   probe   a design of its own that fails by it: checked at the start of every run, and once it no longer fails (the
//           fault corrected) the entry hides nothing any more, and the run says to remove it
//   is      (design, result) => whether a reduced design's failure is this one: as narrow as the fault allows, as it
//           hides any other of the same shape; the first entry that takes it gives its number
// A probe of each kind (one that no entry uses now stays for the next).
const verilog = (ports, body) => ({ lang: 'verilog', path: 't.v', top: 't', clock: null, reset: null, text: `module t(${ports});\n${body}\nendmodule\n` });
const vhdl = (ports, body) => ({ lang: 'vhdl', path: 't.vhd', top: 't', clock: null, reset: null,
  text: `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity t is port (${ports}); end t;\narchitecture r of t is begin\n${body}\nend r;\n` });
const c = (ret, params, body, args) => ({ lang: 'c', path: 't.c', top: 'top',
  text: `#include <stdio.h>\n#include <math.h>\n${ret} top(${params}, int *o) {\n  *o = 1;\n${body}\n}\nint main(void) {\n  int o;\n  ${ret} y = top(${args}, &o);\n  printf("%.17g %d\\n", (double)y, o);\n  return 0;\n}\n` });

export const KNOWN_TRANSLATE = [
  // (the simulator's, either way: a slice of a signed beside "1000")
  { issue: 9952, probe: vhdl('c : in signed(4 downto 0); y : out std_logic', `  y <= '1' when c(3 downto 0) = "1000" else '0';`),
    is: (d, r) => { const t = d.lang === 'vhdl' ? d.text : r.report; return r.kind === 'value' && /: in signed\(/.test(t) && /\w\(\d+ downto \d+\) \/?= "1[01]*"/.test(t); } },
];

export const KNOWN_C_MODEL = [];

export const KNOWN_HLS = [];

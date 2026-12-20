// Verilog conformance: SystemVerilog's string (#8782, #8664 phase 1; IEEE 1800-2017 6.16), declared, assigned,
// compared, concatenated, indexed, passed to functions and tasks, held in arrays, and its methods. The references: the
// values the standard gives for its methods (6.16.1–6.16.15), and the same operations computed in JavaScript on
// random text (compare, icompare, substr, toupper, tolower, getc, putc); synthesis refuses it, Check Syntax reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';

// a SystemVerilog test bench's printed lines, its warnings (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('string variables: declared with and without a value, assigned, concatenated, replicated, compared as text', () => {
  assert.deepEqual(run(`module tb;
  string s = "abc", t, e;
  initial begin
    t = "xyz";
    s = {s, "def"};
    $display("[%s] [%s] [%s] %0d %0d", s, t, e, s.len(), e.len());
    $display("%0d %0d %0d %0d %0d %0d", s == "abcdef", s != t, s < t, t <= s, t > s, s >= "abd");
    $display("%0d %0d", e == "", "B" < "a");
    t = {3{"ab"}}; $display("%s", t);
    t = {2{s}}; $display("%s %0d", t, t.len());
    t = {s, 8'h21, "-", t.substr(0, 1)}; $display("%s", t);
  end
endmodule`), [
    '[abcdef] [xyz] [] 6 0',
    '1 1 1 0 1 0',
    '1 1',
    'ababab',
    'abcdefabcdef 12',
    'abcdef!-ab',
  ]);
});

test("an integral value assigned to a string: its bytes as characters, the zero bytes dropped (6.16)", () => {
  assert.deepEqual(run(`module tb;
  string s;
  initial begin
    s = 16'h4142; $display("[%s] %0d", s, s.len());
    s = 32'h00430044; $display("[%s] %0d", s, s.len());
    s = 0; $display("[%s] %0d", s, s.len());
  end
endmodule`), ['[AB] 2', '[CD] 2', '[] 0']);
});

test('the methods with the values IEEE 1800-2017 6.16 gives', () => {
  assert.deepEqual(run(`module tb;
  string s, u;
  integer n;
  real r;
  initial begin
    s = "Hello";
    $display("%0d %0d %0d %0d", s.len(), s.getc(0), s.getc(4), s.getc(5));
    $display("%s %s %s", s.toupper(), s.tolower(), s);
    s.putc(0, "J"); $display("%s", s);
    s.putc(9, "x"); s.putc(1, 0); $display("%s", s);
    $display("%0d %0d %0d %0d", s.compare("Jello"), s.compare("Jellz"), s.compare("Jell"), s.icompare("jELLO"));
    $display("[%s] [%s] [%s] [%s]", s.substr(1, 3), s.substr(0, 0), s.substr(3, 1), s.substr(2, 9));
    u = "123abc"; $display("%0d", u.atoi());
    u = "-42"; $display("%0d", u.atoi());
    u = "1_000"; $display("%0d", u.atoi());
    u = "abc"; $display("%0d", u.atoi());
    u = "ff"; $display("%0d", u.atohex());
    u = "17"; $display("%0d", u.atooct());
    u = "1010"; $display("%0d", u.atobin());
    u = "2.5e1x"; r = u.atoreal(); $display("%f", r);
    n = -42; u.itoa(n); $display("%s", u);
    u.hextoa(255); $display("%s", u);
    u.octtoa(8); $display("%s", u);
    u.bintoa(5); $display("%s", u);
    u.realtoa(1.5); $display("%s", u);
  end
endmodule`), [
    '5 72 111 0',
    'HELLO hello Hello',
    'Jello',
    'Jello',
    '0 -1 1 0',
    '[ell] [J] [] []',
    '123', '-42', '1000', '0', '255', '15', '10', '25.000000',
    '-42', 'ff', '10', '101', '1.5',
  ]);
});

test('s[i] reads a byte; strings in arrays, as function arguments and results, from $sformatf', () => {
  assert.deepEqual(run(`module tb;
  string names[3];
  string s;
  function automatic string greet(string who, int n);
    return {"hi ", who, $sformatf("#%0d", n)};
  endfunction
  task automatic show(input string t); $display("[%s]", t); endtask
  initial begin
    names[0] = "ann"; names[1] = "bo"; names[2] = "";
    for (int i = 0; i < 3; i++) $display("%0d %s %0d", i, names[i], names[i].len());
    $display("%0d %s %0d", names[0].len(), names[1][1], names[1][1]);
    s = greet(names[1], 7); show(s); show("lit");
    s = $sformatf("%0d-%s", 12, "x"); $display("%s %0d", s, s == "12-x");
  end
endmodule`), ['0 ann 3', '1 bo 2', '2  0', '3 o 111', '[hi bo#7]', '[lit]', '12-x 1']);
});

test('compare, icompare, substr, toupper, tolower, getc and putc against JavaScript on random text', () => {
  let seed = 8782;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const word = () => Array.from({ length: rnd(6) }, () => 'aAbBz_9'[rnd(7)]).join('');
  const cases = Array.from({ length: 40 }, () => ({ a: word(), b: word(), i: rnd(7) - 1, j: rnd(7) - 1 }));
  const sign = x => (x < 0 ? -1 : x > 0 ? 1 : 0);
  const lines = cases.map(({ a, b, i, j }) =>
    `    a = "${a}"; b = "${b}"; c = a; c.putc(${i}, "#"); $display("%0d %0d %0d [%s] %s %s %0d [%s]", a.compare(b), a.icompare(b), a < b, a.substr(${i}, ${j}), a.toupper(), a.tolower(), a.getc(${i}), c);`);
  const out = run(`module tb;\n  string a, b, c;\n  initial begin\n${lines.join('\n')}\n  end\nendmodule`);
  assert.deepEqual(out, cases.map(({ a, b, i, j }) => {
    const sub = i < 0 || j < i || j >= a.length ? '' : a.slice(i, j + 1);
    const put = i < 0 || i >= a.length ? a : a.slice(0, i) + '#' + a.slice(i + 1);
    const ch = i < 0 || i >= a.length ? 0 : a.charCodeAt(i);
    return `${sign(a < b ? -1 : a > b ? 1 : 0)} ${sign(a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0)} ${+(a < b)} [${sub}] ${a.toUpperCase()} ${a.toLowerCase()} ${ch} [${put}]`;
  }));
});

test("a method used where it does not fit, or one a string has not: the elaboration's errors", () => {
  const msgs = text => diags({ 't.sv': `module tb; string s; integer n; initial begin ${text} end endmodule` }).map(d => d.message);
  assert.deepEqual(msgs('n = s.size();'), ["'size' is not a method of a string (len, getc, putc, toupper, tolower, compare, icompare, substr, atoi, atohex, atooct, atobin, atoreal, itoa, hextoa, octtoa, bintoa, realtoa)"]);
  assert.deepEqual(msgs('n = s.substr(1);'), ["a string's substr() takes 2 arguments"]);
  assert.deepEqual(msgs('n = s.len(1);'), ["a string's len() takes no arguments"]);
  assert.deepEqual(msgs('n = s.itoa(1);'), ["a string's itoa() changes it: a statement, not a value"]);
  assert.deepEqual(msgs('s.len();'), ["a string's len() gives a value: use it in an expression"]);
});

test('a net named string in a Verilog-2001 design is still a net', () => {
  assert.deepEqual(sim(`module tb; wire string; assign string = 1; initial #1 $display("%0d", string); endmodule`).out, ['1']);
});

test('synthesis refuses a string; Check Syntax reads one, and warns of it in a .v file', () => {
  const text = 'module q(output [7:0] y); string s = "ab"; assign y = s.len(); endmodule';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /a SystemVerilog string cannot be synthesized: it belongs to a test bench/);
  const tb = 'module tb; string s = "a"; initial $display("%s %0d", s, s.len()); endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }), { diags: [], info: ['Elaborating module <tb>: 1 signal, 1 process.'] });
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct 'string' in a Verilog file: rename it .sv"]);
});

test('#8812 a string parameter takes a literal as its text, and a string function returns it (it returned "")', () => {
  assert.deepEqual(run(`module tb;
  string q[$];
  function automatic string echo(string v); return v; endfunction
  function automatic void put(string v); q.push_back(v); endfunction
  function automatic string first(); return q[0]; endfunction
  function automatic string hex(); return 16'h4142; endfunction
  string w;
  initial begin
    put("x");
    w = echo("abc");
    $display("[%s] [%s] [%s] %0d", echo("e"), first(), hex(), w.len());
  end
endmodule
`), ['[e] [x] [AB] 3']);
});


// #9155: a case on a string compares its items' text, as == does (IEEE 1800-2017 12.5): before, the first item ran
// whatever the string (UVM's uvm_string_to_verbosity, +UVM_VERBOSITY, #9140)
test('#9155 a case on a string: the item of its text, the default when none; in a function, an initial, a unique case', () => {
  assert.deepEqual(run(`module tb;
  function automatic int f(string s);
    case (s) "A": return 1; "B", "BB": return 2; "LONGER": return 3; default: return 0; endcase
  endfunction
  string s = "B";
  initial begin
    $display("%0d %0d %0d %0d %0d %0d", f("A"), f("B"), f("BB"), f("LONGER"), f("Z"), f(""));
    case (s) "A": $display("A"); "B": $display("B"); default: $display("other"); endcase
    s = "none";
    unique case (s) "A": $display("A"); "none": $display("none"); endcase
  end
endmodule
`), ['1 2 2 3 0 0', 'B', 'none']);
});

// SystemVerilog: one character of a string assigned, s[i] = c (IEEE 1800-2017 6.16, table 6-9, #11140): as s.putc(i, c). The
// values are Icarus Verilog 13.0's where it takes the case (a variable's), the standard's in the others.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const run = (body, decl = '') => outW({ 't.sv': `module tb; string s = "hello"; ${decl} initial begin ${body} end endmodule` });

test('#11140 the issue\'s cases: from the first character, a number or a literal', () => {
  assert.deepEqual(run('s[1] = 8\'h61; $display("%s", s); s[0] = 8\'h4a; $display("%s", s);'), ['hallo', 'Jallo']);
  assert.deepEqual(run('s[0] = "J"; $display("%s", s); s[1] = "a"; $display("%s", s);'), ['Jello', 'Jallo']);
});

test('#11140 a variable index, one character from another, in a loop; out of range or a 0: as it was; a copy is its own', () => {
  assert.deepEqual(run(`i = 2; s[i] = "L"; s[i + 1] = s[0]; $display("%s", s); s[9] = "x"; s[-1] = "x"; s[1] = 0; $display("%s", s); c = "w"; s[i - 2] = c + 1; $display("%s", s);
    for (i = 0; i < s.len(); i = i + 1) s[i] = s[i] | 8'h20; z = s; z[0] = "Z"; $display("%s %s", s, z);`, 'string z; int i; reg [7:0] c;'),
  ['heLho', 'heLho', 'xeLho', 'xelho Zelho']);
});

test('#11140 of a string in an array, a queue, a structure, a class, a function\'s argument; += and ++; the last 8 bits of a wider value', () => {
  assert.deepEqual(outW({ 't.sv': `module tb; string a[2]; string q[$]; typedef struct { string n; int k; } st; st r;
  class C; string p = "abc"; function void f(); p[2] = "Z"; endfunction endclass C c;
  function automatic string up(string x); x[0] = x[0] - 8'd32; return x; endfunction
  initial begin a[1] = "xyz"; a[1][0] = "Q"; r.n = "rst"; r.n[1] = "S"; c = new; c.f(); c.p[0] = "A"; q.push_back("foo"); q[0][2] = "x"; $display("%s %s %s %s %s", a[1], r.n, c.p, q[0], up("word"));
    a[0] = "abc"; a[0][0] += 1; a[0][1]++; a[0][2] = "AB"; $display("%s", a[0]); end endmodule` }), ['Qyz rSt AbZ fox Word', 'bcB']);
});

test('#11140 where it is not taken: an error with its reason, in Portuguese too', () => {
  const err = body => diags({ 't.sv': `module tb; string s = "abc"; reg [7:0] b; task g(output [7:0] o); o = "x"; endtask\ninitial begin ${body} end endmodule` }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  const alone = 'a character of a string is assigned on its own, s[i] = c: not here', once = 'a character of a string is assigned with =, at once: not with <= nor with a delay';
  assert.deepEqual(err('{s[0], b} = "AB";'), [`error 2: ${alone}`]);
  assert.deepEqual(err('g(s[0]);'), [`error 2: ${alone}`]);
  assert.deepEqual(err('s[0][3] = 1;'), [`error 2: ${alone}`]);
  assert.deepEqual(err('s[0] <= "A";'), [`error 2: ${once}`]);
  assert.deepEqual(err('s[0] = #1 "A";'), [`error 2: ${once}`]);
  assert.equal(hdlText(alone), 'um carácter de uma string é atribuído sozinho, s[i] = c: não aqui');
  assert.equal(hdlText(once), 'um carácter de uma string é atribuído com =, logo: nem com <= nem com um atraso');
});

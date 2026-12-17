// A SystemVerilog test bench's strings, queues, dynamic and associative arrays in its waves (#8782, #8664 phase 1):
// recorded as they change (a write of the same value no change), shown as text by svText ("hi", '{3, 4},
// '{"a":1}), written to the VCD as strings. The references: the values the test bench wrote, by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim } from './lang-util.js';
import { toVCD } from '../core/simulator.js';
import * as V from '../core/values.js';

const TB = `module tb;
  string s;
  int q[$];
  byte d[];
  int m[string];
  string names[int];
  initial begin
    s = "hi there"; q.push_back(3); m["b"] = 1; m["a"] = -2; names[10] = "x"; names[-1] = "y";
    #5 s = "yo"; q.push_back(4); d = new[2];
    #1 q[0] = 3; m["a"] = -2;
    #1 q.delete(); d[1] = -1;
  end
endmodule`;

const waves = () => {
  const r = sim({ 't.sv': TB });
  return { r, w: Object.fromEntries(r.design.signals.map(g => [g.name, g.wave.t.map((t, i) => `${t / 1000}: ${V.svText(g.wave.v[i], g.t)}`)])) };
};

test("a test bench's strings, queues and associative arrays recorded as they change, shown as text", () => {
  assert.deepEqual(waves().w, {
    s: ['0: "hi there"', '5: "yo"'],
    q: ["0: '{3}", "5: '{3, 4}", "7: '{}"],
    d: ["0: '{}", "5: '{x, x}", "7: '{x, -1}"],   // (byte's default x: the simulator's 4-state byte, noted on #8782)
    m: [`0: '{"a":-2, "b":1}`],
    names: [`0: '{-1:"y", 10:"x"}`],
  });
});

test('#8782 an element written in place: the earlier wave values keep theirs; an associative array rewritten with its value: no change', () => {
  const { w } = waves();
  assert.equal(w.d[1], "5: '{x, x}");
  assert.deepEqual(w.m, [`0: '{"a":-2, "b":1}`]);
});

test("svText: x elements, a queue of strings, a value with no type", () => {
  assert.equal(V.svText([V.allX(8, true), V.fromInt(-3, 8, true)], { kind: 'queue', elem: { kind: 'int', w: 8, s: true } }), "'{x, -3}");
  assert.equal(V.svText([{ str: 'a"b' }, { str: '' }], { kind: 'queue', elem: { kind: 'str' } }), `'{"a\\"b", ""}`);
  assert.equal(V.svText(V.fromInt(200, 8, false), null), '200');
  assert.equal(V.isSvType({ kind: 'int' }), false);
});

test('the VCD writes them as strings, their white space escaped', () => {
  const { r } = waves();
  const vcd = toVCD(r.design, r.sim).split('\n').filter(l => !l.startsWith('$date'));
  assert.deepEqual(vcd.filter(l => l.startsWith('$var')), ['$var string 1 ! s $end', '$var string 1 " q $end', '$var string 1 # d $end',
    '$var string 1 $ m $end', '$var string 1 % names $end']);
  assert.deepEqual(vcd.slice(vcd.indexOf('#5000')), ['#5000', 's"yo" !', `s'{3,\\x204} "`, `s'{x,\\x20x} #`, '#7000', `s'{} "`, `s'{x,\\x20-1} #`, '']);
});

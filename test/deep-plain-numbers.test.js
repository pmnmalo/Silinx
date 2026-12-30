// VHDL processes on plain numbers (sim-fast.js, #10578) whose expressions or statements nest deep (#11920): one of 2000 terms overflowed
// the stack at the simulation's start. Past 100 levels a statement is the interpreter's: each form simulates as by the interpreter alone,
// short of the limit, about it and far past it, and with a stack as small as a browser's worker may have.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const rep = (n, open, close, inner) => open.repeat(n) + inner + close.repeat(n);
const terms = (n, f, sep) => Array.from({ length: n }, (_, i) => f(i)).join(sep);
// n -> the process's statements: y of a and b
const FORMS = {
  'a sum': n => `y <= ${terms(n, () => 'a', ' + ')};`,
  'a sum, from the right': n => `y <= ${rep(n, '(a + ', ')', 'b')};`,
  'a condition of many ands': n => `if ${terms(n, i => `a /= ${i + 10}`, ' and ')} then y <= a; else y <= b; end if;`,
  'a variable': n => `v := ${terms(n, () => 'b', ' - ')}; y <= v;`,
  'an index': n => `y <= t((${terms(n, () => 'a', ' + ')}) mod 4);`,
  'conversions': n => `y <= ${rep(n, 'integer(', ')', 'a')};`,
  "functions' arguments": n => `y <= ${rep(n, 'next1(', ')', 'a')};`,
  "a function's sum": () => 'y <= long(a);',
  'if in if': n => `y <= b; ${rep(n, 'if a /= 200 then ', ' end if; ', 'y <= a;')}`,
  'if in else': n => rep(n, 'if a = 201 then y <= b; else ', ' end if; ', 'y <= a;'),
  'case in case': n => `y <= b; ${rep(n, 'case a is when 201 => null; when others => ', ' end case; ', 'y <= a;')}`,
  'a long elsif chain': n => `if a = 1000 then y <= 1; ${terms(n, i => `elsif a = ${i} then y <= ${i * 2};`, ' ')} else y <= b; end if;`,
  'a deep statement beside others': n => `y <= a; if b = 9 then y <= ${terms(n, () => 'a', ' + ')}; end if;`,
};
const design = (body, n) => `entity t is end;
architecture x of t is
  signal a, b, y : integer := 1;
  type tab is array (0 to 3) of integer; constant t : tab := (5, 6, 7, 8);
  function next1(x : integer) return integer is begin return x + 1; end;
  function long(x : integer) return integer is begin return ${terms(n, () => 'x', ' + ')}; end;
begin
  p : process (a, b) variable v : integer; begin ${body(n)} end process;
  process begin
    for i in 0 to 12 loop a <= i; b <= 21 - i; wait for 1 ns; report integer'image(y); end loop;
    wait;
  end process;
end;
`;
// the log, and how many runs of p were made on numbers
function run(text, options) {
  const lib = compile([{ path: 't.vhd', lang: 'vhdl', text }]), d = elaborate(lib, 't'), sim = new Simulator(d, options);
  sim.run(1e9);
  assert.deepEqual([...lib.errors, ...d.diags].map(m => m.message), []);
  return { log: sim.log.map(l => `${l.time} ${l.kind} ${l.text}`), made: sim.rts.reduce((n, r) => n + (r.fast?.made ?? 0), 0), lost: sim.rts.flatMap(r => r.fast?.lost ?? []) };
}

// (statements, parentheses and calls nest up to the parser's 256)
const CHAINS = ['a sum', 'a condition of many ands', 'a variable', 'an index', "a function's sum", 'a long elsif chain', 'a deep statement beside others'];
test('#11920 deep expressions and statements: the interpreter\'s results, short of the limit, about it and past it', () => {
  for (const [name, body] of Object.entries(FORMS)) for (const n of [5, 48, 49, 50, 51, 98, 99, 100, 101, 102, 120, ...(CHAINS.includes(name) ? [2000] : [])]) {
    const text = design(body, n), on = run(text), by = run(text, { numbers: false });
    assert.equal(on.log.filter(l => / note /.test(l)).length, 13, `${name}, ${n}`);
    assert.deepEqual(on.log, by.log, `${name}, ${n}`);
    if (n === 5) assert.ok(on.made > 10 && !on.lost.length, `${name}: on numbers when it is short (${on.made} runs; ${on.lost})`);
  }
});
test('#11920 what is too deep alone is left to the interpreter: the rest of the process, and an elsif chain, stay on numbers', () => {
  const beside = run(design(FORMS['a deep statement beside others'], 2000));
  assert.deepEqual([beside.lost, beside.made > 10], [['asg: nested too deep'], true]);
  const chain = run(design(FORMS['a long elsif chain'], 2000));
  assert.deepEqual([chain.lost, chain.made > 10], [[], true]);
});
test('#11920 functions that each call the next, long sums in all: their depths count together', () => {
  // (8 functions; of 12 terms they fit the limit together, of 60 each fits it alone and all of them do not, of 200 none does)
  const nested = n => design(() => 'y <= f7(a);', 1).replace('begin\n  p :', () => `${Array.from({ length: 8 }, (_, i) => `  function f${i}(x : integer) return integer is begin return ${i ? `f${i - 1}(x) + ` : ''}${terms(n, () => 'x', ' + ')}; end;`).join('\n')}\nbegin\n  p :`);
  for (const [n, onNumbers] of [[5, true], [60, false], [200, false]]) {
    const on = run(nested(n));
    assert.deepEqual(on.log, run(nested(n), { numbers: false }).log, `${n} terms`);
    assert.deepEqual([n, on.made > 10], [n, onNumbers]);
    assert.match(on.log[2], new RegExp(` note ${2 * 8 * n}$`));
  }
});
test('#11920 with a stack of 0.5 MB, as a browser\'s worker may have', { timeout: 60000 }, async () => {
  const source = `import { workerData, parentPort } from 'node:worker_threads';
    const { compile, elaborate } = await import(workerData.compile), { Simulator } = await import(workerData.simulator);
    const out = [];
    for (const text of workerData.texts) for (const numbers of [true, false]) {
      try { const s = new Simulator(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text }]), 't'), { numbers }); s.run(1e9); out.push(s.log.map(l => l.text).join()); } catch (e) { out.push(e.message); }
    }
    parentPort.postMessage(out);`;
  const names = Object.keys(FORMS), texts = names.map(k => design(FORMS[k], CHAINS.includes(k) ? 1000 : 48));
  const got = await new Promise((resolve, reject) => {
    const w = new Worker(new URL(`data:text/javascript,${encodeURIComponent(source)}`), { resourceLimits: { stackSizeMb: 0.5 }, workerData: {
      texts, compile: new URL('../core/compile.js', import.meta.url).href, simulator: new URL('../core/simulator.js', import.meta.url).href } });
    w.once('message', resolve); w.once('error', reject);
  });
  const want = texts.flatMap(text => { const l = run(text, { numbers: false }).log.map(x => x.replace(/^\S+ \S+ /, '')).join(); return [l, l]; });
  got.forEach((g, i) => assert.equal(g, want[i], `${names[i >> 1]}, ${i % 2 ? 'by the interpreter' : 'on numbers'}`));
});

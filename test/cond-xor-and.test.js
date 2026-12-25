// #10820: in a condition (a state diagram's, an ASM chart's decision, a Petri net's guard) an XOR or a | that is, with no
// parentheses, an operand of an AND of the Boolean notation is read otherwise than in a truth table, and a warning says
// so: in every spelling; none for && and &, nor with parentheses. Both readings said are the ones the condition's parser
// and the truth tables' give (random expressions); a condition Silinx writes never warns; no drawing of the repository
// does; the HDL as before, compiled with no warnings; Portuguese; the MCP's check_drawing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { actionWarnings, looseAndWarnings, parseCondition } from '../core/asm-expr.js';
import { NOTATIONS, showCond, writeCond } from '../core/cond-notation.js';
import { asmToFsm, evalCond, fsmToAsm, generateFsm, normalizeFsm, validateFsm } from '../core/fsm.js';
import { validate as validateAsm } from '../core/asm.js';
import { validatePetri } from '../core/petri.js';
import { parseExpr } from '../core/logic.js';
import { compile, elaborate } from '../core/compile.js';
import { randomVectors, runHdl, runModel } from './fsm-sim.js';
import { scratchEnv } from './server-helpers.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

const says = (s, read, table) => `${s} is read as ${read} here; in a truth table it is ${table}: write the parentheses`;
const W = says('a ^ b.c', '(a ^ b).c', 'a ^ (b.c)');

test('#10820 the warning in each spelling of the XOR, for |, and of the Boolean AND, both ways round', () => {
  for (const x of ['^', 'xor', 'XOR', '⊕', '|']) for (const n of ['.', '·', '⋅', '∧', 'and', 'AND']) {
    assert.deepEqual(looseAndWarnings(`a ${x} b ${n} c`), [says(`a ${x} b ${n} c`, `(a ${x} b) ${n} c`, `a ${x} (b ${n} c)`)]);
    assert.deepEqual(looseAndWarnings(`a ${n} b ${x} c`), [says(`a ${n} b ${x} c`, `a ${n} (b ${x} c)`, `(a ${n} b) ${x} c`)]);
  }
  assert.deepEqual(looseAndWarnings('a.b ^ c.d'), [says('a.b ^ c.d', 'a.(b ^ c).d', '(a.b) ^ (c.d)')]);
  assert.deepEqual(looseAndWarnings('a ^ b | c.d'), [says('a ^ b | c.d', '(a ^ b | c).d', 'a ^ b | (c.d)')]);
  assert.deepEqual(looseAndWarnings('a | b ^ c.d'), [says('a | b ^ c.d', '(a | b ^ c).d', 'a | b ^ (c.d)')]);
  // (the part of the condition it is in: an OR's operand, inside parentheses or a NOT; two of them)
  for (const s of ['x || a ^ b.c || d', 'a ^ b.c + d', '!(a ^ b.c)', '(a ^ b.c) == 1']) assert.deepEqual(looseAndWarnings(s), [W], s);
  assert.deepEqual(looseAndWarnings('a ^ b.c || p.q ^ r'), [W, says('p.q ^ r', 'p.(q ^ r)', '(p.q) ^ r')]);
});

test('#10820 none with parentheses, none for && and &, none without both', () => {
  for (const s of ['(a ^ b).c', 'a ^ (b.c)', '(a.b) ^ c', 'a ^ b && c', 'a && b ^ c', 'a ^ b & c', 'a & b ^ c', 'a | b && c', 'a | b & c', '(a | b).c', 'a | (b.c)', 'a | b | c', 'a or b.c', 'a ∨ b ∧ c', 'a.b.c', 'a ^ b ^ c', 'a.b + c ^ d', 'a.b || c ^ d', '(a ^ b) and (c xor d)', 'a and b', '', '1', 'a ^']) {
    assert.deepEqual(looseAndWarnings(s), [], s);
  }
});

// random expressions of the operators the two languages share
let seed = 11;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const NAMES = ['a', 'b', 'c', 'd'];
const expr = (d) => {
  if (!d || !rnd(4)) return `${rnd(4) ? '' : '/'}${NAMES[rnd(4)]}`;
  return Array.from({ length: 2 + rnd(3) }, () => (rnd(3) ? expr(0) : `(${expr(d - 1)})`)).reduce((s, x) => `${s}${['.', ' ^ ', ' + ', '.', ' ⊕ ', ' | '][rnd(6)]}${x}`);
};
const envs = Array.from({ length: 16 }, (_, k) => Object.fromEntries(NAMES.map((n, i) => [n, (k >> i) & 1])));
const asCond = (s) => { const r = parseCondition(s); assert.ok(r.ast, `${s}: ${r.error}`); return envs.map((e) => Number(evalCond(r.ast, Object.fromEntries(Object.entries(e).map(([k, v]) => [k, BigInt(v)])), () => 1))).join(''); };
// (a truth table's expression, its tree worked out here)
const bit = (x, e) => (x.t === 'var' ? e[x.name] : x.t === 'not' ? 1 - bit(x.a, e) : x.args.map((y) => bit(y, e)).reduce((p, q) => (x.t === 'and' ? p & q : x.t === 'or' ? p | q : p ^ q)));
const asTable = (s) => { const r = parseExpr(s); return envs.map((e) => bit(r.ast ?? r, e)).join(''); };

test('#10820 the two readings said are the condition\'s and the truth table\'s; no warning: both read the same', () => {
  let said = 0, silent = 0;
  for (let k = 0; k < 1500; k++) {
    const s = expr(2), ws = looseAndWarnings(s);
    if (!ws.length) { silent++; assert.equal(asCond(s), asTable(s), s); continue; }
    said++;
    for (const w of ws) {
      const [, text, read, table] = /^(.+) is read as (.+) here; in a truth table it is (.+): write/.exec(w);
      assert.equal(asCond(read), asCond(text), w);
      assert.equal(asTable(table), asTable(text), w);
    }
  }
  assert.ok(said > 200 && silent > 200, `${said} ${silent}`);
});

test('#10820 a condition Silinx writes, in every notation, never warns', () => {
  const tree = (d) => {
    if (!d || !rnd(5)) return { k: 'id', name: NAMES[rnd(4)] };
    if (!rnd(5)) return { k: 'un', op: ['!', '~'][rnd(2)], a: tree(d - 1) };
    return { k: 'bin', op: ['&&', '&', '^', '||', '|', '^', '&&', '=='][rnd(8)], a: tree(d - 1), b: tree(d - 1) };
  };
  for (let k = 0; k < 800; k++) {
    const ast = tree(4);
    for (const [id] of NOTATIONS) for (const width of [null, () => 1, () => 4]) for (const s of [showCond(ast, id, width), writeCond(ast, id, width)]) assert.deepEqual(looseAndWarnings(s), [], `${id}: ${s}`);
  }
});

const machine = (cond, extra = {}) => normalizeFsm({
  name: 'me', lang: 'vhdl', inputs: ['a', 'b', 'c'].map((name) => ({ name, width: 1 })), outputs: [{ name: 'z', width: 1, default: '0' }],
  states: [{ id: 's', name: 'S', x: 0, y: 0 }, { id: 'r', name: 'R', x: 200, y: 0, outputs: { z: '1' } }],
  transitions: [{ id: 't1', from: 's', to: 'r', cond }, { id: 't2', from: 'r', to: 's', cond: 'else' }], initial: 's', ...extra,
});
const warns = (list) => list.filter((d) => d.severity !== 'info');

test('#10820 Check State Diagram, the ASM chart\'s and the Petri net\'s; the conversions; in Portuguese', () => {
  const m = machine('a ^ b.c');
  assert.deepEqual(warns(validateFsm(m)), [{ severity: 'warning', message: `Transition S → R: ${W}`, transition: 't1' }]);
  for (const c of ['(a ^ b).c', 'a ^ (b.c)', 'a ^ b && c']) assert.deepEqual(warns(validateFsm(machine(c))), [], c);
  // the chart of it: the condition as typed, the same warning; back to a diagram, written by Silinx: none
  const asm = fsmToAsm(m), d = warns(validateAsm(asm));
  assert.deepEqual(d.map((x) => [x.severity, x.message]), [['warning', `Decision 'a ^ b.c': ${W}`]]);
  for (const [id] of NOTATIONS) assert.deepEqual(warns(validateFsm(asmToFsm(asm, { notation: id }))), [], id);
  const net = (guard) => ({ name: 'pn', lang: 'vhdl', clock: 'clk', reset: { name: 'rst' }, inputs: m.inputs, outputs: [], places: [{ id: 'p', name: 'p1', tokens: 1, capacity: 1, x: 0, y: 0 }, { id: 'q', name: 'p2', tokens: 0, capacity: 1, x: 0, y: 200 }],
    transitions: [{ id: 't', name: 't1', guard, x: 0, y: 100 }, { id: 'u', name: 't2', guard: '', x: 90, y: 100 }], arcs: [['p', 't'], ['t', 'q'], ['q', 'u'], ['u', 'p']].map(([from, to], i) => ({ id: `a${i}`, from, to, weight: 1 })) });
  assert.deepEqual(warns(validatePetri(net('a ^ b.c'))).map((x) => [x.severity, x.message]), [['warning', `transition t1: guard 'a ^ b.c': ${W}`]]);
  assert.deepEqual(warns(validatePetri(net('a ^ (b.c)'))), []);
  assert.deepEqual(warns(validatePetri(net('else'))).map((x) => x.severity), ['error']);   // (no guard, #10793: its error alone)
  // an action's value: its Boolean AND the word (#10820), whatever the box
  const act = (z) => warns(validateAsm({ ...asm, nodes: asm.nodes.map((n) => (n.id === 'r' ? { ...n, actions: [z] } : n.type === 'decision' ? { ...n, cond: 'a' } : n)) })).map((x) => [x.severity, x.message]);
  const A = says('a xor b and c', '(a xor b) and c', 'a xor (b and c)');
  assert.deepEqual(act('z = a xor b and c'), [['warning', `State 'R' action 'z = a xor b and c': ${A}`]]);
  assert.deepEqual(actionWarnings('z <= a | b and c'), [says('a | b and c', '(a | b) and c', 'a | (b and c)')]);
  for (const z of ['z = (a xor b) and c', 'z = a ^ b && c', 'z = a ^ b & c', 'z', 'z = X']) assert.deepEqual(act(z), [], z);
  // (a don't care's literal, which the parser of expressions refuses: no warning, no error)
  for (const v of ['"1X0"', "3'b1x0", "'-'", '-', 'X']) assert.deepEqual(actionWarnings(`z = ${v}`), [], v);
  assert.equal(t(`State 'R' action 'z = a xor b and c': ${A}`), "Ação 'z = a xor b and c' do estado 'R': a xor b and c é lido aqui como (a xor b) and c; numa tabela de verdade é a xor (b and c): escreva os parênteses");
  const PT = 'a ^ b.c é lido aqui como (a ^ b).c; numa tabela de verdade é a ^ (b.c): escreva os parênteses';
  assert.equal(t(`Transition S → R: ${W}`), `Transição S → R: ${PT}`);
  assert.equal(t(`Decision 'a ^ b.c': ${W}`), `Decisão 'a ^ b.c': ${PT}`);
  assert.equal(t(`transition t1: guard 'a ^ b.c': ${W}`), `transição t1: guarda 'a ^ b.c': ${PT}`);
});

test('#10820 the meaning as it was: the HDL that of (a ^ b).c, compiled and simulated as the model, no warnings', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const m = machine('a ^ b.c', { lang }), g = generateFsm(m, lang), code = (c) => c.split('\n').filter((l) => !/^\s*(--|\/\/)/.test(l)).join('\n');
    assert.equal(code(g.code), code(generateFsm(machine('(a ^ b).c', { lang }), lang).code), lang);
    const lib = compile([{ path: g.filename, text: g.code }]);
    assert.deepEqual([...lib.errors, ...elaborate(lib, 'me').diags].map((d) => d.message), [], lang);
    const v = randomVectors(m, 60, 9);
    assert.deepEqual(runHdl(g.code, lang, m, v), runModel(m, v), lang);
  }
});

test('#10820 no drawing of the repository warns', () => {
  const files = execFileSync('git', ['ls-files', '*.fsm.json', '*.asm.json', '*.petri.json'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.ok(files.length > 5, String(files.length));
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
    const conds = [...(d.transitions ?? []).map((x) => x.cond ?? x.guard), ...(d.nodes ?? []).map((n) => n.cond)].filter(Boolean);
    for (const c of conds) assert.deepEqual(looseAndWarnings(c), [], `${f}: ${c}`);
    for (const a of (d.nodes ?? []).flatMap((n) => n.actions ?? [])) assert.deepEqual(actionWarnings(a), [], `${f}: ${a}`);
  }
});

let tmp;
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
test('#10820 the MCP\'s check_drawing says it, the HDL made all the same', async () => {
  tmp = await scratchEnv('silinx-mcp-xorand-');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r.content[0].text; };
  await call('new_project', { name: 'mixed' });
  assert.match(await call('write_file', { project: 'mixed', path: 'src/me.fsm.json', text: JSON.stringify(machine('a ^ b.c')) }), /src\/me\.vhd/);
  const text = await call('check_drawing', { project: 'mixed', file: 'src/me.fsm.json' });
  assert.ok(text.includes(`WARNING: Transition S → R: ${W}`), text);
});

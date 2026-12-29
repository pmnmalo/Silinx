// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The regression of a project whose devices have test benches and modules of one name (#11308, core/regression-places.js):
// every device's run, on its own modules, whatever their order; a plan's item, escape, proof and mutation check of the device it
// says (`node`), of its module's only place, or refused with the places; names of one place as before. By the MCP's regression and
// verification_plan too. The exact counts and lines.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { regressionPlaces } from '../core/regression-places.js';
import { regressionLines, runRegression } from '../core/regression.js';
import { checkPlan } from '../core/verification-plan.js';

const tmp = await scratchEnv('silinx-regression-places-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle);

// each device's gate its own logic; its tb wants 1 of (1, 0): aa's `&` fails it, bb's `|` and cc's `^` pass
const OP = { aa: '&', bb: '|', cc: '^' };
const gate = (d) => `module gate(input a, input b, output y);\n  assign y = a ${OP[d]} b;\nendmodule\n`;
const TB = 'module tb;\n  reg a = 1, b = 0; wire y;\n  gate u (.a(a), .b(b), .y(y));\n  initial begin #10 if (y !== 1) $error("y is %b", y); $finish; end\nendmodule\n';
const own = (d) => `module ${d}_only(input a, output y);\n  assign y = a;\nendmodule\n`;
const filesOf = (d) => ({ [`${d}/src/gate.v`]: gate(d), [`${d}/src/${d}_only.v`]: own(d), [`${d}/sim/tb.v`]: TB });
const src = (files) => Object.entries(files).map(([path, text]) => ({ path, lang: 'verilog', role: path.includes('sim/') ? 'sim' : 'design', text }));
const isSim = (f) => f.includes('sim/');
const run = async (srcs, ids, plan = { items: [] }, more = {}) => {
  const { benches, placesOf, srcsOf } = regressionPlaces(srcs, isSim, ids);
  return runRegression(plan, { benches, placesOf, srcs, srcsOf, prove: async (c) => ({ status: 'proved', messages: [], c }), ...more });
};
const told = (r) => r.checks.map((c) => `${c.bench}${c.node ? ` ${c.node}` : ''}: ${c.status}`);
const item = (id, module, check, more = {}) => ({ id, module, what: 'its logic', method: check.proof ? 'formal' : 'directed', check, ...more });

for (const ids of [['aa', 'bb', 'cc'], ['cc', 'bb', 'aa']]) {
  test(`#11308 every device's tb run on its own modules (${ids.join(', ')})`, async () => {
    const r = await run(src(Object.assign({}, ...ids.map(filesOf))), ids);
    assert.deepEqual(told(r).sort(), ['tb aa: failed', 'tb bb: passed', 'tb cc: passed']);
    assert.deepEqual(r.counts, { passed: 2, failed: 1, timeout: 0, error: 0, done: 0, kept: 0 });
    assert.ok(regressionLines(r).some((l) => l.startsWith('FAILED: tb (aa) at 10 ns')));
    assert.equal(regressionLines(r).at(-1), 'Regression: 3 checks, 2 passed, 1 failed, 0 did not finish, 0 did not run.');
  });
}

test('#11308 the bench\'s and the Library\'s own; a name of one place, one device alone and no device as before', async () => {
  const srcs = src({ ...filesOf('aa'), 'sim/tb.v': TB, 'src/gate.v': gate('bb'), 'bb/sim/tb_bb.v': TB.replace('module tb;', 'module tb_bb;'), 'bb/src/gate.v': gate('bb') });
  assert.deepEqual(told(await run(srcs, ['aa', 'bb'])).sort(), ['tb aa: failed', 'tb bench: passed', 'tb_bb: passed']);
  const lib = src({ 'aa/sim/tb.v': TB, 'aa/src/gate.v': gate('aa'), 'lib/sim/tb.v': TB, 'lib/gate.v': gate('bb') });
  assert.deepEqual(told(await run(lib, ['aa', 'bb'])).sort(), ['tb aa: failed', 'tb lib: passed']);
  const one = src(filesOf('bb'));
  for (const ids of [[], ['bb']]) {
    const r = await run(one, ids);
    assert.deepEqual([told(r), r.checks[0].id, 'node' in r.checks[0]], [['tb: passed'], 'bench:tb', false]);
  }
});

test('#11308 a plan\'s item and escape: the device it says, its module\'s only place, or both named and not run', async () => {
  const srcs = src({ ...filesOf('aa'), ...filesOf('bb') }), ids = ['aa', 'bb'];
  const plan = { items: [item('said', 'gate', { bench: 'tb' }, { node: 'bb' }), item('own', 'aa_only', { bench: 'tb' }), item('which', 'gate', { bench: 'tb' }), item('cc', 'gate', { bench: 'tb' }, { node: 'cc' })],
    escapes: [{ id: 'e1', module: 'gate', node: 'aa', seen: 's', foundBy: 'board', date: '2026-12-01', cause: 'c', test: 'tb' }] };
  assert.deepEqual(checkPlan(plan), []);
  const r = await run(srcs, ids, plan);
  assert.deepEqual(r.items.map((i) => [i.id, i.done, i.why]), [['said', true, 'its test bench passes'], ['own', false, 'tb (aa) FAILED'], ['which', false, 'tb did not run'], ['cc', false, 'tb did not run']]);
  assert.deepEqual(r.checks.filter((c) => c.status === 'error').flatMap((c) => c.messages), ['tb is a test bench of aa and of bb: say whose in the plan (its device)', 'no test bench tb in cc (aa, bb)']);
  assert.deepEqual([r.escapes[0].kept, r.escapes[0].why], [false, 'tb (aa) FAILED']);
  // (some items only: no other test bench, the escapes' run)
  const some = await run(srcs, ids, { ...plan, items: [plan.items[0]] }, { rest: false });
  assert.deepEqual(told(some), ['tb bb: passed', 'tb aa: failed']);
});

test('#11308 a proof and a mutation check on the device they say; a proof of a module of two not said is not run', async () => {
  const srcs = src({ ...filesOf('aa'), ...filesOf('bb') }), seen = [];
  const { benches, placesOf, srcsOf } = regressionPlaces(srcs, isSim, ['aa', 'bb']);
  const prove = async (c) => { seen.push([c.id, srcsOf(c.module, c.node).filter((s) => /module gate/.test(s.text)).map((s) => s.path)]); return { status: 'proved', messages: [] }; };
  const plan = { items: [item('p1', 'gate', { proof: 'assertions' }, { node: 'aa' }), item('p2', 'gate', { proof: 'assertions' }), item('p3', 'bb_only', { proof: 'assertions' }),
    item('m', 'gate', { bench: 'tb', mutation: 10 }, { node: 'bb' })] };
  const r = await runRegression(plan, { benches, placesOf, srcs, srcsOf, prove });
  assert.deepEqual(seen, [['proof:p1', ['aa/src/gate.v']], ['proof:p3', ['bb/src/gate.v']]]);
  assert.deepEqual(r.checks.find((c) => c.id === 'proof:p2').messages, ['gate is a module of aa and of bb: say whose in the plan (its device)']);
  assert.deepEqual(r.items.map((i) => [i.id, i.done]), [['p1', true], ['p2', false], ['p3', true], ['m', true]]);
  assert.ok(regressionLines(r).includes('passed: gate (aa): assertions (proved)'));
});

test('#11308 a node that is no name is the plan\'s problem', () => {
  assert.deepEqual(checkPlan({ items: [item('a', 'gate', { bench: 'tb' }, { node: 'a b' })] }), ['item \'a\': node: the device its module and its test bench are of (bench, lib)']);
  assert.deepEqual(checkPlan({ items: [], escapes: [{ id: 'e', module: 'gate', node: 5, seen: 's', foundBy: 'board', date: '2026-12-01', cause: 'c', test: 'tb' }] }), ['escape \'e\': node: the device its module and its test bench are of (bench, lib)']);
});

test('#11308 the MCP\'s regression runs every device\'s tb; its verification_plan keeps whose', async () => {
  await ok('new_project', { name: 'three', start: 'multi' });
  await ok('edit_circuit', { project: 'three', path: 'bench.circ.json', operations: ['aa', 'bb', 'cc'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [path, text] of Object.entries({ ...filesOf('aa'), ...filesOf('bb'), ...filesOf('cc') })) await ok('write_file', { project: 'three', path, text });
  const r = await ok('regression', { project: 'three' });
  assert.deepEqual(r.data.checks.map((c) => [c.node, c.status]).sort(), [['aa', 'failed'], ['bb', 'passed'], ['cc', 'passed']]);
  assert.match(r.text, /^Regression: 3 checks, 2 passed, 1 failed, 0 did not finish, 0 did not run\.$/m);
  await ok('verification_plan', { project: 'three', items: [item('g', 'gate', { bench: 'tb' }, { node: 'cc' })] });
  assert.match((await ok('verification_plan', { project: 'three' })).text, /^g \(gate of cc, directed: tb\): its logic \[not run\]$/m);
  const only = await ok('regression', { project: 'three', items: ['g'] });
  assert.deepEqual(only.data.checks.map((c) => [c.node, c.status]), [['cc', 'passed']]);
  assert.equal((await call('regression', { project: 'three', items: ['nope'] })).isError, true);
});

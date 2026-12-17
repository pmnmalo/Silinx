// The MCP server's mutation check (#8707, server/mcp-mutation.js): a test bench of a project judged by the mutants of
// a module (core/mutation.js) on the simulation view's sources, as simulate and the regression run them: gates-fpga's
// bench and its equivalent survivors, a weak bench warned of, at most `max`; a bench or a module that is none, a bench
// failing on the design refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

before(async () => {
  tmp = await scratchEnv('silinx-mcp-mutation-');
  await ok('tool_sets', { enable: ['verify'] });
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'g' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#8707 mutation: gates-fpga\'s bench kills every mutant but its equivalent ones; its data', async () => {
  const r = await ok('mutation', { project: 'g', bench: 'tb_gates', module: 'gates' });
  assert.deepEqual(r.text.split('\n'), [
    '  survived: basys2/src/gates.vhd:52: and → or (operator)',
    '  survived: basys2/src/gates.vhd:53: and → or (operator)',
    '  survived: basys2/src/gates.vhd:54: and → or (operator)',
    'Mutation check of gates by tb_gates: 33 of 36 mutants killed (92%).',
    'WARNING: 3 mutants survived: tb_gates does not check what they change (or they are equivalent to the design).',
  ]);
  assert.deepEqual([r.data.bench, r.data.module, r.data.file, r.data.counts, r.data.weak], ['tb_gates', 'gates', 'basys2/src/gates.vhd', { mutants: 36, killed: 33, survived: 3, stillborn: 0, made: 36 }, false]);
  assert.equal(r.data.score, 33 / 36);
  assert.deepEqual(r.data.mutants.filter(m => m.status === 'survived').map(m => [m.line, m.from, m.to]), [[52, 'and', 'or'], [53, 'and', 'or'], [54, 'and', 'or']]);
  // (no module named: the one the bench tests)
  const u = await ok('mutation', { project: 'g', bench: 'tb_gates' });
  assert.equal(u.text, r.text);
  // (at most `max`, spread over it)
  const m = await ok('mutation', { project: 'g', bench: 'tb_gates', module: 'gates', max: 4 });
  assert.equal(m.text.split('\n').at(-1), 'Mutation check of gates by tb_gates: 4 of 4 mutants killed (100%) (4 of its 36, spread over it).');
});

test('#8707 mutation: a weak bench (it checks nothing) warned of; a bench or a module that is none, a bench failing on the design refused', async () => {
  await ok('write_file', { project: 'g', path: 'basys2/sim/tb_run.vhd', text: 'library ieee; use ieee.std_logic_1164.all;\nentity tb_run is end tb_run;\narchitecture sim of tb_run is\n  signal sw : std_logic_vector(3 downto 0) := "0000";\n  signal led : std_logic_vector(1 downto 0);\nbegin\n  uut: entity work.gates port map (sw => sw, led => led);\n  process begin\n    for k in 0 to 15 loop sw <= std_logic_vector(to_unsigned(k, 4)); wait for 10 ns; end loop;\n    report "Simulation finished OK";\n    wait;\n  end process;\nend sim;\n'.replace('library ieee; use ieee.std_logic_1164.all;', 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;') });
  const r = await ok('mutation', { project: 'g', bench: 'tb_run', module: 'gates' });
  assert.deepEqual(r.text.split('\n').slice(-2), ['Mutation check of gates by tb_run: 0 of 36 mutants killed (0%).', 'WARNING: tb_run is weak: it kills no mutant of gates.']);
  assert.equal(r.data.weak, true);
  await fails('mutation', { project: 'g', bench: 'tb_nope', module: 'gates' }, 'bench: no test bench tb_nope in g (its test benches: tb_gates, tb_run)');
  await fails('mutation', { project: 'g', bench: 'tb_gates', module: 'nope' }, 'module: no module nope in the design');
  // (the design broken: the bench fails on it first)
  const text = (await ok('read_file', { project: 'g', path: 'basys2/src/gates.vhd' })).text;
  await ok('write_file', { project: 'g', path: 'basys2/src/gates.vhd', text: text.replace('prime_sop <= p1 or p2 or p3 or p4;', 'prime_sop <= p1 or p2 or p3;') });
  const f = await call('mutation', { project: 'g', bench: 'tb_gates', module: 'gates' });
  assert.equal(f.isError, true);
  assert.match(f.text, /^mutation: Mutation check of gates by tb_gates: tb_gates does not pass on the design itself \(failed: ERROR: prime_sop \(LD0\) for \d+ is '0', expected '1' \(basys2\/sim\/tb_gates\.vhd:38\)\): fix it first\.$/);
  await ok('write_file', { project: 'g', path: 'basys2/src/gates.vhd', text });
});

test('#8707 module_spec: a module\'s specification with the project\'s own texts and the steps; a module that is none refused', async () => {
  await ok('write_file', { project: 'g', path: 'LAB.md', text: '# Lab 1\nVerify the prime detector: every number from 0 to 15.' });
  const r = await ok('module_spec', { project: 'g', module: 'gates' });
  const lines = r.text.split('\n');
  assert.equal(lines[0], 'Specification of gates (basys2/src/gates.vhd, VHDL):');
  assert.ok(lines.includes('  sw : in std_logic_vector(3 downto 0)') && lines.includes('Its test benches: tb_gates, tb_run.'), r.text);
  const at = lines.indexOf('The project\'s LAB.md:');
  assert.deepEqual(lines.slice(at, at + 3), ['The project\'s LAB.md:', '  # Lab 1', '  Verify the prime detector: every number from 0 to 15.']);
  assert.match(lines.at(-2), /^  3\. mutation \(bench, module gates\): /);
  assert.deepEqual([r.data.module, r.data.clock, r.data.benches, r.data.texts.map(t => t.path)], ['gates', null, ['tb_gates', 'tb_run'], ['LAB.md']]);
  await fails('module_spec', { project: 'g', module: 'tb_gates' }, 'module: no module tb_gates in g\'s design');
});

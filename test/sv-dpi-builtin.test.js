// The C functions the simulator gives itself (#9140, packages/silinx-hdl/src/sv-dpi-builtin.js): Accellera UVM's command
// line (the run's plusargs one by one, the tool's name and version) and its regular expressions (a glob made one,
// POSIX's extended expressions matched), each against what UVM's C (dpi/uvm_svcmd_dpi.c, dpi/uvm_regex.cc) gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN } from '../packages/silinx-hdl/src/sv-dpi-builtin.js';

const run = (opts = {}) => ({ opts });

test('#9140 uvm_dpi_get_next_arg_c: the plusargs one by one with their +, then ""; init 1 from the first again', () => {
  const sim = run({ plusargs: ['UVM_TESTNAME=t', 'UVM_VERBOSITY=UVM_HIGH', 'X'] });
  const next = init => BUILTIN.uvm_dpi_get_next_arg_c(sim, [init]).value;
  assert.deepEqual([next(1), next(0), next(0), next(0), next(0)], ['+UVM_TESTNAME=t', '+UVM_VERBOSITY=UVM_HIGH', '+X', '', '']);
  assert.deepEqual([next(1), next(0)], ['+UVM_TESTNAME=t', '+UVM_VERBOSITY=UVM_HIGH']);
  assert.equal(BUILTIN.uvm_dpi_get_next_arg_c(run(), [1n]).value, '');   // (no plusargs: none)
});

test('#9140 the tool: Silinx, its version the simulator\'s option toolVersion ("?" without one)', () => {
  assert.equal(BUILTIN.uvm_dpi_get_tool_name_c(run(), []).value, 'Silinx');
  assert.equal(BUILTIN.uvm_dpi_get_tool_version_c(run({ toolVersion: '16.0.0' }), []).value, '16.0.0');
  assert.equal(BUILTIN.uvm_dpi_get_tool_version_c(run(), []).value, '?');
});

test('#9140 uvm_re_deglobbed: * and + any characters, ? one, . [ ] ( ) themselves, within ^…$; /…/ already one', () => {
  const sim = run(), dg = (g, b = 0) => BUILTIN.uvm_re_deglobbed(sim, [g, b]).value;
  assert.equal(dg('*.agent?'), '^.*\\.agent.$');
  assert.equal(dg('env.drv[0]+'), '^env\\.drv\\[0\\].+$');
  assert.equal(dg('a(b)', 1), '/^a\\(b\\)$/');
  assert.equal(dg('^ab$'), '^ab$');   // (its own ^ and $ kept)
  assert.deepEqual([dg(''), dg('', 1), dg('/'), dg('/', 1)], ['^$', '/^$/', '^$', '/^$/']);
  assert.deepEqual([dg('/x+/'), dg('/x+/', 1)], ['x+', '/x+/']);
  assert.equal(dg('a'.repeat(2048)), '');   // (too long: '' and the reason in uvm_re_buffer)
  assert.equal(BUILTIN.uvm_re_buffer(sim, []).value, 'uvm_glob_to_re glob expansion exceeds max length (2048)');
});

test('#9140 uvm_re_compexecfree: 1 and exec_ret 0 when it matches, REG_NOMATCH (1) when not; a wrong expression 0, its message', () => {
  const sim = run();
  const match = (re, str, deglob = 0) => { const r = BUILTIN.uvm_re_compexecfree(sim, [re, str, deglob]); return [r.value, r.outs[3]]; };
  // (UVM's component name constraint, uvm_traversal.svh: POSIX brackets, a ] first and [ in them themselves, [:alnum:])
  const NAME = '/^[][[:alnum:](){}_:-]([][[:alnum:](){} _:-]*[][[:alnum:](){}_:-])?$/';
  assert.deepEqual(['uvm_test_top', 'agent[3]', 'a b', 'x:{y}-(z)'].map(s => match(NAME, s)), [[1n, 0n], [1n, 0n], [1n, 0n], [1n, 0n]]);
  assert.deepEqual(['env.agent', ' a', 'b ', ''].map(s => match(NAME, s)), [[1n, 1n], [1n, 1n], [1n, 1n], [1n, 1n]]);
  // (uvm_root's command line options, an alternative; [^…] a negated set with [:digit:])
  assert.deepEqual(match('/^\\+(UVM_SET_CONFIG_INT|uvm_set_config_int)=/', '+uvm_set_config_int=a,n,7'), [1n, 0n]);
  assert.deepEqual(match('/^\\+(UVM_SET_CONFIG_INT|uvm_set_config_int)=/', '+uvm_set_config_string=a,n,x'), [1n, 1n]);
  assert.deepEqual([match('^[^[:digit:]]+$', 'abc'), match('^[^[:digit:]]+$', 'a1c')], [[1n, 0n], [1n, 1n]]);
  // (a glob: deglobbed first)
  assert.deepEqual([match('*.drv', 'env.agent.drv', 1), match('*.drv', 'env.agent.drvx', 1), match('env.?', 'envx', 1)], [[1n, 0n], [1n, 1n], [1n, 1n]]);
  assert.deepEqual(match('/a(/', 'a'), [0n, 1n]);
  assert.match(BUILTIN.uvm_re_buffer(sim, []).value, /^Invalid regular expression: \/a\(\/: /);
  assert.deepEqual(match('[ab', 'a'), [0n, 1n]);
  assert.equal(BUILTIN.uvm_re_buffer(sim, []).value, 'brackets ([ ]) imbalance');
});

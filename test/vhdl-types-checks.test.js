// The types of VHDL's expressions in the design checks (#9697, core/lint-vhdl-types.js): VHDL that no other tool takes is
// an error in Check Syntax, the live check, the labs, the grader, the open flow's front end, the command line and the MCP
// server's check_syntax, simulate and run_process; each file in its own standard; one message for one mistake; the design's
// files only, its packages' too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { hdlCheck } from '../core/hdl-check.js';
import { prepareDesign } from '../core/grade-design.js';
import { CHECKS } from '../core/labs-check.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { scratchEnv, ROOT } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-vhdl-types-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const IEEE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const design = (body, { name = 't', uses = IEEE } = {}) => `${uses}
entity ${name} is port (a, b, c : in std_logic; v : in std_logic_vector(3 downto 0); y : out std_logic; q : out std_logic_vector(3 downto 0)); end ${name};
architecture rtl of ${name} is
begin
  ${body}
end rtl;
`;
const src = (text, more = {}) => ({ path: 't.vhd', lang: 'vhdl', text, ...more });
const said = l => l.map(d => `${d.severity} ${d.file}:${d.line} ${d.check} ${d.message}`);
const checks = (sources, top = 't', opts = {}) => { const lib = compile(sources), d = elaborate(lib, top); assert.deepEqual([...lib.errors, ...d.diags], []); return said(designChecks(lib, d, { sources, ...opts })); };
const Q = 'q <= v;', Y = "y <= a and (b or c);";
const PLUS = "error t.vhd:5 expression-type No '+' takes a std_logic_vector and an integer: convert it, as in std_logic_vector(unsigned(v) + 1).";
const IF = "error t.vhd:5 expression-type A condition is a boolean, and a is a std_logic: write a = '1'. (VHDL-2008 accepts it)";
const MIXED = "error t.vhd:5 operator-brackets 'and' and 'or' have the same precedence in VHDL: put brackets, as in (a and b) or c.";
const LITERAL = "error t.vhd:5 expression-type unsigned(…) does not convert a string literal: write unsigned'(…), with an apostrophe.";
const AGGREGATE = "error t.vhd:5 expression-type unsigned(…) does not convert an aggregate: write unsigned'(…), with an apostrophe.";
const plus = design(`q <= v + 1; ${Y}`), cond = design(`y <= b when a else c; ${Q}`), mixed = design(`y <= a and b or c; ${Q}`);
const aggregate = design(`q <= std_logic_vector(unsigned(('0', '1', '0', '1')) + unsigned(v)); ${Y}`);

test('illegal VHDL is an error, with its line; the conversion of an aggregate too, with the warnings off; correct code has nothing said', () => {
  assert.deepEqual(checks([src(design(`${Q} ${Y}`))]), []);
  assert.deepEqual(checks([src(plus)]), [PLUS]);
  assert.deepEqual(checks([src(mixed)]), [MIXED]);
  assert.deepEqual(checks([src(design(`q <= std_logic_vector(unsigned("0101") + unsigned(v)); ${Y}`))]), [LITERAL]);
  assert.deepEqual(checks([src(aggregate)]), [AGGREGATE]);
  assert.deepEqual(checks([src(aggregate)], 't', { lint: false }), [AGGREGATE]);
  assert.deepEqual(checks([src(plus)], 't', { lint: false }), [PLUS], 'an error stays with the warnings off');
  assert.deepEqual(checks([src(plus)], 't', { rules: false }), [], 'no rules asked for');
});

test('a file in its own standard: if a in VHDL-93 only; with its standard not said, only what is wrong in both', () => {
  assert.deepEqual(checks([src(cond)]), [IF]);
  assert.deepEqual(checks([src(cond, { vhdl2008: true })]), []);
  assert.deepEqual(checks([src(plus, { vhdl2008: true })]), [PLUS]);
  const lib = compile([src(cond)]), lib2 = compile([src(plus)]);
  assert.deepEqual(designChecks(lib, elaborate(lib, 't')), []);
  assert.deepEqual(said(designChecks(lib2, elaborate(lib2, 't'))), [PLUS]);
});

test('one mistake, one message: an assignment another rule has said is not said again; -- silinx: ignore', () => {
  assert.deepEqual(checks([src(design(`y <= v; q <= (others => a and b and c);`))]), ['error t.vhd:5 type-mismatch Type error near v ; current type std_logic_vector; expected type std_logic']);
  assert.deepEqual(checks([src(plus.replace(Y, `${Y} -- silinx: ignore expression-type`))]), []);
  assert.deepEqual(checks([src(plus.replace(Y, `${Y} -- silinx: ignore latch`))]), [PLUS]);
});

test('the design\'s files only: a module it does not use is not checked, the packages it names are, their bodies too', () => {
  const pkg = { path: 'p.vhd', lang: 'vhdl', text: `${IEEE}\npackage p is function f (x : std_logic_vector) return integer; end p;` };
  const body = { path: 'pb.vhd', lang: 'vhdl', text: `${IEEE}\npackage body p is\n  function f (x : std_logic_vector) return integer is begin return to_integer(x); end f;\nend p;` };
  const other = { path: 'o.vhd', lang: 'vhdl', text: plus.replaceAll(' t ', ' o ').replace('end t;', 'end o;') };
  const uses = design(`y <= a when p.f(v) = 1 else (b or c); ${Q}`, { uses: `${IEEE} use work.p;` });
  const BODY = 'error pb.vhd:3 expression-type to_integer takes an unsigned or signed here, and x is a std_logic_vector: write unsigned(x).';
  assert.deepEqual(checks([src(design(`${Q} ${Y}`)), pkg, body, other]), []);
  assert.deepEqual(checks([src(uses), pkg, body, other]), [BODY]);
  // (Check Syntax of the package's file by itself: no module in it to elaborate)
  assert.deepEqual(said(hdlCheck({ path: 'pb.vhd', sources: [pkg, body] }).diags), [BODY]);
  assert.deepEqual(hdlCheck({ path: 'p.vhd', sources: [pkg, body] }).diags, []);
});

test('the live check, the labs and the grader refuse it, and take it corrected', async () => {
  for (const keep of [false, true]) assert.deepEqual(said(hdlCheck({ path: 't.vhd', sources: [src(plus)], clean: true, keep }).diags), [PLUS]);
  const lab = text => CHECKS.syntax.run({ check: 'syntax', top: 't' }, { project: async () => ({}), sources: async () => [src(text)] });
  const good = design(`q <= std_logic_vector(unsigned(v) + 1); ${Y}`);
  assert.deepEqual(await lab(good), []);
  assert.deepEqual(await lab(plus), [`Check Syntax of t fails: "t.vhd" Line 5: ${PLUS.split('expression-type ')[1]}`]);
  const ex = { top: 't', tests: [], allow: {} };
  const grade = text => prepareDesign(ex, { project: { top: 't', files: [{ path: 't.vhd', lang: 'vhdl', role: 'design' }] }, files: { 't.vhd': text } });
  assert.deepEqual([(await grade(good)).verdict ?? null, (await grade(plus)).verdict], [null, 'CE']);
});

test('the open flow\'s front end refuses what is wrong in both standards, by its file and line; not what VHDL-2008 takes, its sources not saying their standards', () => {
  assert.deepEqual(flowFrontEnd([src(plus)], 't').errors, [`t.vhd:5 ${PLUS.split('expression-type ')[1]}`]);
  assert.deepEqual(flowFrontEnd([src(design(`${Q} ${Y}`))], 't').errors, []);
  assert.deepEqual(flowFrontEnd([src(aggregate)], 't').errors, [`t.vhd:5 ${AGGREGATE.split('expression-type ')[1]}`]);
  for (const s of [src(cond), src(cond, { vhdl2008: true })]) assert.deepEqual(flowFrontEnd([s], 't').errors, []);
});

test('silinx check and silinx sim: the error printed, exit code 1', () => {
  const run = (text, cmd) => {
    const dir = fs.mkdtempSync(path.join(tmp, 'cli-'));
    fs.writeFileSync(path.join(dir, 't.vhd'), text);
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: 'x', top: 't', simTop: 't', files: [{ path: 't.vhd', lang: 'vhdl', role: 'design' }] }));
    const r = spawnSync(process.execPath, [path.join(ROOT, 'bin/silinx.js'), cmd, dir], { encoding: 'utf8' });
    return [r.status, r.stdout.trim().split('\n')[0]];
  };
  for (const cmd of ['check', 'sim']) assert.deepEqual(run(plus, cmd), [1, `ERROR: t.vhd:5:${plus.split('\n')[4].indexOf('v + 1') + 3}: ${PLUS.split('expression-type ')[1]}`]);
  assert.equal(run(design(`${Q} ${Y}`), 'check')[0], 0);
});

test('the MCP server: check_syntax, simulate and run_process stop at it, with the same message; corrected, they go on', async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
  await ok('new_project', { name: 'types', board: 'basys2', language: 'vhdl-93' });
  await ok('new_source', { project: 'types', type: 'module', name: 't' });
  const write = text => ok('write_file', { project: 'types', path: 'basys2/src/t.vhd', text });
  await ok('set_top', { project: 'types', top: 't' });
  const line = `ERROR:HDLCompiler - "basys2/src/t.vhd" Line 5: ${PLUS.split('expression-type ')[1]}`;
  await write(plus);
  const c = await call('check_syntax', { project: 'types' });
  assert.equal(c.data.ok, false);
  assert.ok(c.text.split('\n').includes(line), c.text);
  const s = await call('simulate', { project: 'types', top: 't' });
  assert.deepEqual([s.isError, s.data.started, s.data.errors.map(e => e.message)], [true, false, [PLUS.split('expression-type ')[1]]]);
  const b = await call('run_process', { project: 'types', process: 'synthesize' });
  assert.equal(b.isError, true);
  assert.deepEqual([b.data.ok, b.data.toolchain, b.data.errors, b.data.locations.map(l => [l.file, l.line])], [false, 'silinx', [line], [['basys2/src/t.vhd', 5]]]);
  assert.deepEqual(b.data.log, [line, 'Process "synthesize" stopped: Check Syntax found errors.']);
  await write(design(`q <= std_logic_vector(unsigned(v) + 1); ${Y}`));
  assert.equal((await ok('check_syntax', { project: 'types' })).text.includes('completed successfully ('), true, 'no warnings');
});

test('a net driven twice (#10415) and a wrong type: one message for a line, the drivers\'; both, on two lines; the same in Check Syntax and in the open flow\'s front end', () => {
  const two = (first, second) => [src(design(`${Y}\n  ${first}\n  ${second}`))];
  const DRIVEN = 'error t.vhd:7 multi-driver Multi-source in Unit <t> on signal <q>; this signal is connected to multiple drivers (lines 6 and 7).';
  const front = l => l.map(m => m.replace(/^error (\S+) \S+ /, '$1 '));
  for (const [first, second, want] of [['q <= not v;', 'q <= v + 1;', [DRIVEN]], ['q <= v + 1;', 'q <= not v;', [DRIVEN, PLUS.replace(':5', ':6')]]]) {
    assert.deepEqual(checks(two(first, second)), want, second);
    assert.deepEqual(flowFrontEnd(two(first, second), 't').errors, front(want), second);
  }
});

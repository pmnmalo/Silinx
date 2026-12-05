// The MCP server's Find in Project (#3546, server/mcp-find.js), as the toolbar's Find (web/js/find-project.js): the
// matches in every source of a project (lines, a drawing's texts) against a reference made with String methods, an HDL
// file generated from its drawing found but not replaced, Replace All (a regular expression's groups), the import
// gate on what is written, the result labelled untrusted, and the errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled, noteN, NOTE as noteOf, PROJECT_TEXT } from './mcp-label.js';

// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-find-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, note: noteN(r.content[1]?.text), data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };
const NOTE = noteOf('the lines of the project\'s files');
const read = f => P.readFile('gates', f);

// the reference: whole-word, case-insensitive occurrences of a word in a text, and in a drawing's string values
const words = (s, w) => s.split(/[^A-Za-z0-9_]+/).filter(x => x.toLowerCase() === w).length;
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

test('find_in_project: a source\'s line and column, a drawing\'s text where it is; no results; labelled untrusted', async () => {
  await ok('new_project_from_example', { name: 'gates', example: 'gates-fpga' });
  const m = await ok('find_in_project', { project: 'gates', text: 'M11' });
  assert.equal(m.text, 'basys2/constraints/gates.ucf (1)\n  8:21: NET "led<1>" LOC = "M11" ;\n1 result(s) in 1 file(s)');
  assert.equal(m.note, NOTE);
  assert.deepEqual(m.data.files, [{ path: 'basys2/constraints/gates.ucf', drawing: false, generated: false, count: 1, hits: [{ line: 8, col: 21, length: 3, text: 'NET "led<1>" LOC = "M11" ;' }] }]);
  const t = await ok('find_in_project', { project: 'gates', text: 'tap_a', match_case: true });
  assert.equal(t.text, 'basys2/src/gates.sch.json (1)\n  symbols[3].name: tap_a\n1 result(s) in 1 file(s)');
  assert.deepEqual(t.data.files[0].hits, [{ where: 'symbols[3].name', col: 1, length: 5, text: 'tap_a' }]);
  assert.equal((await ok('find_in_project', { project: 'gates', text: 'TAP_A', match_case: true })).text, 'No results');
  const none = await ok('find_in_project', { project: 'gates', text: 'zzz' });
  // (no results: the project's default label, #4738)
  assert.deepEqual([none.text, none.note, none.data], ['No results', noteOf(PROJECT_TEXT), { project: 'gates', text: 'zzz', count: 0, files: [] }]);
});

test('find_in_project: every match of a whole word against the reference; the generated HDL marked; a drawing\'s multi-line text on one line', async () => {
  const r = await ok('find_in_project', { project: 'gates', text: 'led', whole_word: true });
  const by = Object.fromEntries(r.data.files.map(f => [f.path, f]));
  assert.deepEqual(Object.keys(by), ['basys2/constraints/gates.ucf', 'basys2/sim/tb_gates.vhd', 'basys2/src/gates.sch.json', 'basys2/src/gates.vhd']);
  for (const f of ['basys2/constraints/gates.ucf', 'basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd']) assert.equal(by[f].count, words(await read(f), 'led'), f);
  assert.equal(by['basys2/src/gates.sch.json'].count, strings(JSON.parse(await read('basys2/src/gates.sch.json'))).reduce((s, x) => s + words(x, 'led'), 0));
  assert.equal(r.data.count, 18);
  assert.deepEqual(r.data.files.map(f => f.generated), [false, false, false, true]);
  assert.match(r.text, /^basys2\/src\/gates\.vhd \(4\) generated from its drawing: replace in the drawing$/m);
  assert.match(r.text, /^ {2}description: Logic gates: a 4-bit prime-number detector\. .*\\nMinterms: /m);
  assert.match(r.text, /\n18 result\(s\) in 4 file\(s\)$/);
});

test('find_in_project with replace: Replace All in the text sources, not in the generated HDL nor the drawing; groups; the gate', async () => {
  const sch = await read('basys2/src/gates.sch.json'), vhd = await read('basys2/src/gates.vhd'), tb = await read('basys2/sim/tb_gates.vhd');
  const r = await ok('find_in_project', { project: 'gates', text: 'LOC = "(\\w+)"', regex: true, match_case: true, replace: 'LOC = "$1" | IOSTANDARD = LVCMOS33' });
  assert.match(r.text, /\n6 result\(s\) in 1 file\(s\)\n6 replacement\(s\) in 1 file\(s\)$/);
  assert.deepEqual(r.data.replaced, [{ path: 'basys2/constraints/gates.ucf', count: 6 }]);
  assert.match(await read('basys2/constraints/gates.ucf'), /^NET "led<1>" LOC = "M11" \| IOSTANDARD = LVCMOS33 ;$/m);
  // a generated HDL file and the drawing found, not replaced; the test bench replaced
  const w = await ok('find_in_project', { project: 'gates', text: 'prime_sop', match_case: true, replace: 'prime_sum' });
  assert.deepEqual(w.data.files.map(f => [f.path, f.count]), [['basys2/sim/tb_gates.vhd', 2], ['basys2/src/gates.sch.json', 3], ['basys2/src/gates.vhd', 4]]);
  assert.match(w.text, /\n9 result\(s\) in 3 file\(s\)\n2 replacement\(s\) in 1 file\(s\)$/);
  assert.deepEqual([await read('basys2/src/gates.sch.json'), await read('basys2/src/gates.vhd'), await read('basys2/sim/tb_gates.vhd')], [sch, vhd, tb.split('prime_sop').join('prime_sum')]);
  // what the gate refuses is not written: a warning
  const before = await read('basys2/sim/tb_gates.vhd');
  const g = await ok('find_in_project', { project: 'gates', text: 'prime_sum', replace: 'x\0' });
  assert.match(g.text, /\nWARNING: basys2\/sim\/tb_gates\.vhd: not written: binary content \(a NUL byte\) in a text file\nNothing replaced$/);
  assert.deepEqual(g.data.replaced, []);
  assert.equal(await read('basys2/sim/tb_gates.vhd'), before);
});

test('find_in_project: its errors', async () => {
  await fails('find_in_project', { project: 'gates', text: '(', regex: true }, 'Invalid regular expression: Invalid regular expression: /(/gi: Unterminated group');
  await fails('find_in_project', { project: 'gates', text: '' }, 'text: the text to find');
  await fails('find_in_project', { project: 'gates', text: 'a', replace: 3 }, 'replace: a string');   // (the arguments' central check, #3535)
  await fails('find_in_project', { project: 'nothere', text: 'a' }, 'no project \'nothere\' in the workspace');
  await fails('find_in_project', { project: 'gates' }, 'missing text');
  assert.ok(fs.existsSync(path.join(process.env.SILINX_WORKSPACE, 'gates')));
});

test('find_in_project: a regular expression that backtracks without end stopped at the search\'s time limit, nothing replaced', { timeout: 60000 }, async () => {
  const { SEARCH_LIMIT_S } = await import('../server/mcp-find.js');
  await ok('write_file', { project: 'gates', path: 'basys2/src/long.vhd', text: `-- ${'a'.repeat(40)}b\n` });
  const t0 = Date.now();
  const msg = `the search took longer than ${SEARCH_LIMIT_S} s and was stopped: a simpler regular expression (one that does not repeat a repetition, as (a+)+)`;
  await fails('find_in_project', { project: 'gates', text: '(a+)+$', regex: true }, msg);
  await fails('find_in_project', { project: 'gates', text: '(a+)+$', regex: true, replace: 'x' }, msg);
  assert.ok(Date.now() - t0 < 4 * SEARCH_LIMIT_S * 1000);
  assert.equal(await read('basys2/src/long.vhd'), `-- ${'a'.repeat(40)}b\n`);
  // (the server answers again at once)
  assert.equal((await ok('find_in_project', { project: 'gates', text: 'aab' })).data.count, 1);
  await ok('delete_file', { project: 'gates', path: 'basys2/src/long.vhd' });
});

test('#5911 find_in_project: a register map, an AVR\'s assembly, a Pico\'s Python, an XDC and a circuit searched too, against the reference', async () => {
  await ok('new_project_from_example', { name: 'regs', example: 'regs-avr' });
  const rd = f => P.readFile('regs', f);
  const r = await ok('find_in_project', { project: 'regs', text: 'duty', whole_word: true });
  const by = Object.fromEntries(r.data.files.map(f => [f.path, f]));
  assert.deepEqual(Object.keys(by), ['fpga/pwm_regs.regs.json', 'fpga/pwm_regs.vhd', 'fpga/pwm_top.vhd', 'uno/regs.asm']);
  assert.deepEqual(r.data.files.map(f => [f.drawing, f.generated]), [[true, false], [false, true], [false, false], [false, false]]);
  for (const f of ['fpga/pwm_top.vhd', 'fpga/pwm_regs.vhd', 'uno/regs.asm']) assert.equal(by[f].count, words(await rd(f), 'duty'), f);
  assert.equal(by['fpga/pwm_regs.regs.json'].count, strings(JSON.parse(await rd('fpga/pwm_regs.regs.json'))).reduce((s, x) => s + words(x, 'duty'), 0));
  // (a Pico's program; an XDC and a circuit written in a project)
  await ok('new_project_from_example', { name: 'pico', example: 'uart-fpga-pico' });
  const py = await ok('find_in_project', { project: 'pico', text: 'uart', whole_word: true });
  assert.equal(py.data.files.find(f => f.path === 'pico/code.py')?.count, words(await P.readFile('pico', 'pico/code.py'), 'uart'));
  await ok('write_file', { project: 'pico', path: 'extra/top.xdc', text: 'set_property PACKAGE_PIN W5 [get_ports zzclk]\n' });
  await ok('write_file', { project: 'pico', path: 'extra/bb.circ.json', text: JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bb', parts: [{ id: 'zzled', type: 'led' }], wires: [] }) });
  const x = await ok('find_in_project', { project: 'pico', text: 'zz' });
  // (the circuit's HDL, made when it was written, found and marked generated from its drawing)
  assert.deepEqual(x.data.files.map(f => [f.path, f.drawing, f.generated, f.count]), [['extra/bb.circ.json', true, false, 1], ['extra/bb.vhd', false, true, words(await P.readFile('pico', 'extra/bb.vhd'), 'zzled')], ['extra/top.xdc', false, false, 1]]);
});

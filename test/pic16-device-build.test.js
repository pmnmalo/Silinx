// A PIC16 node's Build (#10325, core/pic16-device-build.js): its C compiled by Silinx's own compiler into its .hex, its
// console lines exact, in English and in Portuguese; its errors and warnings by the project's file and line; its headers in
// folders; the memory report. The build plan: a .hex given with its C left as it is by Build All and by a run, and by
// the device's own Build, which makes another beside it. The same in the browser edition and on the local server, and by the MCP; Check Syntax; an exercise's.
import './ui/core-hooks.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, waitJob } from './server-helpers.js';
import { buildPic16Node } from '../core/pic16-device-build.js';
import { firmwareFirst, needsBuild, nodePic16, planLine, systemBuildPlan } from '../core/bench-plan.js';
import { checkCpuC } from '../core/cpu-c.js';
import { MCU_BOARDS, readBenchModel } from '../core/bench-doc.js';
import { analyzeSystem } from '../core/bench-check.js';
import { programDebug } from '../core/program-vars.js';
import { gradeTests, summarize } from '../core/grade.js';
import { CHIPS } from '../packages/silinx-pic24/src/pic16/cc/index.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { tLines, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

let tmp, P, jobs;
before(async () => {
  tmp = await scratchEnv('silinx-pic16-build-');
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const node = (board = 'picdem2plus', more = {}) => ({ id: 'pic', kind: 'mcu', board, lang: 'c', interfaces: [], ...more });
const HEAD = '#include <xc.h>\n#pragma config FOSC = XT, WDTE = OFF, LVP = OFF\n';
const built = (texts, n = node()) => buildPic16Node(n, nodePic16(n, Object.keys(texts)), async (f) => texts[f]);

test('#10325 a PIC16\'s program: every C file of its folder, a header in a folder of its own, its lines, its memory, its .hex', async () => {
  const texts = { 'pic/main.c': `${HEAD}#include "lib/lamp.h"\nchar shown;\nvoid main(void) { TRISB = 0; for (;;) lamp(++shown); }\n`, 'pic/lib/lamp.c': '#include <xc.h>\n#include "lamp.h"\nvoid lamp(char v) { PORTB = v; }\n',
    'pic/lib/lamp.h': 'void lamp(char v);\n', 'pic/build/old.c': 'not C', 'other/x.c': 'not C' };
  const r = await built(texts);
  assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0]);
  assert.deepEqual(r.lines, ['pic: its program (2 C file(s) of pic/) for the PIC16F877A (PICDEM 2 Plus), by Silinx\'s PIC16 C compiler.', `pic: its firmware pic/build/pic.hex, ${r.size} program word(s).`,
    'Memory of pic (PIC16F877A, PICDEM 2 Plus):', `  Flash: ${r.size} of 8192 program words (0%)`, `  RAM: ${r.memory.rows[1].used} of 368 bytes (1%), its variables, its functions' own among them`]);
  assert.ok(r.size > 10 && r.memory.rows[1].used >= 2);
  assert.match(r.hex, /^:[\s\S]*\n:00000001FF\r?\n$/);
  assert.deepEqual(r.lines.map(tLines), ['pic: o seu programa (2 ficheiro(s) C de pic/) para o PIC16F877A (PICDEM 2 Plus), pelo compilador de C do PIC16 do Silinx.', `pic: o seu firmware pic/build/pic.hex, ${r.size} palavra(s) de programa.`,
    'Memória de pic (PIC16F877A, PICDEM 2 Plus):', `  Flash: ${r.size} de 8192 palavras de programa (0%)`, `  RAM: ${r.memory.rows[1].used} de 368 bytes (1%), as suas variáveis, com as das suas funções`]);
});

test('#10325 its errors and its warnings on the project\'s file and line; one of the whole program on its device; no .hex then', async () => {
  const bad = await built({ 'pic/main.c': `${HEAD}void main(void) {\n  float x;\n  PORTQ = 1;\n}\n` });
  assert.deepEqual([bad.ok, bad.hex, bad.errors, bad.error], [false, null, 2, 'pic: its program did not build (2 error(s), 0 warning(s))']);
  assert.deepEqual(bad.lines.slice(1).map((l) => /^ERROR: pic\/main\.c:(\d+): \S/.exec(l)?.[1]), ['4', '5']);
  const none = await built({ 'pic/a.c': 'char f(void) { return 1; }\n' });
  assert.deepEqual(none.lines.slice(1), ['ERROR: pic: there is no function main: void main(void)']);
  const warned = await built({ 'pic/main.c': `${HEAD}#pragma once\nvoid main(void) { }\n` });
  assert.deepEqual([warned.ok, warned.warnings, warned.lines.filter((l) => /^(ERROR|WARNING)/.test(l))], [true, 1, ['WARNING: pic/main.c:3: #pragma once is ignored']]);
  // (a program past the PICDEM 4's 224 bytes of RAM that the PICDEM 2 Plus holds)
  const big = { 'pic/main.c': '#include <xc.h>\nchar a[90], b[90], c[80];\nvoid main(void) { a[0] = b[0] = c[0] = PORTB; }\n' };
  assert.equal((await built(big)).ok, true);
  const small = await built(big, node('picdem4'));
  assert.equal(small.ok, false);
  assert.match(small.lines[1], /^ERROR: pic(\/main\.c:\d+)?: /);
});

test('#10325 its plan: built into its build/, its record; a .hex given with its C left by Build All and by a run; no C, said', () => {
  const plan = (files, n = {}, records = {}) => systemBuildPlan({ nodes: [node('picdem2plus', n)] }, { files, records });
  const first = plan(['pic/main.c', 'pic/lamp.h']);
  assert.equal(planLine(first.nodes[0]), 'pic: not built (no pic/build/pic.hex yet); compiled by Silinx\'s PIC16 C compiler to pic/build/pic.hex, programmed by hand, with MPLAB IPE and a PICkit');
  assert.deepEqual([first.nodes[0].sources, firmwareFirst(first).length], [['pic/lamp.h', 'pic/main.c'], 1]);
  const given = plan(['pic/main.c', 'pic/xc8.hex'], { firmware: 'pic/xc8.hex' }), e = given.nodes[0];
  assert.equal(planLine(e), 'pic: given (its .hex pic/xc8.hex, made outside Silinx); its image pic/xc8.hex, programmed by hand, with MPLAB IPE and a PICkit');
  assert.deepEqual([needsBuild(e), needsBuild(e, true), firmwareFirst(given)], [false, true, []]);
  // (Silinx's last build made it: Silinx's; the record of another .hex, its build/'s before, is not this one's)
  assert.equal(plan(['pic/main.c', 'pic/xc8.hex'], { firmware: 'pic/xc8.hex' }, { pic: { node: { firmware: 'pic/xc8.hex' }, sources: {} } }).nodes[0].state, 'out of date');
  assert.equal(plan(['pic/main.c', 'pic/xc8.hex', 'pic/build/pic.hex'], { firmware: 'pic/xc8.hex' }, { pic: { node: { firmware: 'pic/build/pic.hex' }, sources: {} } }).nodes[0].state, 'given');
  assert.deepEqual(plan(['pic/xc8.hex'], { firmware: 'pic/xc8.hex' }).nodes.map((x) => [x.state, x.build, x.reason]), [['given', null, 'its firmware pic/xc8.hex, no C to build']]);
  assert.deepEqual(plan([]).nodes.map((x) => [x.state, x.reason]), [['not buildable', 'no C in its folder pic/ (its main.c: write one)']]);
  assert.deepEqual(nodePic16(node('arduino-uno'), []), { error: 'pic: its board arduino-uno is not a PIC16 board' });
  for (const b of MCU_BOARDS.filter((x) => x.build === 'pic16')) assert.ok(CHIPS.includes(b.mcu), b.id);
  // (Check Bench: its firmware not built yet, a warning; another's missing, an error)
  const check = (firmware) => { const r = analyzeSystem({ nodes: [node('picdem2plus', { firmware })], links: [] }, { files: ['pic/main.c'] }).diags; return ['error', 'warning'].map((k) => r.filter((d) => d.severity === k).map((d) => d.message)); };
  assert.deepEqual(check('pic/a.hex'), [[], ['pic: its firmware pic/a.hex is not built yet (Implement\'s Build makes it from its C)']]);
  assert.deepEqual(check('pic/build/pic.hex'), [[], []]);
});

test('#10325 the local server\'s Build and Build All, and the browser edition\'s: the same .hex, record and lines; a .hex given left by Build All and by its own Build, which makes another its firmware', async () => {
  const { startSystemBuild } = await import('../server/bench-build-all.js');
  const { startFirmwareCompile } = await import('../server/avr-compile.js');
  const { buildDeviceProgram } = await import('../web/js/bench-firmware-build.js');
  const { handle } = await import('../server/mcp.js');
  const made = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'new_project', arguments: { name: 'p', start: 'single', board: 'picdem4' } } })).result;
  assert.equal(made.isError ?? false, false, made.content[0].text);
  const all = await waitJob(jobs, (await startSystemBuild('p', { node: '*' })).id);
  assert.equal(all.status, 'ok', all.lines.join('\n'));
  assert.deepEqual(all.lines.filter((l) => /WARNING|ERROR/.test(l)), []);
  assert.equal(all.lines.at(-1), 'Build: 1 device(s) built (picdem4), 0 failed, 0 left as they were.');
  const hex = await P.readFile('p', 'picdem4/build/picdem4.hex');
  const again = await waitJob(jobs, (await startSystemBuild('p', { node: '*' })).id);
  assert.equal(again.lines.at(-1), 'Build: 0 device(s) built, 0 failed, 1 left as they were (picdem4).');
  const one = await waitJob(jobs, (await startFirmwareCompile('p', { node: 'picdem4' })).id);
  assert.deepEqual([one.status, one.meta.toolchain], ['ok', 'pic16-cc']);
  // the page's, on the same files
  const files = Object.fromEntries(await Promise.all((await P.fileTree('p')).filter((f) => !/build\//.test(f)).map(async (f) => [f, await P.readFile('p', f)])));
  const model = () => readBenchModel(files['bench.circ.json'], { path: 'bench.circ.json', project: 'p' }).system.nodes.find((n) => n.id === 'picdem4');
  const lines = [], page = () => buildDeviceProgram({ project: 'p', file: 'bench.circ.json', node: model(), files: Object.keys(files), read: async (f) => files[f], write: async (f, x) => { files[f] = x; }, log: (l) => lines.push(l) });
  assert.deepEqual(await page(), { ok: true, hex: 'picdem4/build/picdem4.hex' });
  assert.equal(files['picdem4/build/picdem4.hex'], hex);
  assert.deepEqual(lines, one.lines.filter((l) => lines.includes(l)));
  assert.equal(JSON.stringify(JSON.parse(files['build/nodes/picdem4/firmware/built-from.json'])), JSON.stringify(JSON.parse(fs.readFileSync(`${P.projectDir('p')}/build/nodes/picdem4/firmware/built-from.json`, 'utf8'))));
  // (a .hex of XC8's in place of it, the other's record still there)
  await P.writeFile('p', 'picdem4/xc8.hex', ':00000001FF\n');
  await P.writeFile('p', 'bench.circ.json', (await P.readFile('p', 'bench.circ.json')).replace('picdem4/build/picdem4.hex', 'picdem4/xc8.hex'));
  const left = await waitJob(jobs, (await startSystemBuild('p', { node: '*' })).id);
  assert.equal(left.lines.at(-1), 'Build: 0 device(s) built, 0 failed, 1 left as they were (picdem4).');
  assert.equal(await P.readFile('p', 'picdem4/xc8.hex'), ':00000001FF\n');
  // (its own Build refused by the compiler: the .hex still the user's)
  const main = await P.readFile('p', 'picdem4/main.c');
  await P.writeFile('p', 'picdem4/main.c', main.replace('void main(void) {', 'void main(void) {\n    float x;'));
  const failed = await waitJob(jobs, (await startSystemBuild('p', { node: 'picdem4' })).id);
  assert.equal(failed.status, 'error');
  assert.equal(await P.readFile('p', 'picdem4/xc8.hex'), ':00000001FF\n');
  await P.writeFile('p', 'picdem4/main.c', main);
  // (built: its own .hex in build/, its firmware from then on; XC8's as it was, and up to date after)
  const NOW = 'picdem4: its firmware is now picdem4/build/picdem4.hex; picdem4/xc8.hex, made outside Silinx, is left as it is';
  const XC8 = ':00000001FF\n', bench = await P.readFile('p', 'bench.circ.json'), firmwareOf = (text) => readBenchModel(text, { path: 'bench.circ.json', project: 'p' }).system.nodes.find((n) => n.id === 'picdem4').firmware;
  assert.equal(firmwareOf(bench), 'picdem4/xc8.hex');
  for (const start of [() => startSystemBuild('p', { node: 'picdem4' }), () => startFirmwareCompile('p', { node: 'picdem4' })]) {
    await P.writeFile('p', 'bench.circ.json', bench);
    await P.deleteFile('p', 'picdem4/build/picdem4.hex');
    const own = await waitJob(jobs, (await start()).id);
    assert.equal(own.status, 'ok', own.lines.join('\n'));
    assert.deepEqual(own.lines.filter((l) => /its firmware/.test(l)), [`picdem4: its firmware picdem4/build/picdem4.hex, ${one.lines.join('\n').match(/, (\d+) program word/)[1]} program word(s).`, NOW]);
    if (own.kind === 'build') assert.equal(own.lines.at(-2), 'picdem4: built, picdem4/build/picdem4.hex.');
    assert.deepEqual([await P.readFile('p', 'picdem4/xc8.hex'), await P.readFile('p', 'picdem4/build/picdem4.hex')], [XC8, hex]);
    assert.equal(firmwareOf(await P.readFile('p', 'bench.circ.json')), 'picdem4/build/picdem4.hex');
    assert.equal((await waitJob(jobs, (await startSystemBuild('p', { node: '*' })).id)).lines.at(-1), 'Build: 0 device(s) built, 0 failed, 1 left as they were (picdem4).');
  }
  assert.equal(tLines(NOW), 'picdem4: o seu firmware é agora picdem4/build/picdem4.hex; picdem4/xc8.hex, feito fora do Silinx, fica como está');
  // the page's: the same, its list of files not read since the .hex came
  const listed = Object.keys(files);
  Object.assign(files, { 'picdem4/xc8.hex': XC8, 'bench.circ.json': bench });
  const record = files['build/nodes/picdem4/firmware/built-from.json'];
  const here = (names) => { lines.length = 0; return buildDeviceProgram({ project: 'p', file: 'bench.circ.json', node: model(), files: names, read: async (f) => { if (!(f in files)) throw new Error(`no ${f}`); return files[f]; }, write: async (f, x) => { files[f] = x; }, log: (l) => lines.push(l) }); };
  for (const names of [listed, Object.keys(files)]) {
    for (const rec of [record, 'not JSON']) {
      Object.assign(files, { 'bench.circ.json': bench, 'build/nodes/picdem4/firmware/built-from.json': rec });
      assert.deepEqual(await here(names), { ok: true, hex: 'picdem4/build/picdem4.hex' });
      assert.deepEqual([files['picdem4/xc8.hex'], firmwareOf(files['bench.circ.json']), lines.at(-1)], [XC8, 'picdem4/build/picdem4.hex', NOW]);
      assert.equal(JSON.parse(files['build/nodes/picdem4/firmware/built-from.json']).node.firmware, 'picdem4/build/picdem4.hex');
    }
  }
  // (a firmware outside build/ not there yet is made where it says, and made again: Silinx's own)
  files['bench.circ.json'] = bench.replace('picdem4/xc8.hex', 'picdem4/mine.hex');
  for (const was of [undefined, 'old']) {
    if (was) files['picdem4/mine.hex'] = was;
    assert.deepEqual(await here(Object.keys(files)), { ok: true, hex: 'picdem4/mine.hex' });
    assert.deepEqual([files['picdem4/mine.hex'], firmwareOf(files['bench.circ.json']), lines.filter((l) => /left as it is|set to/.test(l))], [hex, 'picdem4/mine.hex', []]);
  }
});

test('#10325 no variable nor line of a PIC16\'s program is said to a debugger yet; its folder\'s .asm never read as an AVR\'s', async () => {
  const n = node('picdem2plus', { firmware: 'pic/a.hex' }), texts = { 'pic/a.asm': '.dseg\nv: .byte 1\n.cseg\nnop\n', 'pic/main.c': 'void main(void) { }\n' };
  assert.equal(await programDebug(n, Object.keys(texts), async (f) => texts[f], ':020000000000FE\n:00000001FF\n'), null);
});

test('#10325 Check Syntax of a PIC16\'s C: the headers its compiler has, no warning; another, said', () => {
  const said = (h) => checkCpuC(`#include <${h}>\nvoid main(void) { }\n`, 'pic/main.c', 'pic16', { files: ['pic/main.c'] }).diagnostics.map((d) => [d.line, d.severity, d.message]);
  for (const h of ['xc.h', 'stdint.h', 'stdbool.h', 'stddef.h', 'stdio.h', 'string.h']) assert.deepEqual(said(h), [], h);
  for (const h of ['stdlib.h', 'math.h']) assert.deepEqual(said(h), [[1, 'warning', `the header '${h}' is not one of Silinx's PIC16 C compiler's that Silinx knows: Build says whether Silinx's PIC16 C compiler has it`]]);
});

test('#10325 an exercise of a PIC16\'s program: Accepted, a Wrong Answer, a Compile Error on its line; its serial port not graded, said', async () => {
  const ex = { silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board: 'picdem2plus' }, tests: [{ id: 'run', visible: true, points: 10, kind: 'run', ms: 20, controls: [{ control: 'RC0', value: 1 }, { control: 'RC0', value: 0, at_ms: 10 }], expect: [{ pin: 'RB1', value: 1, at_ms: 5 }, { pin: 'RB1', value: 0, at_ms: 15 }] }] };
  const project = { name: 'lamp', version: 2, board: 'picdem2plus', files: [] };
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: 'lamp', parts: [{ id: 'PD1', type: 'picdem2plus', x: 0, y: 0, label: 'pic' }], wires: [] });
  const grade = async (body) => { const files = new Map(Object.entries({ 'silinx.json': JSON.stringify(project), 'bench/bench.circ.json': bench, 'pic/main.c': `${HEAD}void main(void) { TRISB = 0; for (;;) { ${body} } }\n` }));
    const r = summarize(ex, 's', await gradeTests(ex, { name: 's', project, files }, { tools: {} })); return [r.verdict, r.design.messages, r.design.warnings, r.tests.map((x) => [x.verdict, ...x.messages])]; };
  assert.deepEqual(await grade('PORTBbits.RB1 = PORTCbits.RC0;'), ['AC', [], [], [['AC']]]);
  assert.deepEqual(await grade('PORTBbits.RB1 = 1;'), ['WA', [], [], [['WA', 'at 15 ms: RB1 is 1, expected 0']]]);
  const ce = await grade('PORTQ = 1;');
  assert.equal(ce[0], 'CE');
  assert.match(ce[1][0], /^pic\/main\.c:3: /);
});

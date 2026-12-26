// A dsPIC33's C in the IDE (#11044): its board's starter and New Source's main.c built by Silinx's XC16 through the local server's
// Build and as the page's Build builds it, the same .hex, no warning, run on silinx-pic24's dsPIC33; the JTAG port's warning; an
// error and a warning by the project's file and line; its assembly beside its C; Try it's function called (its result, its global
// above 0x8000, its cycles); the debugger's lines and variables; the MCP's Build and Try it; a Microchip XC16 of this computer
// without this chip's support, said. What needs the package's dsPIC33 is not run with a pin that has none (NO_DSPIC33).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob } from './server-helpers.js';
import { NO_DSPIC33 } from './xc16-example-build.mjs';
import { DspicExplorer1632, DspicNode } from '../packages/silinx-pic24/src/dspic/index.js';
import { sourceText } from '../core/new-source-text.js';
import { nodeProgram, isPic24, isXc16, xc16Commands } from '../core/xc16-compile.js';
import { buildPic24Node, openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';
import { XC16_OPEN_NAME } from '../core/xc16-pin.js';
import { nodeProgramOf } from '../core/device-program-build.js';
import { programDebug } from '../core/program-vars.js';

const tmp = await scratchEnv('silinx-xc16-dspic33-build-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { tryPic24 } = await import('../server/xc16-try.js');
const { runXc16 } = await import('../server/xc16-compile.js');
const { projectSystemOf } = await import('../server/bench-plan.js');
const { handle } = await import('../server/mcp.js');

const BOARD = 'explorer-1632-dspic33', NAME = 'Explorer 16/32 (dsPIC33EP512MU810)', NODE = { id: 'dspic', kind: 'mcu', board: BOARD };
const RUN = { skip: NO_DSPIC33, timeout: 300000 };
async function call(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
// a project of the board, its starter's main.c or `files` in its place; its Build's job
async function project(name, files = null) {
  await ok('new_project', { name, start: 'single', board: BOARD });
  if (files) for (const [f, text] of Object.entries(files)) await P.writeFile(name, `dspic/${f}`, text);
}
const build = async (name) => waitJob(jobs, (await startFirmwareCompile(name, { node: 'dspic' })).id, { timeoutMs: 280000 });
const told = (lines) => lines.filter((l) => /^(ERROR|WARNING)/.test(l));
const lit = (b) => Object.entries(b.leds()).filter(([, on]) => on).map(([d]) => d);

test('#11044 XC16 builds a dsPIC33\'s C as a PIC24\'s: its device, its linker script; its program all in assembly XC16\'s too, no silinx-pic24 assembler', () => {
  assert.deepEqual([isXc16(NODE), isPic24(NODE), isXc16({ board: 'explorer-1632' }), isXc16({ board: 'explorer-1632-pic32' }), isXc16({ board: 'constructor' }), isXc16({}), isXc16(null)], [true, false, true, false, false, false, false]);
  const p = nodeProgramOf(NODE, ['dspic/main.c', 'dspic/io.h', 'dspic/build/x.c']);
  assert.deepEqual([p.kind, p.prog.device.mcpu, p.prog.units, p.prog.hex], ['pic24-c', '33EP512MU810', ['dspic/main.c'], 'dspic/build/dspic.hex']);
  assert.deepEqual([nodeProgramOf(NODE, ['dspic/a.s', 'dspic/b.s']).kind, nodeProgramOf({ ...NODE, id: 'pic', board: 'explorer-1632' }, ['pic/a.s']).kind], ['pic24-c', 'pic24-asm']);
  const [gcc] = xc16Commands({ id: 'dspic', device: p.prog.device, units: ['src/main.c'], bin: '/x/bin', root: '/x' });
  assert.deepEqual([gcc[1][0], gcc[1][gcc[1].indexOf('-T') + 1]], ['-mcpu=33EP512MU810', '/x/support/dsPIC33E/gld/p33EP512MU810.gld']);
});

test('#11044 Microchip\'s XC16 of this computer without the dsPIC33E\'s support: said, nothing run', async () => {
  const root = path.join(tmp, 'xc16-no33e'), device = nodeProgram(NODE, ['dspic/main.c']).device;
  fs.mkdirSync(path.join(root, 'support/PIC24F/gld'), { recursive: true });
  await assert.rejects(runXc16({ log: () => assert.fail('nothing run') }, { name: 'x', node: NODE, root, tool: { via: 'local', bin: path.join(root, 'bin'), root, version: '2.10' }, commands: xc16Commands, device, units: ['src/main.c'] }),
    { status: 400, message: 'dspic: XC16 2.10 installed here has no linker script of the dsPIC33EP512MU810 (its dsPIC33E support)' });
});

test('#11044 the board\'s starter built by the server\'s Build, no warning, the lines it says; the page\'s Build makes the same .hex; its LED D3 blinks every half second', RUN, async () => {
  await project('start');
  const j = await build('start');
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(told(j.lines), []);
  assert.ok(j.lines.some((l) => l.startsWith(`dspic: its program (1 C and assembly file(s) of dspic/) for the dsPIC33EP512MU810 (${NAME}), by ${XC16_OPEN_NAME}, -O1`)), j.lines.join('\n'));
  const hex = fs.readFileSync(path.join(P.projectDir('start'), 'dspic/build/dspic.hex'), 'utf8');
  // (the page's: its worker's run, here in this process)
  const { serverXc16 } = await import('../server/xc16-open.js');
  const xc16 = await serverXc16(), read = (f) => P.readFile('start', f);
  const run = async ({ files, id, mcpu, units }) => { const log = [], r = await runOpenXc16Steps(xc16, openXc16Steps({ id, mcpu, units }), files, { log: (l) => log.push(l) }); return { ...r, log: log.join('\n') }; };
  const r = await buildPic24Node(run, NODE, nodeProgram(NODE, ['dspic/main.c']), read);
  assert.deepEqual([r.ok, r.errors, r.warnings, told(r.lines), r.hex === hex, r.memory.rows.map((x) => x.size)], [true, 0, 0, [], true, [175104, 53248]], r.lines.join('\n'));
  const node = new DspicNode({ hex }), board = new DspicExplorer1632(node.device), seen = [];
  for (const ms of [250, 750, 1250, 1750]) { node.run(ms * 1e9); seen.push(lit(board)); }
  assert.deepEqual([seen, node.messages().filter((m) => m.kind !== 'info')], [[['D3'], [], ['D3'], []], []]);
});

test('#11044 New Source\'s main.c and header: built with no warning, D3 to D10 lit', RUN, async () => {
  await project('src', { 'main.c': await sourceText('c_source', { file: 'main', device: 'dspic33' }), 'io.h': await sourceText('c_header', { file: 'io', device: 'dspic33' }) });
  const j = await build('src');
  assert.deepEqual([j.status, told(j.lines)], ['ok', []], j.lines.join('\n'));
  const node = new DspicNode({ hex: fs.readFileSync(path.join(P.projectDir('src'), 'dspic/build/dspic.hex'), 'utf8') }), board = new DspicExplorer1632(node.device);
  node.run(5e9);
  assert.deepEqual([lit(board), node.messages().filter((m) => m.kind !== 'info')], [['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'], []]);
});

test('#11044 its messages: the JTAG port left on while port A is used; an unused variable\'s warning; an error, each by its file and line; an assembly file beside its C built', RUN, async () => {
  const MAIN = '#include <xc.h>\nint twice(int x);\nint main(void) {\n    int unused;\n    TRISA = 0;\n    LATA = twice(3);\n    while (1) { }\n}\n';
  await project('msg', { 'main.c': MAIN, 'twice.s': '    .text\n    .global _twice\n_twice:\n    add W0, W0, W0\n    return\n' });
  const j = await build('msg');
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(told(j.lines).map((l) => l.replace(/\(#pragma config.*$/, '(…')), ['WARNING: dspic/main.c:4:9: unused variable \'unused\'',
    'WARNING: dspic: its program leaves the JTAG port on (FICD\'s JTAGEN, erased) and dspic/main.c uses port A: RA0, RA1, RA4 and RA5 (the LEDs D3, D4, D7, D8) are the JTAG port\'s TMS, TCK, TDI and TDO, not the program\'s (…']);
  await P.writeFile('msg', 'dspic/main.c', MAIN.replace('twice(3)', 'thrice'));
  const e = await build('msg');
  assert.equal(e.status, 'error');
  assert.ok(told(e.lines).some((l) => /^ERROR: dspic\/main\.c:6:\d+: 'thrice' undeclared/.test(l)), e.lines.join('\n'));
});

test('#11044 Try it a C function of a dsPIC33: its result, the global it changed (one above 0x8000 too), its cycles; the MCP\'s try_it the same', RUN, async () => {
  const C = '#include <xc.h>\n#pragma config JTAGEN = OFF\nint count;\n__eds__ int far_one __attribute__((space(eds), address(0x9000)));\nlong area(int a, int b) {\n    count += 2;\n    return (long)a * b;\n}\nvoid set(int v) {\n    far_one = v;\n}\nint main(void) {\n    while (1) { }\n}\n';
  await project('fn', { 'main.c': C });
  const r = await tryPic24('fn', { file: 'dspic/main.c', fn: 'area', args: [300, -200] });
  assert.deepEqual([r.error, r.node, r.returned, r.result, r.globals, r.pins, r.warnings], [undefined, 'dspic', true, -60000, [{ name: 'count', before: 0, after: 2 }], [], []]);
  assert.ok(r.cycles > 3 && r.cycles < 60, `${r.cycles} cycles`);
  const f = await tryPic24('fn', { file: 'dspic/main.c', fn: 'set', args: [77] });
  assert.deepEqual([f.error, f.returned, f.globals], [undefined, true, [{ name: 'far_one', before: 0, after: 77 }]]);
  const m = await ok('try_it', { project: 'fn', file: 'dspic/main.c', routine: 'area', arguments: [300, -200] });
  assert.deepEqual([m.data.result, m.data.cycles], [-60000, r.cycles], m.text);
});

test('#11044 its debugger: the C lines at their addresses, its functions and its globals from its Build\'s ELF; none for another .hex', RUN, async () => {
  await project('dbg', { 'main.c': '#include <xc.h>\n#pragma config JTAGEN = OFF\nvolatile int steps;\nvoid step(void) {\n    steps += 1;\n}\nint main(void) {\n    while (1) step();\n}\n' });
  assert.equal((await build('dbg')).status, 'ok');
  const files = await P.fileTree('dbg'), node = (await projectSystemOf('dbg')).model.nodes.find((n) => n.id === 'dspic'), read = (f) => P.readFile('dbg', f);
  const hex = await read(node.firmware), d = await programDebug(node, files, read, hex);
  assert.deepEqual([d.file, d.vars.map((v) => [v.name, v.size]), d.routines.map((r) => r.name).filter((x) => /^(step|main)$/.test(x)), [...new Set(d.lines.map((l) => `${l.file}:${l.line}`))].includes('dspic/main.c:5')],
    ['dspic/main.c', [['steps', 2]], ['step'], true]);
  assert.ok(d.vars[0].addr >= 0x1000 && d.vars[0].addr < 0x8000, String(d.vars[0].addr));
  await project('dbg2');
  assert.equal((await build('dbg2')).status, 'ok');
  assert.equal(await programDebug(node, files, read, await P.readFile('dbg2', 'dspic/build/dspic.hex')), null);
});

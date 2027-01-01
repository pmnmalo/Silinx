// A PIC32's C in the IDE (#11103): its board's starter and New Source's main.c built by GNU GCC in WebAssembly (@silinx/mips-gcc)
// through the local server's Build and as the page's Build builds it, the same .hex, no warning, run on silinx-pic24's PIC32; an
// error and a warning by the project's file and line, a name no file defines, a memory that overflows, a setting the chip has not;
// Build All; a .hex made outside Silinx left as it is by Build All; the MCP's Build and Try it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { NODE, board, buildFiles, builtHex, told } from './mips-gcc-lib.mjs';
import { sourceText } from '../core/new-source-text.js';
import { isPic32, nodePic32 } from '../core/bench-plan.js';
import { MIPS_GCC_NAME } from '../core/mips-gcc-pin.js';
import { nodeProgramOf } from '../core/device-program-build.js';

const tmp = await scratchEnv('silinx-pic32-c-build-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);

const BOARD = NODE.board, NAME = 'Explorer 16/32 (PIC32MX360F512L)', RUN = { timeout: 300000 };
async function project(name, files = {}) {
  await ok('new_project', { name, start: 'single', board: BOARD });
  for (const [f, text] of Object.entries(files)) await P.writeFile(name, `pic32/${f}`, text);
}
const build = async (name, node = 'pic32') => waitJob(jobs, (await startFirmwareCompile(name, { node })).id, { timeoutMs: 280000 });
const hexOf = (name, f = 'pic32/build/pic32.hex') => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');

test('#11103 the program a PIC32\'s folder holds: its C and headers, its build/ left out; none, said; no other board\'s', () => {
  assert.deepEqual([isPic32(NODE), isPic32({ board: 'explorer-1632' }), isPic32({ board: 'constructor' }), isPic32({}), isPic32(null)], [true, false, false, false, false]);
  const files = ['pic32/main.c', 'pic32/io.h', 'pic32/build/x.c', 'other/a.c', 'pic32/notes.txt'];
  const prog = { device: 'pic32mx360f512l', sources: ['pic32/io.h', 'pic32/main.c'], hex: 'pic32/build/pic32.hex' };
  assert.deepEqual([nodePic32(NODE, files), nodePic32({ ...NODE, firmware: 'pic32/a.hex' }, files).hex, nodeProgramOf(NODE, files)], [prog, 'pic32/a.hex', { kind: 'pic32', prog }]);
  assert.deepEqual([nodePic32(NODE, ['pic32/io.h', 'pic32/a.asm']), nodePic32({ id: 'pic', board: 'explorer-1632' }, files)],
    [{ error: 'pic32: no C or assembly in its folder pic32/ (its main.c: write one)' }, { error: 'pic: its board explorer-1632 is not a PIC32 board' }]);
});

test('#11103 the board\'s starter built by the server\'s Build, no warning, the lines it says; the page\'s Build makes the same .hex; its LED D3 blinks every half second', RUN, async () => {
  await project('start');
  const j = await build('start');
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(told(j.lines), []);
  assert.ok(j.lines.includes(`pic32: its program (1 C and assembly file(s) of pic32/) for the PIC32MX360F512L (${NAME}), by ${MIPS_GCC_NAME}.`), j.lines.join('\n'));
  assert.ok(j.lines.some((l) => /^pic32: its firmware pic32\/build\/pic32\.hex, \d+ bytes of the flash\.$/.test(l)), j.lines.join('\n'));
  const hex = hexOf('start'), r = await buildFiles({ 'main.c': await P.readFile('start', 'pic32/main.c') });
  assert.deepEqual([r.ok, r.errors, r.warnings, r.hex === hex, r.memory.rows.map((x) => x.size)], [true, 0, 0, true, [512 * 1024, 32 * 1024]], r.lines.join('\n'));
  const b = board(hex), seen = [];
  for (const ms of [250, 750, 1250, 1750]) { b.run(ms); seen.push(b.lit()); }
  assert.deepEqual([seen, b.messages()], [[['D3'], [], ['D3'], []], []]);
});

test('#11103 New Source\'s main.c and header: built with no warning', RUN, async () => {
  const src = await sourceText('c_source', { file: 'main', device: 'pic32' }), io = await sourceText('c_header', { file: 'io', device: 'pic32' });
  assert.doesNotMatch(src, /XC32/);
  await builtHex({ 'main.c': `${src}#include "io.h"\nint main(void) { for (;;) { } }\n`, 'io.h': io });
});

test('#11103 its messages: a warning and an error by the project\'s file and line; a name no file defines; a setting the chip has not', RUN, async () => {
  const MAIN = '#include <xc.h>\nint twice(int x);\nint main(void) {\n    int n = "a";\n    LATA = twice(n);\n    for (;;) { }\n}\n';
  await project('msg', { 'main.c': MAIN.replace('"a"', '3'), 'sub/twice.c': 'int twice(int x) {\n#warning check it\n    return 2 * x;\n}\n' });
  const j = await build('msg');
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(told(j.lines), ['WARNING: pic32/sub/twice.c:2:2: #warning check it [-Wcpp]']);
  const said = async (text, more = {}) => { const r = await buildFiles({ 'main.c': text, ...more }); assert.equal(r.ok, false); assert.equal(r.error, `pic32: its program did not build (${r.errors} error(s), ${r.warnings} warning(s))`); return told(r.lines); };
  assert.deepEqual(await said(MAIN), ['ERROR: pic32/main.c:4:13: initialization of \'int\' from \'char *\' makes integer from pointer without a cast [-Wint-conversion]']);
  assert.deepEqual(await said(MAIN.replace('"a"', '3')), ['ERROR: pic32/main.c:5: undefined reference to `twice\'']);
  assert.deepEqual(await said('#include <xc.h>\n#pragma config FNOSC = XYZ\nint main(void) { }\n').then((l) => l.map((x) => x.split(':').slice(0, 3).join(':'))), ['ERROR: pic32/main.c:2']);
  const big = await said('#include <xc.h>\nchar all[40000];\nint main(void) { all[LATA] = 1; for (;;) { } }\n');
  assert.ok(big.length && big.every((l) => /^ERROR: mipsel-elf-ld: /.test(l)) && /region `ram' overflowed/.test(big.join('\n')), big.join('\n'));
});

test('#11103 Build All builds it, and leaves a .hex made outside Silinx as it is; the device\'s own Build makes its own beside it', RUN, async () => {
  await project('all');
  const j = await build('all', '*');
  assert.deepEqual([j.status, told(j.lines)], ['ok', []], j.lines.join('\n'));
  const mine = hexOf('all');
  await project('given');
  await P.writeFile('given', 'pic32/xc32.hex', mine);
  const bench = JSON.parse(await P.readFile('given', 'bench.circ.json')), part = bench.parts.find((p) => p.type === BOARD);
  await ok('edit_circuit', { project: 'given', path: 'bench.circ.json', operations: [{ op: 'set', id: part.id, firmware: 'pic32/xc32.hex' }] });
  const own = await build('given');
  assert.equal(own.status, 'ok', own.lines.join('\n'));
  assert.ok(own.lines.includes('pic32: its firmware is now pic32/build/xc32.hex; pic32/xc32.hex, made outside Silinx, is left as it is') || own.lines.includes('pic32: its firmware is now pic32/build/pic32.hex; pic32/xc32.hex, made outside Silinx, is left as it is'), own.lines.join('\n'));
  assert.equal(hexOf('given', 'pic32/xc32.hex'), mine);
});

test('#11103 the MCP: run_process builds it, try_it runs it on its board, no warning', RUN, async () => {
  await project('mcp');
  await ok('run_process', { project: 'mcp', process: 'build', node: 'pic32' });
  const s = await ok('try_it', { project: 'mcp', bench: 'bench.circ.json', time_ns: 250e6 });
  assert.deepEqual([Object.entries(s.data.boards.pic32.leds).filter(([, v]) => v > 0.5).map(([d]) => d), s.data.warnings, s.data.errors], [['D3', 'D10'], [], []]);
});

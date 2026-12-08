// A PIC24's C program in Simulate (#7069, as #6618's Arduino sketch): XC16's ELF (test/fixtures/xc16-vars: main.c built
// by XC16 2.10 with Silinx's options and -g, on the machine that has it, then cut by scripts/xc16-fixture.mjs to our
// code alone: none of Microchip's, its start-up Silinx's own, so XC16's .dinit is not run and count16, initialised to 7
// in main.c, starts at 0), its debug sections unpadded, its DWARF 2 line
// table as xc16-objdump -d -l says it (vars.dis's markers), its globals as xc16-objdump -t (vars.sym); refused when it
// is not the firmware's; programDebug's for a PIC24 node with C; the adapter (core/system-sim-pic24.js) on it: a
// breakpoint on a C line, Step Out, Continue, the call stack by the C functions, its globals' changes (XC16's start-up
// setting count16 = 7 first); the build keeping the ELF (the XC16 stand-in giving the fixture) and the MCP's simulate
// stopping at the C line.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pic24CDebug, isPic30Elf } from '../core/pic24-c-debug.js';
import { elfSections, elfSymbols } from '../core/elf-dwarf.js';
import { programDebug } from '../core/program-vars.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';
import { assemblePic24Node } from '../core/pic24-asm-node.js';
import { Pic24Board } from '../core/system-sim-pic24.js';
import { nodeBreaks } from '../core/system-breaks.js';
import { stackText } from '../core/system-debug.js';
import { scratchEnv, writeConfig } from './server-helpers.js';

const FIX = path.join(import.meta.dirname, 'fixtures/xc16-vars');
const ELF = new Uint8Array(fs.readFileSync(path.join(FIX, 'vars.elf'))), HEX = fs.readFileSync(path.join(FIX, 'vars.hex'), 'utf8');
const MAIN = fs.readFileSync(path.join(FIX, 'main.c'), 'utf8');
const NAMES = { 'main.c': 'pic/main.c' };

test('#7069 XC16\'s ELF: its line table as xc16-objdump -l says it, its globals and functions as xc16-objdump -t; refused when not the firmware\'s', () => {
  assert.equal(isPic30Elf(ELF), true);
  // (the fixture our code alone, scripts/xc16-fixture.mjs's cut: main.c's .text, its symbols, its line table)
  assert.deepEqual(elfSections(ELF).map(x => x.name), ['', '.text', '.debug_line', '.symtab', '.strtab', '.shstrtab']);
  assert.deepEqual(elfSymbols(ELF).map(x => x.name).filter(Boolean).sort(), ['_bump', '_count16', '_count8', '_flag', '_main', '_total']);
  const d = pic24CDebug(ELF, parseHex(HEX).program, NAMES);
  // (the line markers of xc16-objdump -d -l, each before its first instruction: bump's 12 to 15, main's 18 to 23)
  assert.deepEqual(d.lines.map(l => [l.line, l.addr]), [[12, 0x20a], [13, 0x20c], [14, 0x20e], [15, 0x21e], [18, 0x220], [19, 0x222], [21, 0x224], [22, 0x22a], [23, 0x234]]);
  assert.ok(d.lines.every(l => l.file === 'pic/main.c'));
  // (xc16-objdump -t: _count8 0x800 1, _total 0x802 4, _flag 0x806 1, _count16 0x808 2; _bump 0x20a, _main 0x220)
  assert.deepEqual(d.data, [{ name: 'count8', addr: 0x800, size: 1 }, { name: 'total', addr: 0x802, size: 4 }, { name: 'flag', addr: 0x806, size: 1 }, { name: 'count16', addr: 0x808, size: 2 }]);
  assert.deepEqual(['bump', 'main'].map(n => d.routines.find(r => r.name === n).addr), [0x20a, 0x220]);
  // (another firmware: its code not the ELF's; a source of another name; not XC16's ELF)
  const other = parseHex(HEX).program.slice();
  other[0x20c >> 1] ^= 1;
  assert.equal(pic24CDebug(ELF, other, NAMES), null);
  assert.equal(pic24CDebug(ELF, parseHex(HEX).program, { 'x.c': 'pic/x.c' }), null);
  assert.equal(pic24CDebug(new Uint8Array(64), parseHex(HEX).program, NAMES), null);
});

test('#7069 programDebug: a PIC24 node with C, its Build\'s ELF its variables and lines; none with no ELF or another firmware', async () => {
  const node = { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/vars.hex' };
  const stored = { 'pic/main.c': MAIN, [debugElfPath('pic')]: elfText(ELF) };
  const read = async p => { if (!(p in stored)) throw new Error(`no ${p}`); return stored[p]; };
  // (its source named main.c, as XC16 had it, or src/main.c, as Silinx's build has it: the node's pic/main.c)
  const d = await programDebug(node, ['pic/main.c'], read, HEX);
  assert.deepEqual([d.file, d.lines.length, d.vars.map(v => v.name), d.code], ['pic/main.c', 9, ['count8', 'total', 'flag', 'count16'], {}]);
  // (another firmware: none)
  const blinky = { main: 'pic/blinky.asm', hex: 'pic/build/blinky.hex' };
  const other = assemblePic24Node({ id: 'pic', board: 'explorer-1632' }, blinky, fs.readFileSync(path.join(import.meta.dirname, '../examples/blinky-pic24/pic/blinky.asm'), 'utf8')).hex;
  assert.equal(await programDebug(node, ['pic/main.c'], read, other), null);
  delete stored[debugElfPath('pic')];
  assert.equal(await programDebug(node, ['pic/main.c'], read, HEX), null);
});

function board(breakpoints = []) {
  const d = pic24CDebug(ELF, parseHex(HEX).program, NAMES);
  const debug = { file: 'pic/main.c', code: {}, lines: d.lines, data: d.data, routines: d.routines };
  return new Pic24Board({ firmware: { name: 'pic/vars.hex', data: HEX, vars: d.data.filter(v => v.size <= 4), debug, breaks: nodeBreaks(debug, breakpoints) } });
}

test('#7069 the PIC24 on XC16\'s program: a breakpoint on a C line, Step Out, Continue, its call stack by its functions, its globals\' changes', () => {
  const b = board([{ file: 'pic/main.c', line: 13 }]), changes = [];
  b.watchVars((n, t, x) => changes.push([n, t, x]));
  b.run(5e8);
  const h = b.takeBreak();
  assert.deepEqual([h.file, h.line, h.pc], ['pic/main.c', 13, 0x20c]);
  assert.equal(stackText(b.debugState().stack), 'bump (pic/main.c:13) ← main (pic/main.c:21)');
  // (count8 bumped by line 12 when it stops; count16 0: XC16's .dinit, which would set it to 7, not in the fixture)
  assert.deepEqual(Object.fromEntries(['count8', 'count16'].map(n => [n, changes.filter(c => c[0] === n).at(-1)[2]])), { count8: 3, count16: 0 });
  assert.equal(b.resume({ mode: 'out' }), null);
  b.run(b.now + 1e8);
  assert.deepEqual([b.takeBreak().line, stackText(b.debugState().stack)], [22, 'main (pic/main.c:22)']);
  assert.equal(b.resume({}), null);
  b.run(b.now + 1e8);
  assert.equal(b.takeBreak().line, 13);
  // (its memory's rows: its globals' labels)
  assert.match(JSON.stringify(b.debugState().memory[0].labels), /count8/);
  // (each global's changes in order: count16 2 (from 0, no .dinit); total -3, its two words written one after the other;
  // flag 1)
  const of = n => changes.filter(c => c[0] === n).map(c => c[2]);
  assert.deepEqual([of('count8'), of('count16'), of('total'), of('flag')], [[0, 3, 6], [0, 2], [0, 0xfffd, 0xfffffffd], [0, 1]]);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-pic24-c-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7069 the MCP: Build keeps XC16\'s ELF; Simulate stops at a line of the C, its call stack; the globals in the VCD', { timeout: 120000, skip: process.platform === 'win32' }, async () => {
  const STUB = path.join(import.meta.dirname, 'fixtures/xc16-stub/v2.10/bin');
  await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } });
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'pc', board: 'explorer-1632' })).isError, false);
  await P.trustProject('pc');
  for (const f of (await P.fileTree('pc')).filter(f => /^pic\/.*\.(asm|s)$/.test(f))) await P.deleteFile('pc', f);
  // (the stand-in gives the fixture's ELF, its .hex the node's firmware)
  await P.writeFile('pc', 'pic/main.c', `${MAIN}//stub-fixture xc16-vars\n`);
  const b = await call('run_process', { project: 'pc', process: 'firmware', node: 'pic' });
  assert.equal(b.isError, false, b.content[0].text);
  const { elfFromText } = await import('../core/c-debug.js');
  assert.deepEqual(elfFromText(await P.readFile('pc', debugElfPath('pic'))), ELF);
  assert.equal((await call('set_process_properties', { project: 'pc', simulation: { breakpoints: [{ file: 'pic/main.c', line: 13 }] } })).isError, false);
  const r = await call('simulate', { project: 'pc', time_ns: 1e6, debug: ['out', 'continue'] });
  assert.equal(r.isError, false, r.content[0].text);
  const said = r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, ''));
  assert.deepEqual(said, ['bump (pic/main.c:13) ← main (pic/main.c:21).', 'main (pic/main.c:22).', 'bump (pic/main.c:13) ← main (pic/main.c:21).']);
  assert.deepEqual(r.structuredContent.warnings, []);
  const sigs = readVcd(fs.readFileSync(path.join(P.projectDir('pc'), r.structuredContent.vcd), 'utf8')).signals;
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.vars.')), ['pc.pic.vars.count8', 'pc.pic.vars.total', 'pc.pic.vars.flag', 'pc.pic.vars.count16']);
});

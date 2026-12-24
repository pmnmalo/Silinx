// Test helper (not a test file): the PIC16 C compiler's tests (#10325, test/pic24-pic16-cc-*.test.js). A program is compiled and
// run on the emulator until it says it is done; the same program by avr-gcc on avr8js, for the values C gives (int is 16
// bits on both; avr-gcc is given plain char unsigned and a signed sum that wraps, as the PIC16's compiler has them).

import { compile } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { Pic16Node, device } from '../packages/silinx-pic24/src/pic16/index.js';

export const CYCLE = 1e6;   // (ps, at 4 MHz)

/** A program's errors, 'line: text' (another file's than main.c with its name). */
export const said = (list) => list.map((e) => `${e.file && e.file !== 'main.c' ? `${e.file}:` : ''}${e.line ?? '-'}: ${e.text}`);
export const errorsOf = (source, o = {}) => said(compile({ files: typeof source === 'string' ? { 'main.c': source } : source, ...o }).errors);

/** Compiled with no error and no warning, or a throw that says them; quiet: its warnings are not looked at (a random program, one
 *  that is odd on purpose). */
export function built(source, { quiet = false, ...o } = {}) {
  const r = compile({ files: typeof source === 'string' ? { 'main.c': source } : source, ...o });
  if (!r.ok || (r.warnings.length && !quiet)) throw new Error(`not compiled clean:\n${said([...r.errors, ...r.warnings]).join('\n')}`);
  return r;
}
const word = (r) => (r.config === 0x3fff ? 0x3f71 : r.config);   // (its watchdog off, where the program sets nothing)

/** The program run on the emulator, the memory full of a pattern first (a power-on's is unknown), until its variable
 *  `done` is 1 or for `cycles`: { node, get(name) (a variable's value), log }. */
export function ran(source, { cycles = 2e6, chip = 'PIC16F877A', ...o } = {}) {
  const r = built(source, { chip, ...o }), node = nodeOf(r, chip), { cpu } = node.mcu;
  const get = (name) => { const v = r.variables[name]; let x = 0; for (let i = v.size - 1; i >= 0; i--) x = x * 256 + cpu.mem[v.addr + i]; return x; };
  if (r.variables.done) cpu.mem[r.variables.done.addr] = 0xff;   // (not the pattern's 1)
  while (cpu.cycles < cycles && !(r.variables.done && get('done') === 1)) cpu.step();
  if (r.variables.done && get('done') !== 1) throw new Error(`not done after ${cycles} cycles`);
  return { r, node, get, cycles: cpu.cycles, log: node.messages().map((m) => `${m.kind}: ${m.text}`) };
}
export function nodeOf(r, chip = 'PIC16F877A') {
  const dev = device[chip], program = Uint16Array.from({ length: dev.flashWords }, () => device.ERASED);
  for (const { addr, word: w } of r.code) program[addr] = w;
  const node = new Pic16Node({ device: dev, program, config: word(r), config2: r.config2 ?? undefined, fosc: 4e6 });
  for (let a = 0; a < 0x200; a++) if (dev.map[a] === a && !dev.sfrs.includes(a)) node.mcu.cpu.mem[a] = 0xa5 ^ a & 0xff;
  return node;
}

/** The values of its variables r1, r2…, in their order, after main's body. */
export function values(body, before = '', o = {}) {
  const names = [...new Set([...body.matchAll(/\br\d+\b/g)].map((m) => m[0]))];
  const src = `${before}\n${names.map((n) => `unsigned int ${n};`).join(' ')} unsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}\n`;
  const { get, log } = ran(src, o);
  if (log.length) throw new Error(`the emulator says: ${log.join('; ')}`);
  return names.sort((a, b) => a.slice(1) - b.slice(1)).map((n) => get(n));
}

// ---- avr-gcc: the values of a program's `out` variables
const RESULTS = 0x600;
let gcc = null;
/** avr-gcc, where it is kept on this computer or can be downloaded (server/avr-gcc.js). */
async function avrGcc() {
  const { serverAvrGcc } = await import('../server/avr-gcc.js');
  return (gcc ??= await serverAvrGcc());
}
/** The variables' values (named g0, g1…: 16 bits each) after main1() of the program, run by avr8js. */
export async function avrValues(source, names) {
  const { CPU, avrInstruction } = await import('avr8js');
  const { readIntelHex } = await import('../core/avr-firmware.js');
  const tool = await avrGcc();
  const { linkSteps, archivesOf } = await import('../packages/silinx-avr-gcc/src/index.js');
  const board = 'arduino-uno';
  // (its results copied to a fixed place, then a mark that says it is done)
  const text = `${source}\nint main(void) {\n  main1();\n${names.map((n, i) => `  *(volatile unsigned int *)(${RESULTS + 2 * i}) = (unsigned int)${n};`).join('\n')}\n  *(volatile unsigned char *)${RESULTS - 1} = 0x5a;\n  for (;;);\n}\n`;
  const c = await tool.compile('main.c', 'main.c.o', { 'main.c': new TextEncoder().encode(text) }, { board, extra: ['-funsigned-char', '-fwrapv', '-w'] });
  if (!c.ok) throw new Error(c.log);
  let { work } = c;
  for (const step of linkSteps(['main.c.o'], archivesOf(board), { board })) {
    const r = await tool.run(step.tool, step.args, work);
    if (r.code !== 0) throw new Error(r.log);
    work = r.work;
  }
  const { bytes, error } = readIntelHex(new TextDecoder().decode(work['sketch.hex'] ?? Object.entries(work).find(([n]) => n.endsWith('.hex'))[1]));
  if (error) throw new Error(error);
  const program = new Uint16Array(bytes.buffer, 0, 0x4000);
  const cpu = new CPU(program);
  for (let i = 0; i < 4e6 && cpu.data[RESULTS - 1] !== 0x5a; i++) avrInstruction(cpu);
  if (cpu.data[RESULTS - 1] !== 0x5a) throw new Error('avr-gcc\'s program did not end');
  return names.map((_, i) => cpu.data[RESULTS + 2 * i] | (cpu.data[RESULTS + 1 + 2 * i] << 8));
}

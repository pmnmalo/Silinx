// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of an Arduino's sketch (#6592, #6541's phase 3b: "does this piece do what I think?"): a function of a
// file of the sketch (its top-level definitions of scalar parameters and result: core/try-c.js cFunctions) called with its
// arguments by a caller generated in place of the sketch's setup() and loop() (harnessText; core/try-c-build.js builds
// it, theirs renamed, not run), after the core's init(). The program runs on the emulated ATmega328P (avr8js, as
// core/try-routine.js's routines) to the function's entry, then to its return (its return address, from its stack): its
// result (avr-gcc's registers: r24, r25:r24, r25..r22), the global variables it changed (by their names, the ELF's
// symbols), the board's pins it changed, its cycles from its entry to its return. The code editor's Try it
// (web/js/try-routine-ui.js) and the MCP's try_routine say the same lines. Isomorphic module, no DOM.
import { inoFunctions } from '../packages/silinx-avr-gcc/src/sketch.js';
import { mcuBoard } from './system-doc.js';

// the most cycles the program runs, to the function's entry and then to its return
const TRY_C_CYCLES = 5e6;

// the scalar types a function's parameters and result may have: their bytes, whether signed, a float
const TYPES = {
  char: [1, true], 'signed char': [1, true], 'unsigned char': [1, false], int8_t: [1, true], uint8_t: [1, false], bool: [1, false], boolean: [1, false], byte: [1, false],
  int: [2, true], 'signed int': [2, true], 'unsigned int': [2, false], unsigned: [2, false], short: [2, true], 'unsigned short': [2, false], int16_t: [2, true], uint16_t: [2, false], word: [2, false],
  long: [4, true], 'long int': [4, true], 'unsigned long': [4, false], int32_t: [4, true], uint32_t: [4, false], float: [4, true, true], double: [4, true, true], void: [0, false],
};
const typeOf = t => { const k = String(t).replace(/\bconst\b|\bvolatile\b|\bstatic\b|\binline\b/g, '').replace(/\s+/g, ' ').trim(); return TYPES[k] ? k : null; };

/** The functions Try it offers in the C or C++ file `text` (its name `file`): [{ name, ret, params: [{ type, name }],
 *  line, proto }], those whose parameters and result are scalars (setup and loop left out). */
export function cFunctions(text, file = '') {
  return inoFunctions(String(text)).defs.flatMap(d => {
    const m = /^(.*?)\b([A-Za-z_]\w*)\s*\((.*)\)\s*(const)?;$/.exec(d.proto);
    if (!m || ['setup', 'loop', 'main'].includes(m[2])) return [];
    const ret = typeOf(m[1].replace(/\bstatic\b/g, ''));
    const raw = m[3].trim() === '' || m[3].trim() === 'void' ? [] : m[3].split(',').map(p => p.trim());
    const params = raw.map(p => { const x = /^(.*?)([A-Za-z_]\w*)$/.exec(p); return x && typeOf(x[1]) && typeOf(x[1]) !== 'void' ? { type: typeOf(x[1]), name: x[2] } : null; });
    if (!ret || params.some(p => !p)) return [];
    return [{ name: m[2], ret, params, line: d.line, proto: d.proto.replace(/^static\s+/, ''), c: /\.c$/i.test(file) }];
  });
}

/** The arguments as typed ('3, 200, -1, 0x10, 2.5'): [numbers] or { error }. */
export function parseArguments(text) {
  const parts = String(text ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const v = /^-?0x[0-9a-f]+$/i.test(p) ? (p[0] === '-' ? -parseInt(p.slice(1), 16) : parseInt(p, 16)) : /^(true|false)$/i.test(p) ? Number(/true/i.test(p)) : Number(p);
    if (!Number.isFinite(v)) return { error: `${p}: an argument is a number (3, -1, 0x10, 2.5, true)` };
    out.push(v);
  }
  return { args: out };
}

// the caller of the function `f` (cFunctions') with the arguments `args`, in place of the sketch's setup() and loop()
function harnessText(f, args) {
  const lit = (p, v) => (TYPES[p.type][2] ? `(${p.type})(${v})` : `(${p.type})(${Math.trunc(v)}L)`);
  const call = `${f.name}(${f.params.map((p, i) => lit(p, args[i])).join(', ')})`;
  return ['// Silinx\'s Try it (#6592): the function called after the core\'s init(), the sketch\'s setup() and loop() not run',
    '#include <Arduino.h>', `${f.c ? 'extern "C" ' : ''}${f.proto}`,
    `extern "C" void setup(void) { ${f.ret === 'void' ? `${call};` : `volatile ${f.ret} __silinx_r = ${call}; (void) __silinx_r;`} }`,
    'extern "C" void loop(void) {}', ''].join('\n');
}

// an ELF's symbols: [{ name, value, size, type (STT_FUNC 2, STT_OBJECT 1) }]
function elfSymbols(elf) {
  const b = elf instanceof Uint8Array ? elf : new Uint8Array(elf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const shoff = dv.getUint32(32, true), shsize = dv.getUint16(46, true), shnum = dv.getUint16(48, true);
  const sec = i => ({ type: dv.getUint32(shoff + i * shsize + 4, true), offset: dv.getUint32(shoff + i * shsize + 16, true), size: dv.getUint32(shoff + i * shsize + 20, true), link: dv.getUint32(shoff + i * shsize + 24, true) });
  const out = [];
  for (let i = 0; i < shnum; i++) {
    const s = sec(i);
    if (s.type !== 2) continue;   // (SHT_SYMTAB)
    const str = sec(s.link);
    for (let o = s.offset; o + 16 <= s.offset + s.size; o += 16) {
      let n = str.offset + dv.getUint32(o, true), name = '';
      while (b[n]) name += String.fromCharCode(b[n++]);
      out.push({ name, value: dv.getUint32(o + 4, true), size: dv.getUint32(o + 8, true), type: b[o + 12] & 15 });
    }
  }
  return out;
}

// the function's symbol: its C name, or its C++ one (mangled: _Z<length><name>…)
const fnSymbol = (syms, name) => syms.find(s => s.type === 2 && (s.name === name || s.name.startsWith(`_Z${name.length}${name}`)));

// a result's value from its registers' bytes (little-endian), as its type says
function resultOf(type, bytes) {
  const [n, signed, float] = TYPES[type];
  if (!n) return null;
  // (r22..r25 a long's or a float's, r24 and r25 a shorter one's)
  const at = n === 4 ? bytes : bytes.slice(2), u = at.slice(0, n).reduce((a, x, i) => a + x * 2 ** (8 * i), 0);
  if (float) return new DataView(Uint8Array.from(bytes).buffer).getFloat32(0, true);
  return signed && u >= 2 ** (8 * n - 1) ? u - 2 ** (8 * n) : u;
}

/**
 * The function `fn` of the file `file` (its text `files[file]`; `files` the sketch's, name → text; `main` its main .ino)
 * of an Arduino board `board` called with `args`; `build(o)` builds its program (core/try-c-build.js buildTryProgram,
 * where the toolchain is). { name, returned, cycles, result, globals: [{ name, before, after }], pins, lines } or
 * { error }.
 */
export async function tryCFunction({ build, board, files, main = null, file, fn, args = [], maxCycles = TRY_C_CYCLES }) {
  const b = mcuBoard(board);
  if (!b || !b.firmwares?.includes('elf')) return { error: `a C function is tried on an Arduino's sketch (not ${board})` };
  const f = cFunctions(files[file] ?? '', file).find(x => x.name === fn);
  if (!f) return { error: `no function '${fn}' of scalar parameters in ${file} (its functions: ${cFunctions(files[file] ?? '', file).map(x => x.name).join(', ') || 'none'})` };
  if (args.length !== f.params.length) return { error: `${fn} takes ${f.params.length} argument(s) (${f.params.map(p => `${p.type} ${p.name}`).join(', ') || 'none'}), not ${args.length}` };
  const r = await build({ files, main, board, harness: harnessText(f, args) });
  if (!r.ok) return { error: `its program does not build: ${r.log.trim().split('\n').filter(l => /error/.test(l)).slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  const syms = elfSymbols(r.elf), sym = fnSymbol(syms, fn);
  if (!sym) return { error: `${fn}: not in its program (inlined or left out by the linker)` };
  const run = await callIn(r.elf, b, sym.value >> 1, syms.filter(s => s.type === 1 && s.value >= 0x800100 && s.size > 0 && s.size <= 4 && !s.name.startsWith('__')), maxCycles);
  if (run.error) return run;
  const { r: regs, ...out } = run, result = run.returned ? resultOf(f.ret, regs) : null;
  return { name: fn, ...out, result, lines: cLines(f, args, run, result) };
}

// the program `elf` run on the board's AVR to the function's entry (word address `entry`), then to its return
async function callIn(elf, b, entry, globals, maxCycles) {
  const { AvrNode, loadAvr8js } = await import('./system-sim-avr.js');
  const lib = await loadAvr8js();
  const node = new AvrNode({ board: b.id, firmware: { name: 'try.elf', data: elf } });
  if (node.finished) return { error: node.log[0]?.text ?? 'its program cannot be run' };
  const cpu = node.cpu, d = cpu.data;
  const step = () => { lib.avrInstruction(cpu); cpu.tick(); };
  for (const c0 = cpu.cycles; cpu.pc !== entry; step()) if (cpu.cycles - c0 > maxCycles) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  const sp = cpu.dataView.getUint16(0x5d, true), ret = (d[sp + 1] << 8) | d[sp + 2];
  const level = p => { try { return node.value(p); } catch { return undefined; } };
  const pins0 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  const val = g => { let x = 0; for (let k = g.size - 1; k >= 0; k--) x = x * 256 + d[g.value - 0x800000 + k]; return x; };
  const g0 = globals.map(val);
  const c0 = cpu.cycles;
  while (cpu.pc !== ret && cpu.cycles - c0 < maxCycles) step();
  const pins1 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  return {
    returned: cpu.pc === ret, cycles: cpu.cycles - c0, r: [22, 23, 24, 25].map(i => d[i]),
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(x => x.before !== x.after),
    pins: Object.keys(pins0).filter(p => pins0[p] !== undefined && pins0[p] !== pins1[p]).map(p => ({ pin: p, before: pins0[p], after: pins1[p] })),
  };
}

// a call as the console says it
function cLines(f, args, run, result) {
  const lv = v => (v == null ? 'z' : String(v));
  const call = `${f.name}(${args.join(', ')})`;
  return [
    run.returned ? `${call} returned${f.ret === 'void' ? '' : ` ${result}`} after ${run.cycles} cycle(s).` : `${call} did not return within ${run.cycles} cycles: stopped.`,
    `Globals changed: ${run.globals.map(g => `${g.name} ${g.before} → ${g.after}`).join(', ') || 'none'}.`,
    `Pins changed: ${run.pins.map(p => `${p.pin} ${lv(p.before)} → ${lv(p.after)}`).join(', ') || 'none'}.`,
  ];
}

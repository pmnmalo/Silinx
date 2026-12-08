// XC16 as the oracle of silinx-pic24's own PIC24 assembler (#5936) and of its PIC24FJ1024GB610 symbol file (#5937), as ISE
// is the open FPGA toolchain's: the same sources assembled and linked by XC16 (xc16-as, xc16-ld, xc16-bin2hex) in its image
// (silinx/xc16:2.10, #5482) or a local XC16 (test/compilers-lib.mjs, SILINX_TEST_COMPILERS), and XC16's own
// p24FJ1024GB610.inc and .gld read where it is. Nothing of XC16 is committed: its outputs and Microchip's files are read at
// run time, in a scratch folder, and only compared.
//   - xc16Oracle: the sources built by XC16, its .inc and .gld copied out; their texts
//   - wordDifferences: XC16's .hex against Silinx's assembler's build, word for word (the configuration words too), each
//     difference by its address, both words and the source's line
//   - parseInc / parseGld / symbolDifferences: Silinx's names (gb610-names.js, the assembler's own) against XC16's
import fs from 'node:fs/promises';
import path from 'node:path';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';
import { evaluate } from '../packages/silinx-pic24/src/asm-expr.js';
import { CONFIG_WORDS, ERASED, FLASH_END } from '../packages/silinx-pic24/src/device.js';
import { REGISTERS, BITS, VECTORS, FIELD_NAMES, CONFIG_SETTINGS, LINK } from '../packages/silinx-pic24/src/gb610-names.js';
import { SYMBOLS } from '../packages/silinx-pic24/src/asm.js';

/** The device as XC16 names it, and its support files (under XC16's install folder). */
export const DEVICE = { processor: '24FJ1024GB610', inc: 'support/PIC24F/inc/p24FJ1024GB610.inc', gld: 'support/PIC24F/gld/p24FJ1024GB610.gld' };

/**
 * The shell script that builds every src/<name>.s with XC16 in its build folder, each on its own (one failing leaves the
 * others built): xc16-as to out/<name>.o, xc16-ld to out/<name>.elf with the device's linker script, xc16-bin2hex to
 * out/<name>.hex (every section: the configuration words too); each tool's output in out/<name>.as.txt, .ld.txt,
 * .hex.txt. XC16's .inc and .gld copied to out/. The link has no data initialisation template (--no-data-init): Silinx's
 * assembler takes no .data (initialised data needs XC16's startup code, which a program with its own __reset does not
 * link). `bin`: XC16's bin folder when known (a local XC16), else found as xc16Script finds it in the image.
 */
export function oracleScript(bin = null) {
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  return ['#!/bin/bash', '# Silinx: XC16 as the oracle of the PIC24 assembler and its symbol file (#5936, #5937)',
    ...(bin ? [`XC16_BIN=${q(bin)}`] : []),
    'if [ -z "$XC16_BIN" ]; then',
    '  as=$(command -v xc16-as || ls -d /opt/microchip/xc16/*/bin/xc16-as 2>/dev/null | sort -V | tail -n 1)',
    '  [ -n "$as" ] || { echo "ERROR: no xc16-as in this image" >&2; exit 127; }',
    '  XC16_BIN=$(dirname "$as")',
    'fi',
    'XC16_ROOT=$(dirname "$XC16_BIN")',
    `INC="$XC16_ROOT/${DEVICE.inc}"; GLD="$XC16_ROOT/${DEVICE.gld}"`,
    'mkdir -p out',
    'cp "$INC" "$GLD" out/ || exit $?',
    'for s in src/*.s; do',
    '  n=$(basename "$s" .s)',
    `  "$XC16_BIN/xc16-as" -omf=elf --processor=${DEVICE.processor} -I"$(dirname "$INC")" -o "out/$n.o" "$s" > "out/$n.as.txt" 2>&1 || continue`,
    `  "$XC16_BIN/xc16-ld" -omf=elf --processor=${DEVICE.processor} --no-data-init -L"$XC16_ROOT/lib" -L"$XC16_ROOT/lib/PIC24F" -o "out/$n.elf" "out/$n.o" -T "$GLD" -Map "out/$n.map" > "out/$n.ld.txt" 2>&1 || continue`,
    '  "$XC16_BIN/xc16-bin2hex" "out/$n.elf" -a -omf=elf > "out/$n.hex.txt" 2>&1',
    'done', ''].join('\n');
}

const read = (f) => fs.readFile(f, 'utf8').catch(() => null);

/**
 * The sources ({ name: text }, each built as src/<name>.s) built by XC16 (`tool`: detectXc16's; `cfg` the config its ssh
 * mode reads) in the scratch folder `root`: { code (the script's exit code), log (its output), inc, gld (XC16's texts),
 * built: { name: { hex (or null), as, ld, bin2hex (each tool's output) } } }.
 */
export async function xc16Oracle(tool, cfg, root, sources) {
  const { runCommand } = await import('../server/jobs.js');
  const { runInLocalImage, runInImage } = await import('../server/image-remote.js');
  await fs.rm(root, { recursive: true, force: true });
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.mkdir(path.join(root, 'out'), { recursive: true });
  for (const [name, text] of Object.entries(sources)) await fs.writeFile(path.join(root, 'src', `${name}.s`), text);
  await fs.writeFile(path.join(root, 'build.sh'), oracleScript(tool.via === 'local' ? tool.bin : null));
  const log = [];
  const quiet = { cancelled: false, procs: new Set(), log: (l) => log.push(String(l)) };
  const code = tool.via === 'local' ? await runCommand(quiet, 'bash', ['build.sh'], { cwd: root, echo: false })
    : tool.via === 'docker' ? await runInLocalImage(quiet, { root, image: tool.image, docker: tool.docker }, null)
      : await runInImage(quiet, cfg, { remote: 'silinx-test.pic24-oracle', root, image: tool.image, who: 'the oracle', tool: 'XC16' }, null, (l) => log.push(l));
  const out = (f) => read(path.join(root, 'out', f));
  const built = {};
  for (const name of Object.keys(sources)) built[name] = { hex: await out(`${name}.hex`), as: await out(`${name}.as.txt`), ld: await out(`${name}.ld.txt`), bin2hex: await out(`${name}.hex.txt`) };
  return { code, log: log.join('\n'), inc: await out(path.basename(DEVICE.inc)), gld: await out(path.basename(DEVICE.gld)), built };
}

const hex6 = (v) => `0x${(v >>> 0).toString(16).padStart(6, '0')}`;
const CONFIG_AT = Object.fromEntries(Object.entries(CONFIG_WORDS).map(([k, v]) => [v, k]));

/** Where a program address is in the source Silinx's assembler built (`r`: assembleProgram's): its line, or the part of
 *  the image the linker makes (the reset vector, the vector table, a configuration word). */
export function placeOf(addr, r) {
  if (addr in CONFIG_AT) return `config __${CONFIG_AT[addr]}`;
  if (r.linked && addr < 0x004) return 'the reset vector (GOTO __reset)';
  if (r.linked && addr < LINK.CODE_BASE) return 'the interrupt vector table';
  let best = null;
  for (const [line, at] of Object.entries(r.code)) if (at <= addr && (!best || at > best[1])) best = [+line, at];
  if (!best) return r.linked ? 'the linker\'s __DefaultInterrupt' : 'before the first instruction';
  // (an instruction's own word: its line; a two-word instruction's second too; else the words after it, a directive's)
  return addr - best[1] <= 2 ? `line ${best[0]}` : `after line ${best[0]} (a directive's word, or the linker's)`;
}

/**
 * XC16's .hex (`xc16Hex`) against Silinx's assembler's build of the same source (`text`, its file `file`): every program
 * word (the flash from 0 to its end, erased where neither has one) and every configuration word above it, the same. The
 * differences: [{ addr, xc16, silinx, where }], by address; Silinx's own errors, if it did not build ({ errors }).
 */
export function wordDifferences(xc16Hex, text, file = '') {
  const r = assembleProgram(text, { file });
  if (r.errors.length) return { errors: r.errors, warnings: r.warnings, differences: [] };
  const [x, s] = [parseHex(xc16Hex), parseHex(r.hex)];
  const differences = [];
  const add = (addr, a, b) => { if (a !== b) differences.push({ addr, xc16: a, silinx: b, where: placeOf(addr, r) }); };
  for (let i = 0; i <= FLASH_END >> 1; i++) add(i * 2, x.program[i] ?? ERASED, s.program[i] ?? ERASED);
  for (const addr of [...new Set([...x.config.keys(), ...s.config.keys()])].sort((a, b) => a - b)) add(addr, x.config.get(addr) ?? ERASED, s.config.get(addr) ?? ERASED);
  return { errors: [], warnings: r.warnings, differences, words: x.words };
}

/** A difference as a line: `0x000204: XC16 0x2000f0, Silinx 0x2000e0 (line 12: mov #15, w0)`. */
export function differenceLine(d, lines = []) {
  const m = /^line (\d+)$/.exec(d.where);
  return `${hex6(d.addr)}: XC16 ${hex6(d.xc16)}, Silinx ${hex6(d.silinx)} (${d.where}${m && lines[m[1] - 1] != null ? `: ${lines[m[1] - 1].trim()}` : ''})`;
}

// a number or an expression of the names read so far (an .inc's value), else null
function valueOf(expr, names) {
  try { return evaluate(expr, { pc: 0, lookup: (t) => (t in names ? names[t] : (() => { throw new Error(t); })()) }); } catch { return null; }
}

/**
 * An assembler include's constants (XC16's p24FJ1024GB610.inc: its bit fields' positions, its configuration settings),
 * `.equ` / `.equiv` / `.set NAME, value`: { names (each name's value as xc16-as reads it: its last), all (each name's
 * values, in order, when it has more than one) }. Comments (';'), conditionals and other lines are passed over.
 */
export function parseInc(text) {
  const names = {}, all = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const m = /^\s*\.(?:equ|equiv|set)\s+([A-Za-z_.$][\w.$]*)\s*,\s*([^;]+?)\s*(?:;.*)?$/.exec(raw);
    if (!m) continue;
    const v = valueOf(m[2], names);
    if (v == null) continue;
    if (m[1] in names && names[m[1]] !== v) (all[m[1]] ??= [names[m[1]]]).push(v);
    names[m[1]] = v;
  }
  return { names, all };
}

/** What XC16 2.10's preprocessor defines for its linker scripts that they test: its version. */
export const XC16_DEFINES = { __XC16_VERSION__: 2100 };

/**
 * A linker script's text as xc16-ld reads it (#7895): its C preprocessor's conditionals (#if, #ifdef, #ifndef, #elif,
 * #else, #endif) kept to the branches `defines` (name -> value; #define's added) takes, a name not defined 0 as cpp's
 * (__DUAL_PARTITION: none, a single partition's memory map), their lines and the other directives' left out.
 */
export function preprocess(text, defines = {}) {
  const defs = { ...defines }, out = [], stack = [];   // (each open #if: { on (its branch taken), done (one was), outer (its parent's on) })
  const on = () => stack.every((f) => f.on);
  const test = (expr) => {
    const e = expr.replace(/\bdefined\s*\(\s*(\w+)\s*\)|\bdefined\s+(\w+)/g, (m, a, b) => ((a || b) in defs ? '1' : '0'))
      .replace(/\b[A-Za-z_]\w*\b/g, (n) => String(Number(defs[n]) || 0));
    try { return !!evaluate(e, { pc: 0, lookup: () => 0 }); } catch { return false; }
  };
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*#\s*(\w+)\s*(.*?)\s*$/.exec(line);
    if (!m) { if (on()) out.push(line); continue; }
    const [, d, rest] = m;
    if (d === 'if' || d === 'ifdef' || d === 'ifndef') {
      const t = d === 'if' ? test(rest) : (rest in defs) === (d === 'ifdef');
      stack.push({ on: t, done: t });
    } else if (d === 'elif' && stack.length) {
      const f = stack.at(-1); f.on = !f.done && test(rest); f.done ||= f.on;
    } else if (d === 'else' && stack.length) {
      const f = stack.at(-1); f.on = !f.done; f.done = true;
    } else if (d === 'endif') stack.pop();
    else if (d === 'define' && on()) { const [n, ...v] = rest.split(/\s+/); defs[n] = v.join(' ') || 1; }
  }
  return out.join('\n');
}

/**
 * A linker script's symbols and places (XC16's p24FJ1024GB610.gld, preprocessed: its single partition's, #7895): { symbols (NAME = value;: the SFRs, _NAME and NAME,
 * the configuration words' __NAME), regions (its MEMORY's NAME : ORIGIN = value), vectors (each handler's name its
 * vector's program address: the .ivt section's entries in order from its origin, LONG(DEFINED(__T1Interrupt) ? …) each
 * one, a reserved one too) }.
 */
export function parseGld(text, defines = XC16_DEFINES) {
  const src = preprocess(String(text).replace(/\/\*[\s\S]*?\*\//g, ''), defines);
  const symbols = {}, regions = {}, vectors = {};
  for (const m of src.matchAll(/^\s*([A-Za-z_.$][\w.$]*)\s*=\s*(0x[0-9a-f]+|\d+)\s*;/gim)) symbols[m[1]] = Number(m[2]);
  for (const m of src.matchAll(/^\s*([A-Za-z_.$][\w.$]*)\s*(?:\([^)]*\))?\s*:\s*ORIGIN\s*=\s*(0x[0-9a-f]+|\d+)/gim)) regions[m[1]] = Number(m[2]);
  const ivt = /\.ivt\b[^{]*\{([\s\S]*?)\}/.exec(src);
  if (ivt) {
    let at = symbols.__IVT_BASE ?? regions.ivt ?? 0x4;
    for (const m of ivt[1].matchAll(/LONG\s*\(([^;]*)\)\s*;?/g)) {
      const name = /DEFINED\s*\(\s*([\w.$]+)\s*\)/.exec(m[1])?.[1];
      if (name) vectors[name] = at;
      at += 2;
    }
  }
  return { symbols, regions, vectors };
}

const fmt = (v) => (v == null ? 'none' : `0x${v.toString(16)}`);

/**
 * Silinx's names (gb610-names.js and the assembler's own SYMBOLS) against XC16's (`inc`: parseInc's, `gld`: parseGld's):
 * { differences: [lines] (a name at another address or bit position, or one XC16 has not: a program that uses it builds
 * in Silinx and not with XC16), coverage: { registers, bits, vectors } (XC16's names Silinx lacks, sorted), checked (how
 * many names) }. A register: the .gld's NAME or _NAME; a bit, a configuration setting: the .inc's value (its last, as
 * xc16-as reads it; its others said); a vector: its .ivt entry; a configuration word: the .gld's __NAME or its region.
 */
export function symbolDifferences(inc, gld) {
  const differences = [];
  let checked = 0;
  const check = (kind, name, want, got, more = '') => { checked++; if (want !== got) differences.push(`${kind} ${name}: Silinx ${fmt(want)}, XC16 ${fmt(got)}${more}`); };
  const sfr = (n) => gld.symbols[n] ?? gld.symbols[`_${n}`];
  const regs = { ...REGISTERS, ...SYMBOLS };
  for (const [n, v] of Object.entries(regs)) if (!(n in FIELD_NAMES)) check('register', n, v, sfr(n));
  const others = (n) => (inc.all[n] ? ` (XC16's .inc gives it ${inc.all[n].map(fmt).join(', ')}: xc16-as reads its last)` : '');
  for (const [n, v] of Object.entries(BITS)) check('bit', n, v, inc.names[n], others(n));
  for (const [n, [field, at]] of Object.entries(FIELD_NAMES)) { check('field', n, field, inc.names[n], others(n)); check('register', `_${n}`, at, gld.symbols[`_${n}`]); }
  for (const [n, v] of Object.entries(VECTORS)) check('vector', n, v, gld.vectors[n]);
  for (const [n, v] of Object.entries(CONFIG_WORDS)) check('configuration word', `__${n}`, v, gld.symbols[`__${n}`] ?? gld.regions[n]);
  for (const [w, settings] of Object.entries(CONFIG_SETTINGS)) for (const [n, v] of Object.entries(settings)) check(`configuration setting (${w})`, n, v, inc.names[n] == null ? null : inc.names[n] & 0xffff, others(n));
  // (XC16's names Silinx's file lacks: its coverage, not a failure)
  const known = new Set([...Object.keys(regs), ...Object.keys(FIELD_NAMES)]);
  const registers = Object.keys(gld.symbols).filter((n) => /^_?[A-Z][A-Z0-9]*$/.test(n) && !n.startsWith('__')).map((n) => n.replace(/^_/, ''))
    .filter((n, i, a) => a.indexOf(n) === i && !known.has(n) && gld.symbols[n] != null && gld.symbols[n] < 0x8000).sort();
  const settingNames = new Set(Object.values(CONFIG_SETTINGS).flatMap(Object.keys));
  const bits = Object.keys(inc.names).filter((n) => /^[A-Z][A-Z0-9_]*$/.test(n) && !(n in BITS) && !(n in FIELD_NAMES) && !settingNames.has(n) && !(n in regs)).sort();
  const vectors = Object.keys(gld.vectors).filter((n) => !(n in VECTORS)).sort();
  return { differences, coverage: { registers, bits, vectors }, checked };
}

/** XC16's messages of one source's build (`b`: xc16Oracle's built[name]), by the source's file `file`: xc16Messages'. */
export async function xc16SourceMessages(b, file) {
  const { xc16Messages } = await import('../core/xc16-compile.js');
  return xc16Messages([b.as, b.ld, b.bin2hex].filter(Boolean).join('\n'), (p) => (/(^|\/)src\/[^/]+\.s$/.test(p) ? file : null));
}

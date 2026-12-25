// XC16 as the oracle of silinx-pic24's own PIC24 assembler and of its PIC24FJ1024GB610 symbol file, as ISE is the open
// FPGA toolchain's (test/pic24-oracle-lib.mjs):
//   - #5936: every Explorer 16/32 example's program in assembly (test/fixtures/pic24-asm/, in xc16-as's syntax, #7898) and a source of every
//     instruction form and directive (test/fixtures/pic24-oracle/every-form.s) assembled and linked by XC16 (xc16-as,
//     xc16-ld, xc16-bin2hex) and by Silinx's assembler: the same program words, word for word, the configuration words
//     too; each difference by its address, both words and the source's line; XC16's warnings the config directive's only;
//   - #5937: Silinx's symbol file (gb610-names.js: the SFRs, their bits, the vectors, the configuration words and their
//     settings) at XC16's addresses and bit positions (its p24FJ1024GB610.inc and .gld); XC16's names Silinx lacks listed,
//     its coverage, not a failure (a program that uses one fails Silinx's build, which #5936's test sees for the examples).
// XC16: this computer's, or its image (SILINX_TEST_COMPILERS, test/compilers-lib.mjs: the ISE runner's nightly runs it on
// its own Docker); skipped, said why, without it, failed when asked for. Nothing of XC16 is committed: its outputs and
// Microchip's files are read in a scratch folder at run time. The comparisons themselves are tested here without XC16.
// The IDE's test (it finds XC16 through the IDE's server/xc16-compile.js), so named out of silinx-pic24's own set,
// test/pic24-*.test.js, which its release workflow runs with the package alone (#7827).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { assertThere, compilersConfig, microchipOnly, skipWithout } from './compilers-lib.mjs';
import { DEVICE, oracleScript, wordDifferences, differenceLine, placeOf, parseInc, parseGld, symbolDifferences, xc16Oracle, xc16SourceMessages } from './pic24-oracle-lib.mjs';
import { assembleProgram, MNEMONICS, SYMBOLS } from '../packages/silinx-pic24/src/asm.js';
import { sourceText } from '../core/new-source-text.js';
import { writeHex } from '../packages/silinx-pic24/src/hex.js';
import { REGISTERS, BITS, VECTORS, FIELD_NAMES, CONFIG_SETTINGS } from '../packages/silinx-pic24/src/gb610-names.js';
import { CONFIG_WORDS } from '../packages/silinx-pic24/src/device.js';

const tmp = await scratchEnv('silinx-pic24-oracle-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// (the config of the compilers asked for only: never the user's own, whose ISE machine a test must not reach unasked)
const cfg = { mode: 'silinx', ...compilersConfig() };
const { detectXc16 } = await import('../server/xc16-compile.js');
const xc16 = await detectXc16(cfg);

// the sources: every PIC24 example's assembly program (as they were until #7898 made them C: test/fixtures/pic24-asm/), the
// every-form source
const ASM = path.join(ROOT, 'test', 'fixtures', 'pic24-asm');
const EXAMPLES = fs.readdirSync(ASM).filter((f) => /\.asm$/.test(f)).sort().map((f) => ({ name: f.replace(/\.asm$/, ''), file: `test/fixtures/pic24-asm/${f}`, text: fs.readFileSync(path.join(ASM, f), 'utf8') }));
const EVERY = path.join(ROOT, 'test', 'fixtures', 'pic24-oracle', 'every-form.s');
// (and New Source's assembly, as it writes it: its stack the linker's __SP_init and __SPLIM_init, #10685)
const STARTER = { name: 'starter', file: 'pic/starter.s', text: await sourceText('assembly', { file: 'starter', device: 'pic24' }) };
const SOURCES = [...EXAMPLES, STARTER, { name: 'every-form', file: 'test/fixtures/pic24-oracle/every-form.s', text: fs.readFileSync(EVERY, 'utf8') }];
// XC16's warnings: xc16-as deprecates the config directive, which assembly has no other way to say (#6019's): one a line
const configLines = (text) => text.split('\n').flatMap((l, i) => (/^\s*config\s/i.test(l.replace(/;.*/, '')) ? [i + 1] : []));
const xc16Warnings = (s) => configLines(s.text).map((n) => `WARNING: ${s.file}:${n}: DEPRECATED. Please use #pragma config in a C file`);

test('#5936 the oracle\'s sources: every PIC24 example\'s program, and every instruction form and directive in one source that Silinx builds with no warning', () => {
  assert.deepEqual(EXAMPLES.map((s) => s.name), ['blinky', 'clock', 'lcd_uart', 'lock', 'stopwatch', 'traffic']);
  const lines = SOURCES.at(-1).text.split('\n').map((l) => l.replace(/;.*/, '').trim().replace(/^[\w.$]+:\s*/, '')).filter(Boolean);
  const heads = new Set(lines.map((l) => l.split(/\s+/)[0].toLowerCase().replace(/^(\w+)\..*$/, '$1')));   // (an instruction's suffixes left out)
  assert.deepEqual(MNEMONICS.filter((m) => !heads.has(m.toLowerCase())), [], 'every mnemonic');
  // (every directive but .data, which the assembler refuses: initialised data needs XC16's startup code)
  const DIRECTIVES = ['.include', 'config', '.equ', '.set', '.global', '.globl', '.bss', '.section', '.space', '.skip', '.text', '.word', '.pword', '.align', '.org', '.end'];
  assert.deepEqual(DIRECTIVES.filter((d) => !heads.has(d)), [], 'every directive');
  for (const s of SOURCES) {
    // #7981: a near section's attributes said (xc16-as warns "Implied attributes for section '.nbss' are deprecated" of a
    // .section .nbss or .ndata without near: the ISE runner's run 48241696604), so that XC16's warnings are config's only
    const implied = s.text.split('\n').flatMap((l, i) => (/^\s*\.section\s+\.n(bss|data)\b/.test(l.replace(/;.*/, '')) && !/,\s*near\b/.test(l.replace(/;.*/, '')) ? [`${s.file}:${i + 1}`] : []));
    assert.deepEqual(implied, [], `${s.file}: a near section's attributes said`);
    const r = assembleProgram(s.text, { file: s.file });
    assert.deepEqual([r.errors, r.warnings], [[], []], `${s.file}: no error, no warning`);
    assert.ok(r.linked, `${s.file}: a linked program (its .global __reset)`);
  }
});

test('#5936 the build script: xc16-as, xc16-ld (the device\'s linker script, no data initialisation) and xc16-bin2hex on each source, XC16\'s .inc and .gld copied out', () => {
  const s = oracleScript();
  assert.match(s, /"\$XC16_BIN\/xc16-as" -omf=elf --processor=24FJ1024GB610 -I"\$\(dirname "\$INC"\)" -o "out\/\$n\.o" "\$s"/);
  assert.match(s, /"\$XC16_BIN\/xc16-ld" -omf=elf --processor=24FJ1024GB610 --no-data-init .* -T "\$GLD"/);
  assert.match(s, /"\$XC16_BIN\/xc16-bin2hex" "out\/\$n\.elf" -a -omf=elf/);
  assert.match(s, /cp "\$INC" "\$GLD" out\//);
  assert.ok(s.includes(`INC="$XC16_ROOT/${DEVICE.inc}"; GLD="$XC16_ROOT/${DEVICE.gld}"`));
  // (a local XC16's bin folder said, quoted; the image's found there)
  assert.match(oracleScript("/opt/x c16/bin"), /^XC16_BIN='\/opt\/x c16\/bin'$/m);
  assert.doesNotMatch(s, /^XC16_BIN=/m);
});

test('#5936 the words compared: a .hex the same as Silinx\'s build has no difference; one word changed, the configuration\'s, one more: each by its address, both words and its line', () => {
  const text = ['    .global __reset', '    config __FWDT, FWDTEN_OFF', '    .text', '__reset:', '    mov #0x1234, w0', '    goto __reset', '    .word 0xabcd'].join('\n');
  const r = assembleProgram(text, { file: 'p.s' });
  assert.deepEqual(wordDifferences(r.hex, text, 'p.s').differences, []);
  const words = [...r.words];
  words[0x104 / 2] = 0x212341;   // (mov #0x1234, w1 where Silinx wrote w0: the code from 0x104, after the linker's __DefaultInterrupt)
  words.push(0xfe0000);
  const config = Object.entries(r.config).map(([a, v]) => writeHex([v & ~0x100], Number(a)).replace(/:00000001FF\n$/, '')).join('');
  const hex = writeHex(Uint32Array.from(words)).replace(/:00000001FF\n$/, '') + config + ':00000001FF\n';
  const d = wordDifferences(hex, text, 'p.s').differences;
  const lines = text.split('\n');
  assert.deepEqual(d.map((x) => differenceLine(x, lines)), [
    '0x000104: XC16 0x212341, Silinx 0x212340 (line 5: mov #0x1234, w0)',
    `0x00010c: XC16 0xfe0000, Silinx 0xffffff (after line 6 (a directive's word, or the linker's))`,
    `0x0abf20: XC16 0x${(r.config[CONFIG_WORDS.FWDT] & ~0x100).toString(16).padStart(6, '0')}, Silinx 0x${r.config[CONFIG_WORDS.FWDT].toString(16).padStart(6, '0')} (config __FWDT)`,
  ]);
  // (the places of the linker's image)
  assert.equal(placeOf(0x000002, r), 'the reset vector (GOTO __reset)');
  assert.equal(placeOf(0x000026, r), 'the interrupt vector table');
  assert.equal(placeOf(0x0000fe, r), 'the interrupt vector table');
  assert.equal(placeOf(0x000102, r), 'the linker\'s __DefaultInterrupt');
  assert.equal(placeOf(0x000108, r), 'line 6');   // (GOTO's second word)
  assert.equal(placeOf(0x00010a, r), 'after line 6 (a directive\'s word, or the linker\'s)');   // (the .word's)
  // (Silinx's own errors, not compared)
  assert.deepEqual(wordDifferences(hex, 'foo w0', 'q.s').errors.map((e) => e.line), [1]);
});

// an .inc and a .gld of the oracle's shapes, written here (Microchip's are never committed): Silinx's names, one bit
// at another position, one register at another address, one configuration setting changed, one vector moved; names
// Silinx lacks
function fakeOracle() {
  const regs = { ...REGISTERS };
  const inc = ['; a fake include', '.ifdef __24FJ1024GB610', '.endif',
    ...Object.entries(BITS).map(([n, v]) => `.equ ${n}, ${n === 'TON' ? 14 : v}`),
    ...Object.entries(FIELD_NAMES).map(([n, [v]]) => `.equiv ${n}, ${v}`),
    ...Object.values(CONFIG_SETTINGS).flatMap((s) => Object.entries(s).map(([n, v]) => `.equ ${n}, 0x${(n === 'JTAGEN_OFF' ? v & ~1 : v).toString(16)}  ; a setting`)),
    '.equ NEWBIT, 3', '.equ NOTANUMBER, foo + 1'];
  const gld = ['/* a fake linker script */', 'MEMORY', '{', '  FWDT : ORIGIN = 0xABF20, LENGTH = 0x2', '}',
    ...Object.entries({ ...regs, WREG0: 0 }).map(([n, v]) => `${n} = 0x${(n === 'PR1' ? v + 2 : v).toString(16)};\n_${n} = 0x${(n === 'PR1' ? v + 2 : v).toString(16)};`),
    ...Object.entries(FIELD_NAMES).map(([n, [, at]]) => `_${n} = 0x${at.toString(16)};`),
    ...Object.entries(CONFIG_WORDS).filter(([n]) => n !== 'FWDT').map(([n, v]) => `__${n} = 0x${v.toString(16)};`),
    'NEWREG = 0x7f0;', '_NEWREG = 0x7f0;', '_NEWREGbits = 0x7f0;', '__IVT_BASE = 0x4;',
    'SECTIONS', '{', '  .ivt __IVT_BASE :', '  {'];
  const byAddr = Object.fromEntries(Object.entries(VECTORS).map(([n, a]) => [a, n]));
  for (let a = 0x4; a < 0x200; a += 2) {
    const n = a === VECTORS.__T1Interrupt ? '__T2Interrupt' : a === VECTORS.__T2Interrupt ? '__T1Interrupt' : a === 0x1fe ? '__NewInterrupt' : byAddr[a];
    gld.push(n ? `    LONG(DEFINED(${n}) ? ABSOLUTE(${n}) : ABSOLUTE(__DefaultInterrupt));` : '    LONG(ABSOLUTE(__DefaultInterrupt));');
  }
  gld.push('  } >ivt', '}');
  return { inc: inc.join('\n'), gld: gld.join('\n') };
}

test('#5937 the names compared: each difference by its kind, Silinx\'s value and XC16\'s, an .inc\'s name defined twice its values said; XC16\'s names Silinx lacks its coverage', () => {
  const { inc, gld } = fakeOracle();
  const i = parseInc(inc), g = parseGld(gld);
  assert.equal(i.names.NOTANUMBER, undefined, 'an expression of unknown names passed over');
  assert.equal(g.regions.FWDT, 0xabf20);
  assert.equal(g.vectors.__OscillatorFail, 0x4);
  const r = symbolDifferences(i, g);
  const t1 = `0x${VECTORS.__T1Interrupt.toString(16)}`, t2 = `0x${VECTORS.__T2Interrupt.toString(16)}`;
  assert.deepEqual(r.differences, [
    `register PR1: Silinx 0x192, XC16 0x194`,
    'bit TON: Silinx 0xf, XC16 0xe',
    `vector __T1Interrupt: Silinx ${t1}, XC16 ${t2}`,
    `vector __T2Interrupt: Silinx ${t2}, XC16 ${t1}`,
    'configuration setting (FICD) JTAGEN_OFF: Silinx 0xffdf, XC16 0xffde',
  ]);
  assert.deepEqual(r.coverage, { registers: ['NEWREG'], bits: ['NEWBIT'], vectors: ['__NewInterrupt'] });
  // (every name: the registers (the assembler's CPU ones too), the bits, the fields and their registers, the vectors, the
  // configuration words and settings)
  const regs = Object.keys({ ...REGISTERS, ...SYMBOLS }).filter((n) => !(n in FIELD_NAMES)).length;
  assert.equal(r.checked, regs + Object.keys(BITS).length + 2 * Object.keys(FIELD_NAMES).length + Object.keys(VECTORS).length + Object.keys(CONFIG_WORDS).length
    + Object.values(CONFIG_SETTINGS).flatMap(Object.keys).length);
  // (a name XC16 has not: a difference, a program using it builds in Silinx only; an .inc's last value xc16-as's)
  const twice = parseInc(`${inc.replace(/^\.equ TRMT, .*$/m, '')}\n.equ UTXEN, 11`);
  assert.deepEqual(twice.all.UTXEN, [10, 11]);
  const less = symbolDifferences(twice, g);
  assert.ok(less.differences.includes('bit TRMT: Silinx 0x8, XC16 none'));
  assert.ok(less.differences.includes('bit UTXEN: Silinx 0xa, XC16 0xb (XC16\'s .inc gives it 0xa, 0xb: xc16-as reads its last)'));
});

// XC16's build of every source, once (both tests read it); null without XC16
let built = null;
const oracle = async () => (built ??= await xc16Oracle(xc16, cfg, path.join(tmp, 'oracle'), Object.fromEntries(SOURCES.map((s) => [s.name, s.text]))));

test('#5936 every PIC24 example and the every-form source built by XC16 (xc16-as, xc16-ld, xc16-bin2hex) and by Silinx\'s assembler: the same program words, word for word, the configuration words too', { skip: microchipOnly(xc16) || skipWithout(xc16, 'XC16'), timeout: 600000 }, async (t) => {
  assertThere(xc16, 'XC16');
  const o = await oracle();
  const failures = [];
  for (const s of SOURCES) {
    const b = o.built[s.name];
    const said = await xc16SourceMessages(b, s.file);
    if (!b.hex) { failures.push(`${s.file}: XC16 made no .hex: ${[...said.errors, ...said.warnings].join(' ') || o.log.split('\n').slice(-5).join(' ')}`); continue; }
    assert.deepEqual([said.errors, said.warnings], [[], xc16Warnings(s)], `${s.file}: XC16's errors and warnings`);
    const r = wordDifferences(b.hex, s.text, s.file);
    assert.deepEqual(r.errors, [], `${s.file}: Silinx's assembler builds it`);
    const lines = s.text.split('\n');
    if (r.differences.length) failures.push(`${s.file}: ${r.differences.length} word(s) differ:\n  ${r.differences.slice(0, 40).map((d) => differenceLine(d, lines)).join('\n  ')}`);
    else t.diagnostic(`${s.file}: ${r.words} program word(s), the same`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

test('#5937 Silinx\'s PIC24FJ1024GB610 names at XC16\'s addresses and bit positions (its p24FJ1024GB610.inc and .gld); XC16\'s names it lacks listed', { skip: microchipOnly(xc16) || skipWithout(xc16, 'XC16'), timeout: 600000 }, async (t) => {
  assertThere(xc16, 'XC16');
  const o = await oracle();
  assert.ok(o.inc && o.gld, `XC16's ${DEVICE.inc} and ${DEVICE.gld} read: ${o.log.split('\n').slice(-5).join(' ')}`);
  const g = parseGld(o.gld);
  assert.ok(Object.keys(g.vectors).length > 50, 'the .gld\'s vector table read');
  const r = symbolDifferences(parseInc(o.inc), g);
  for (const [kind, names] of Object.entries(r.coverage)) t.diagnostic(`XC16's ${kind} Silinx's file lacks (${names.length}): ${names.join(' ')}`);
  assert.deepEqual(r.differences, [], `${r.differences.length} of ${r.checked} names differ:\n${r.differences.join('\n')}`);
});

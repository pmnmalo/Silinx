// @silinx/xc16's runtime for the dsPIC33EP512MU810 (#11044: build/mu810.mjs's header, linker script and #pragma config table, the start-up code
// it shares with the PIC24) before a release of the package has it: written here by build/gen-runtime.mjs and config.mjs, a C program compiled with
// them by the pinned package's own tools (server/xc16-open.js, downloaded by its first use) and run on silinx-pic24's dsPIC33. The pinned
// package's devices' database has no dsPIC33: a record made here names it to cc1, the assembler and the linker take the family's generic
// core (GENERIC-16DSP-EP). What GCC's library does (32-bit division, floats) waits for the package's own libraries for the dsPIC33E.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import './xc16-example-build.mjs';   // (the tests' shared folder of the package, SILINX_XC16_DIR)
import { xc16OpenFolder } from '../server/xc16-open.js';
import { TARGETS } from '../packages/silinx-xc16/build/targets.mjs';
import { createXc16, DEVICES } from '../packages/silinx-xc16/src/index.js';
import { readDatabase } from '../packages/silinx-xc16/build/devices.mjs';
import { CONFIG } from '../packages/silinx-xc16/build/mu810.mjs';
import { configurationData } from '../packages/silinx-xc16/build/config.mjs';
import { DspicNode } from '../packages/silinx-pic24/src/dspic/index.js';
import { readMu810Config } from '../packages/silinx-pic24/src/dspic/config.js';

const ROOT = path.join(import.meta.dirname, '..'), NAME = '33EP512MU810', CORE = 'GENERIC-16DSP-EP', GLD = `sysroot/silinx/p${NAME}.gld`;
const TARGET = TARGETS.find((t) => t.name === NAME);
const LEVELS = ['-O0', '-O1', '-Os'];
const NO_NAMES = `cc1: warning: No interrupt vector names defined for ${NAME}`;   // (the record's: the archive's database has them)
const OS_NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.\n';

/** The database with one device, the dsPIC33: the PIC24's record of the package's under its name, its family's bit the dsPIC33E's,
 *  and the one that says its stack may be above 0x7FFF (cc1 warns of a local's address, ld lets the stack go there: as the archive's does). */
function database(buf) {
  const { header, records } = readDatabase(buf), r = Buffer.from(records.find((x) => x.kind === 4).bytes);
  r.fill(0, 0, 32);
  Buffer.from([...Buffer.from(NAME)].map((l) => { const s = ((l << 1) & 0xaa) | ((l >> 1) & 0x55); return ((s >> 4) | (s << 4)) & 0xff; })).copy(r);
  r.writeUInt32LE(((r.readUInt32LE(32) & ~0xff) | 0x8040) >>> 0, 32);
  return Buffer.concat([header, r]);
}

let tools;
/** The pinned package's tools with the sources' runtime for the dsPIC33, and its start-up code's object. */
const toolchain = () => tools ??= (async () => {
  const dist = await xc16OpenFolder(), out = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-dspic33-'));
  const files = {};
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'packages/silinx-xc16/build/gen-runtime.mjs'), ROOT, out]);
    execFileSync(process.execPath, [path.join(ROOT, 'packages/silinx-xc16/build/config.mjs'), out]);
    for (const f of ['include/xc.h', `include/p${NAME}.h`]) files[`sysroot/silinx/${f}`] = fs.readFileSync(path.join(out, f));
    files[GLD] = Buffer.from(fs.readFileSync(path.join(out, `p${NAME}.gld`), 'utf8').replace(`OUTPUT_ARCH("${NAME}")`, `OUTPUT_ARCH("${CORE}")`));
    const config = `xc16/bin/config/${NAME}/configuration.data`;
    files[config] = fs.readFileSync(path.join(out, config));
    files['crt0.s'] = fs.readFileSync(path.join(out, 'silinx-crt0.s'));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
  const crt0 = files['crt0.s'];
  delete files['crt0.s'];
  files['xc16/bin/c30_device.info'] = database(fs.readFileSync(path.join(dist, 'xc16/bin/c30_device.info')));
  const include = fs.readdirSync(path.join(dist, 'sysroot/include')).map((f) => `sysroot/include/${f}`);
  const xc16 = await createXc16({ read: (p) => files[p] ?? fs.readFileSync(path.join(dist, p)), files: [...Object.keys(files), ...include] });
  const as = await xc16.run('as', [`-p${CORE}`, '-mdfp=/xc16', ...TARGET.crt0, '-o', 'crt0.o', 'crt0.s'], { 'crt0.s': crt0 });
  assert.deepEqual([as.code, as.log], [0, ''], 'crt0 assembled, no warning');
  return { xc16, crt0: as.work['crt0.o'] };
})();

/** An Intel HEX's program words by their address, in its order. */
function hexWords(hex) {
  const words = new Map();
  let base = 0;
  for (const l of hex.trim().split(/\r?\n/)) {
    const n = parseInt(l.slice(1, 3), 16), a = parseInt(l.slice(3, 7), 16), t = l.slice(7, 9), byte = (i) => parseInt(l.slice(9 + 2 * i, 11 + 2 * i), 16);
    if (t === '04') base = parseInt(l.slice(9, 13), 16) * 0x10000;
    if (t === '00') for (let i = 0; i < n; i += 4) words.set((base + a + i) / 2, byte(i) | byte(i + 1) << 8 | byte(i + 2) << 16);
  }
  return words;
}

/** A C program built at a level: { hex, sym(name) }; the compiler's messages exactly `said`. */
async function build(c, level, said) {
  const { xc16, crt0 } = await toolchain();
  const run = async (tool, args, work, log) => {
    const r = await xc16.run(tool, args, work);
    assert.deepEqual([tool, r.code, r.log.trim()], [tool, 0, log]);
    return r.work;
  };
  const cc = await run('cc1', ['-quiet', '-nostdinc', '-isystem', '/sysroot/silinx/include', '-isystem', '/sysroot/include', '-Wall', 'p.c',
    '-mresource=/xc16/bin/c30_device.info', `-mcpu=${NAME}`, ...DEVICES[NAME].cc1, level, '-o', 'p.s'], { 'p.c': c }, `${level === '-Os' ? OS_NOTICE : ''}${said}`.trim());
  const o = await run('as', ['--relax', `-p${CORE}`, '-mdfp=/xc16', '-o', 'p.o', 'p.s'], { 'p.s': cc['p.s'] }, '');
  // (the dsPIC33E's fault of two program memory reads in a row: the compiler keeps them apart; the linker's check of it runs xc16-objdump, not there)
  const elf = await xc16.run('ld', [`-p${CORE}`, '-mdfp=/xc16', '--no-psrd-psrd-check', '--heap=0', '-T', `/${GLD}`, '-Map', 'p.map', '-o', 'p.elf', 'crt0.o', 'p.o'], { 'crt0.o': crt0, 'p.o': o['p.o'] });
  assert.deepEqual([elf.code, elf.log.trim()], [0, ''], 'linked, no warning');
  const { 'p.hex': hex } = await run('bin2hex', ['p.elf', '-a', '-mdfp=/xc16'], { 'p.elf': elf.work['p.elf'] }, '');
  const map = Buffer.from(elf.work['p.map']).toString();
  return { hex: Buffer.from(hex).toString(), sym: (n) => parseInt(new RegExp(`0x([0-9a-f]+)\\s+_${n}\\b`).exec(map)[1], 16) };
}

/** It run until `ready` is 1: { at(address) (a word) }; no trap, no warning. */
function runs({ hex, sym }, steps = 60000) {
  const node = new DspicNode({ hex }), { cpu } = node, at = (a) => cpu.mem[a >> 1];
  for (let i = 0; i < steps && at(sym('ready')) !== 1; i++) cpu.step();
  assert.equal(at(sym('ready')), 1, 'main ran to its end');
  assert.deepEqual(cpu.log.filter((l) => l.kind !== 'info').map((l) => l.text), []);
  return { at };
}

test('#11044 the start-up code, <xc.h>\'s registers and #pragma config on the dsPIC33: its data below and above 0x7FFF set, main reached, a timer\'s interrupts taken', async () => {
  const program = `
    #include <xc.h>
    #pragma config FWDTEN = OFF, JTAGEN = OFF
    #pragma config FNOSC = FRC
    int low[3] = { 7, 0x1234, -2 };
    __eds__ int high[4] __attribute__((eds, space(eds), address(0xa000))) = { 9, 8, 7, 0x4321 };
    const int table[4] = { 1, 2, 3, 4 };
    volatile int seen, ready, ticks;
    void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) { IFS0bits.T1IF = 0; ticks++; }
    int main(void) {
      TRISA = 0xff00;
      seen = low[1] + high[3] + table[2];
      PR1 = 99; T1CONbits.TCKPS = 0; T1CONbits.TON = 1; IEC0bits.T1IE = 1; INTCON2bits.GIE = 1;
      while (ticks < 3) ;
      LATAbits.LATA7 = 1; LATAbits.LATA0 = 1;
      ready = 1;
      while (1) ;
    }`;
  for (const level of LEVELS) {
    const p = await build(program, level, NO_NAMES), { at } = runs(p);
    assert.deepEqual([at(p.sym('seen')), at(p.sym('ticks')), at(0x0e04)], [0x1234 + 0x4321 + 3, 3, 0x0081], level);
    assert.deepEqual([0, 2, 4, 6].map((i) => at(0xa000 + i)), [9, 8, 7, 0x4321]);
    const { watchdog, jtag, oscillator } = readMu810Config((a) => configWord(p.hex, a));
    assert.deepEqual([watchdog, jtag, oscillator.source], ['software', false, 'FRC']);
  }
});

/** A program word of an Intel HEX (two addresses a word, four bytes); one not there erased. */
function configWord(hex, address) {
  let base = 0, value = 0xffffff;
  for (const line of hex.split(/\r?\n/)) {
    if (!line.startsWith(':')) continue;
    const b = Buffer.from(line.slice(1), 'hex'), at = b.readUInt16BE(1);
    if (b[3] === 4) base = b.readUInt16BE(4) * 65536;
    else if (b[3] === 0) for (let i = 0; i + 3 < b[0]; i += 4) if (base + at + i === 2 * address) value = b.readUIntLE(4 + i, 3);
  }
  return value;
}

test('#11044 a program\'s arithmetic, pointers above 0x7FFF, structures by value and registers across an interrupt: the values C gives, at every level', async () => {
  // (the inputs volatile: nothing worked out by the compiler; the results as unsigned words)
  const program = `
    #include <xc.h>
    #pragma config FWDTEN = OFF
    typedef struct { int a; long b; unsigned char c[5]; } S;
    volatile int i = -12345, j = 321, k = 7; volatile unsigned u = 54321, v = 123;
    volatile long l = -123456789L, m = 98765L; volatile unsigned long w = 4000000000UL; volatile signed char c = -100;
    volatile unsigned out[40]; volatile int ready, ticks;
    __eds__ int far[200] __attribute__((eds, space(eds), address(0xc100)));
    void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) {
      static unsigned long s = 1; int n;
      IFS0bits.T1IF = 0;
      for (n = 0; n < 5; n++) s = (s << 3) ^ (s * 5) ^ n;
      ticks += (s != 0);
    }
    static __attribute__((noinline)) S turn(S s, int by) { int n; s.a += by; s.b -= by; for (n = 0; n < 5; n++) s.c[n] ^= by + n; return s; }
    static __attribute__((noinline)) long sum(__eds__ int *p, int n) { long t = 0; while (n--) t += *p++; return t; }
    #define PUT(x) do { unsigned long q = (unsigned long)(x); out[n++] = q; out[n++] = q >> 16; } while (0)
    int main(void) {
      int n = 0, x; S s = { 1000, 100000L, { 1, 2, 3, 4, 5 } };
      PR1 = 999; T1CONbits.TON = 1; IEC0bits.T1IE = 1; INTCON2bits.GIE = 1;
      PUT((long)i * j); PUT((unsigned long)u * v); PUT(l * m); PUT(l + m); PUT(w - m);
      PUT(l >> k); PUT(w >> k); PUT(l << k); PUT(i >> k); PUT(u >> k);
      PUT(i / j); PUT(i % j); PUT(u / v); PUT(u % v); PUT(c * j);
      for (x = 0; x < 200; x++) far[x] = x * k - 300;
      PUT(sum(far, 200));
      s = turn(s, k); PUT(s.a); PUT(s.b); PUT(s.c[0] * 256L + s.c[4]);
      { unsigned long h = 1; for (x = 0; x < 300; x++) h = h * 33 + x; PUT(h); }
      while (ticks < 20) ;
      ready = 1;
      while (1) ;
    }`;
  const [i, j, k, u, v, l, m, w] = [-12345, 321, 7, 54321, 123, -123456789, 98765, 4000000000];
  let h = 1;
  for (let x = 0; x < 300; x++) h = (Math.imul(h, 33) + x) >>> 0;
  const far = Array.from({ length: 200 }, (_, x) => x * k - 300).reduce((a, b) => a + b);
  const want = [i * j, u * v, Math.imul(l, m), l + m, w - m, l >> k, w >>> k, l << k, i >> k, u >> k,
    Math.trunc(i / j), i % j, Math.trunc(u / v), u % v, -100 * j, far, 1007, 100000 - 7, (1 ^ 7) * 256 + (5 ^ 11), h].map((x) => x >>> 0);
  for (const level of LEVELS) {
    const p = await build(program, level, NO_NAMES), { at } = runs(p, 200000), out = p.sym('out');
    assert.deepEqual(want.map((_, n) => at(out + 4 * n) + 65536 * at(out + 4 * n + 2)), want, level);
  }
});

test('#11730 the configuration bytes of every value of every setting, and of each setting alone: those Microchip\'s XC16 v2.10 gives (test/fixtures/dspic33-config-xc16.json, the bytes alone)', async () => {
  const programs = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/dspic33-config-xc16.json'), 'utf8')), all = programs.map(([p]) => `${p},`).join(' ');
  for (const [word, [, , settings]] of Object.entries(CONFIG)) for (const [name, , , values] of settings) {
    for (const v of Object.keys(values)) assert.ok(all.includes(`${name} = ${v},`), `${word}: ${name} = ${v}`);
  }
  const nameOf = Object.fromEntries(Object.entries(CONFIG).map(([word, [a, , settings]]) => [a, word === 'FUID0' ? settings[0][0] : word]));
  // (the pinned package with this table in its own's place: its database names the chip, whose tools clear an unprotected segment's key in FGS)
  const dist = await xc16OpenFolder(), table = `xc16/bin/config/${NAME}/configuration.data`;
  const xc16 = await createXc16({ read: (p) => (p === table ? Buffer.from(configurationData(CONFIG)) : fs.readFileSync(path.join(dist, p))) });
  for (const [pragmas, want] of programs) {
    const { ok, log, hex } = await xc16.build({ device: NAME, optimize: '-O1', files: { 'main.c': `#include <xc.h>\n#pragma config ${pragmas}\nint main(void) { while (1) ; }\n` } });
    assert.ok(ok && /^Program: .*\n$/.test(log), `${pragmas}: ${log}`);
    const got = [...hexWords(hex)].filter(([a]) => a >= 0xf80000).map(([a, w]) => `${nameOf[a]} ${(w & 0xff).toString(16).padStart(2, '0')}`).join(' ');
    assert.equal(got, want, pragmas);
  }
});

test('#11044 __delay32 on the dsPIC33E: max(cycles, 21) instruction cycles from its call to its return\'s end', async () => {
  const { xc16 } = await toolchain(), src = fs.readFileSync(path.join(ROOT, 'packages/silinx-xc16/build/libpic30/33E/delay32.s'), 'utf8');
  const calls = [0, 1, 20, 21, 22, 23, 24, 25, 26, 27, 28, 100, 70000, 140001];
  const text = `${src}\n.global __reset\n__reset: mov #0x1800, w15\n${calls.map((n) => `mov #${n & 0xffff}, w0\nmov #${n >>> 16}, w1\ncall ___delay32\nnop`).join('\n')}\n9: bra 9b\n`;
  const as = await xc16.run('as', [`-p${CORE}`, '-mdfp=/xc16', '-o', 'd.o', 'd.s'], { 'd.s': text });
  assert.deepEqual([as.code, as.log.trim()], [0, '']);
  const ld = await xc16.run('ld', [`-p${CORE}`, '-mdfp=/xc16', '--no-psrd-psrd-check', '--heap=0', '-T', `/${GLD}`, '-o', 'd.elf', 'd.o'], { 'd.o': as.work['d.o'] });
  assert.equal(ld.code, 0, ld.log);
  const { work } = await xc16.run('bin2hex', ['d.elf', '-a', '-mdfp=/xc16'], { 'd.elf': ld.work['d.elf'] });
  const { cpu } = new DspicNode({ hex: Buffer.from(work['d.hex']).toString() }), took = [];
  // (each call from the CALL's own step, the stack back where it was)
  for (let steps = 0; took.length < calls.length && steps < 1e6; steps++) {
    const c0 = cpu.cycles, sp = cpu.mem[15];
    cpu.step();
    if (cpu.mem[15] === sp + 4) { while (cpu.mem[15] !== sp) cpu.step(); took.push(cpu.cycles - c0); }
  }
  assert.deepEqual(took, calls.map((n) => Math.max(n, 21)));
  assert.deepEqual(cpu.log.filter((l) => l.kind !== 'info').map((l) => l.text), []);
});

test('#11044 Silinx\'s port of picolibc (build/picolibc/) compiled for the dsPIC33E with this chip\'s header, no message: as the package\'s build does', async () => {
  const { xc16 } = await toolchain(), dist = await xc16OpenFolder(), dir = path.join(ROOT, 'packages/silinx-xc16/build/picolibc'), work = {};
  const inc = path.join(dist, 'sysroot/picolibc/include');
  for (const f of fs.readdirSync(inc, { recursive: true }).map((x) => x.replaceAll('\\', '/'))) if (f.endsWith('.h')) work[`inc/${f}`] = fs.readFileSync(path.join(inc, f));
  for (const f of fs.readdirSync(dir)) work[`cfg/${f}`] = fs.readFileSync(path.join(dir, f));
  // (stdlib-free.c includes picolibc's own source: the build's)
  const sources = fs.readdirSync(dir).filter((f) => /\.[cs]$/.test(f) && f !== 'stdlib-free.c');
  assert.deepEqual(sources, ['exit.c', 'sbrk.c', 'setjmp.s', 'stderr.c', 'stdin.c', 'stdout.c', 'uart1.c']);
  for (const f of sources) {
    let s = work[`cfg/${f}`];
    if (f.endsWith('.c')) {
      const c = await xc16.run('cc1', ['-quiet', '-nostdinc', '-isystem', 'cfg', '-isystem', 'inc', '-isystem', '/sysroot/silinx/include', '-isystem', '/sysroot/include', '-D_LIBC', '-include', 'cfg/picolibc.h',
        '-msmart-io=0', `cfg/${f}`, '-mresource=/xc16/bin/c30_device.info', `-mcpu=${NAME}`, ...DEVICES[NAME].cc1, '-O2', '-o', 'x.s'], work);
      assert.deepEqual([f, c.code, c.log.trim()], [f, 0, '']);
      s = c.work['x.s'];
    }
    const a = await xc16.run('as', [`-p${CORE}`, '-mdfp=/xc16', '-o', 'x.o', 'x.s'], { 'x.s': s });
    assert.deepEqual([f, a.code, a.log.trim()], [f, 0, '']);
  }
});

test('#11044 the stack ends below 0x8000: a pointer to a local is good however deep the calls, with no warning; a deeper stack is a Stack error, not another page read', async () => {
  const program = (n) => `volatile int ready; volatile long sum; volatile unsigned top;
    static __attribute__((noinline)) long down(int n, const int *up) {
      int here = n; volatile int pad[120];
      pad[n & 63] = n;
      if ((unsigned)&here > top) top = (unsigned)&here;
      return n ? *up + down(n - 1, &here) + (pad[n & 63] - n) : *up;
    }
    int main(void) { int first = 1000; sum = down(${n}, &first); ready = 1; while (1); }`;
  for (const level of LEVELS) {
    const run = async (n) => {
      const { hex, sym } = await build(program(n), level, ''), { cpu } = new DspicNode({ hex }), at = (s) => cpu.mem[sym(s) >> 1];
      for (let i = 0; i < 40000 && at('ready') !== 1 && !cpu.log.some((l) => l.kind !== 'info'); i++) cpu.step();
      return { ready: at('ready'), sum: at('sum'), top: at('top'), log: cpu.log.filter((l) => l.kind !== 'info').map((l) => l.text) };
    };
    const deep = await run(90);
    assert.deepEqual([deep.ready, deep.sum, deep.log], [1, 1000 + (90 * 91) / 2, []], level);
    assert.ok(deep.top > 0x5000 && deep.top < 0x8000, `${level}: ${deep.top.toString(16)}`);
    const more = await run(150);
    assert.deepEqual([more.ready, more.log.length], [0, 1], level);
    assert.match(more.log[0], /[Ss]tack [Ee]rror/, level);
    assert.ok(more.top < 0x8000, level);
  }
});

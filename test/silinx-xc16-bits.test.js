// @silinx/xc16's bit-field structs (#7815, packages/silinx-xc16): each register's REGbits in Silinx's header (LATAbits.LATA0,
// T1CONbits.TCKPS, IFS0bits.T1IF), from silinx-pic24's own data (build/fields.mjs): the fields against that data, every
// one where the data sheet's numbers put it; the structs as gen-runtime.mjs writes them. XC16's oracle (build/oracle-xc/,
// built by XC16 v2.10 on its own headers: build/oracle-xc.json): the fields program (every field written and read) and the
// bits program the same .hex as the package's on Silinx's header, at every level; the bits program's LEDs in the PIC24
// emulator. The package's builds on the built package only (dist/: skipped, said why, elsewhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Pic24Node, device, irqPriority } from '../packages/silinx-pic24/src/index.js';
import * as names from '../packages/silinx-pic24/src/gb610-names.js';
import { fields, struct, deviceFields } from '../packages/silinx-xc16/build/fields.mjs';
import { fieldsProgram } from '../packages/silinx-xc16/build/gen-fields-program.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-xc16');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
const NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const programFiles = (p) => Object.fromEntries(fs.readdirSync(path.join(PKG, 'build/oracle-xc', p)).sort()
  .map((f) => [f, fs.readFileSync(path.join(PKG, 'build/oracle-xc', p, f), 'utf8')]));

test('#7815 the fields: silinx-pic24\'s registers and bits\' numbers, the ports\' implemented pins, the interrupts\' bits by IRQ', async () => {
  const bits = await deviceFields(ROOT);
  const mcu = new Pic24Node().mcu;
  const all = Object.values(bits).flat();
  assert.equal(Object.keys(bits).length, 106);
  for (const [reg, fs] of Object.entries(bits)) {
    assert.ok(reg in names.REGISTERS, reg);
    // in bit order, none over another, all in the register's 16 bits; a single bit's name, or a multi-bit field's
    // single bits' (TCKPS0), the number gb610-names.js gives it
    let at = 0;
    for (const [n, b, w] of fs) {
      assert.ok(b >= at && b + w <= 16, `${reg}.${n}`);
      at = b + w;
      for (let i = 0; i < w; i++) {
        const single = w === 1 ? n : `${n}${i}`;
        if (single in names.BITS && !/I[FE]$/.test(single)) assert.equal(names.BITS[single], b + i, `${reg}.${single}`);
      }
    }
  }
  // the ports: a field for each pin the emulator implements, no other (LATA: RA0..RA7, RA9, RA10, RA14, RA15)
  for (const p of 'ABCDEFG') {
    const pins = mcu.regs.get(names.REGISTERS[`LAT${p}`]).mask;
    for (const [r, f] of [['TRIS', 'TRIS'], ['PORT', 'R'], ['LAT', 'LAT'], ['ODC', 'ODC']]) {
      assert.equal(bits[`${r}${p}`].reduce((m, [, b]) => m | 1 << b, 0), pins, `${r}${p}`);
      assert.deepEqual(bits[`${r}${p}`].map(([n, b]) => n), bits[`${r}${p}`].map(([, b]) => `${f}${p}${b}`));
    }
  }
  assert.deepEqual(bits.LATA.map(([n]) => n).join(' '), 'LATA0 LATA1 LATA2 LATA3 LATA4 LATA5 LATA6 LATA7 LATA9 LATA10 LATA14 LATA15');
  assert.deepEqual(bits.ANSA.map(([n]) => n), ['ANSA6', 'ANSA7', 'ANSA9', 'ANSA10']);
  assert.equal(bits.ANSF, undefined);
  // the interrupts: the emulator's own flag, enable and priority for each IRQ (setIrqFlag's bit, irqPriority's field)
  const { cpu } = new Pic24Node();
  for (const [n, name] of Object.entries(names.IRQ_NAMES).map(([n, v]) => [Number(n), v])) {
    const field = (reg, f) => bits[reg].find(([x]) => x === f);
    const [, flag] = field(`IFS${n >> 4}`, `${name}IF`);
    assert.equal(names.REGISTERS[`IFS${n >> 4}`], device.SFR.IFS0 + 2 * (n >> 4));
    assert.equal(flag, n & 15);
    assert.equal(field(`IEC${n >> 4}`, `${name}IE`)[1], n & 15);
    const [, at, w] = field(`IPC${n >> 2}`, `${name}IP`);
    cpu.mem[names.REGISTERS[`IPC${n >> 2}`] >> 1] = 5 << at;
    assert.equal(w, 3);
    assert.equal(irqPriority(cpu, n), 5, `${name}IP`);
  }
  // the control registers' multi-bit fields
  const wide = all.filter(([n, , w]) => w > 1 && !n.endsWith('IP')).map(([n, b, w]) => `${n}:${b}+${w}`);
  assert.deepEqual([...new Set(wide)], ['IPL:5+3', 'TCKPS:4+2', 'PDSEL:1+2', 'UEN:8+2', 'URXISEL:6+2']);
  // the interrupts' priorities: 3 bits each, their single bits too but IOC's (IOCIP)
  assert.deepEqual(all.filter(([n, , , s]) => n.endsWith('IP') && s === false).map(([n]) => n), ['IOCIP']);
  // a register with no data has no struct
  assert.equal(fields({ REGISTERS: { X: 0 }, BITS: {}, IRQ_NAMES: {} }, () => 0).X, undefined);
});

test('#7815 a register\'s struct as XC16\'s headers write it: single bits in order, the unused ones unnamed; a multi-bit field\'s single bits in a union', () => {
  assert.deepEqual(struct('LATX', [['LATX0', 0, 1], ['LATX3', 3, 1]]), [
    'typedef struct tagLATXBITS {', '  unsigned LATX0:1;', '  unsigned :2;', '  unsigned LATX3:1;', '} LATXBITS;',
    'extern volatile LATXBITS LATXbits __attribute__((__sfr__));']);
  assert.deepEqual(struct('TXCON', [['TCS', 1, 1], ['TCKPS', 4, 2], ['TON', 15, 1]]), [
    '__extension__ typedef struct tagTXCONBITS {', '  union {',
    '    struct {', '      unsigned :1;', '      unsigned TCS:1;', '      unsigned :2;', '      unsigned TCKPS:2;', '      unsigned :9;', '      unsigned TON:1;', '    };',
    '    struct {', '      unsigned :4;', '      unsigned TCKPS0:1;', '      unsigned TCKPS1:1;', '    };', '  };',
    '} TXCONBITS;', 'extern volatile TXCONBITS TXCONbits __attribute__((__sfr__));']);
});

test('#7871 the fields read from a repository at any path: a Windows one (D:\\…), one with a # in it, as file URLs', async () => {
  // (a path that is no URL as it is: its # a fragment's start, as a Windows path's D: a scheme; a link to the repository)
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'xc16 #')), repo = path.join(dir, 'repo');
  try {
    fs.symlinkSync(ROOT, repo, 'junction');
    assert.deepEqual(await deviceFields(repo), await deviceFields(ROOT));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#7815 the oracle\'s fields program is gen-fields-program.mjs\'s: every field, written and read', async () => {
  const bits = await deviceFields(ROOT);
  const c = fs.readFileSync(path.join(PKG, 'build/oracle-xc/fields/fields.c'), 'utf8');
  assert.equal(c, fieldsProgram(bits));
  assert.match(c, /^  T1CONbits\.TCKPS = 3;\n  sink \+= T1CONbits\.TCKPS;\n  T1CONbits\.TCKPS0 = 1;\n/m);
  // (each field and each multi-bit field's single bit, but IOCIP's, which XC16's header has not: a write and a read)
  const n = Object.values(bits).flat().reduce((s, [, , w, singles]) => s + (w > 1 && singles !== false ? w + 1 : 1), 0);
  assert.equal(c.split('\n').filter((l) => /^  \w+bits\.\w+ = /.test(l)).length, n);
});

test('#7815 XC16\'s builds on its own headers (build/oracle-xc.json) the package\'s on Silinx\'s, at every level; the bits program\'s LEDs', { skip: BUILT }, async () => {
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle-xc.json'), 'utf8'));
  assert.deepEqual(Object.keys(oracle), ['bits', 'fields']);
  const { createXc16 } = await import('../packages/silinx-xc16/src/index.js');
  const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
  const header = fs.readFileSync(path.join(DIST, 'sysroot/silinx/include/p24FJ1024GB610.h'), 'utf8');
  assert.match(header, /^extern volatile LATABITS LATAbits __attribute__\(\(__sfr__\)\);$/m);
  assert.match(fs.readFileSync(path.join(DIST, 'sysroot/silinx/p24FJ1024GB610.gld'), 'utf8'), /^_LATAbits = 0x0666;$/m);
  for (const p of ['bits', 'fields']) for (const O of LEVELS) {
    const r = await xc16.build({ files: programFiles(p), optimize: O });
    assert.equal(r.ok, true, r.log);
    const log = r.log.split('\n').filter((l) => l && !l.startsWith('Program: ')).join('\n');
    assert.equal(log, ['-Os', '-O3'].includes(O) ? NOTICE : '', `${p} ${O}`);
    assert.deepEqual({ hex: sha(r.hex), log }, oracle[p][O], `${p} ${O}`);
    if (p !== 'bits') continue;
    // RA2 and RA5 lit through LATAbits, then TRISA's low byte (its outputs cleared through TRISAbits), T1CON's two
    // bytes (TCKPS 1, TON), TCKPS 3 by TCKPS1 (0x30 + 3), T1IP 5 (IPC0's top), its single bits (1, IPL 0), U1MODE's low
    // byte (PDSEL 2), UEN 3 by UEN0 and UEN1 (+ 0x10 PDSEL1), 0x40 + T1IE 0 + GIE 1 twice; every 10 ms
    const node = new Pic24Node({ hex: r.hex }), seen = [];
    for (let ms = 1; ms <= 115; ms++) {
      node.run(ms * 1e9, []);
      const v = node.mcu.get(names.REGISTERS.LATA) & 0xff;
      if (seen.at(-1) !== v) seen.push(v);
    }
    assert.deepEqual(seen.slice(0, 10), [0x24, 0, 0x10, 0x80, 0x33, 5, 1, 4, 0x13, 0x42], `bits ${O}`);
    assert.deepEqual(node.log.filter((l) => l.kind !== 'info'), [], 'the emulator: no warning, no trap');
  }
});

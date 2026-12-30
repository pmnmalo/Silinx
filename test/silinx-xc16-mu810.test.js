// @silinx/xc16's dsPIC33EP512MU810 (#11044, packages/silinx-xc16/build/mu810.mjs): its registers and their fields, read from its data sheet,
// against silinx-pic24's own dsPIC33 (the addresses, the bits a program may write, the priorities, the ports' pins, the configuration bytes),
// the repeated peripherals against one another; the header, the linker script and the #pragma config table written from them. Built and
// run: xc16-dspic33-runtime.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DspicNode, MU810 as CHIP } from '../packages/silinx-pic24/src/dspic/index.js';
import { readMu810Config } from '../packages/silinx-pic24/src/dspic/config.js';
import { readRegisters, REGISTERS, FIELDS, IRQ_NAMES, VECTORS, CONFIG, MU810 } from '../packages/silinx-xc16/build/mu810.mjs';
import { configurationData } from '../packages/silinx-xc16/build/config.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const bitsOf = (reg) => (FIELDS[reg] ?? [[reg, 0, 16]]).reduce((m, [, b, w]) => m | ((1 << w) - 1) << b, 0);

test('#11044 the registers read: names, addresses, fields; a line that is none, a name twice, fields one over another refused', () => {
  assert.deepEqual(readRegisters('# a note\n\nT1CON 0104 TCS:1 TCKPS:4+2 TON:15\nPR1 0102\n'),
    { registers: { T1CON: 0x104, PR1: 0x102 }, fields: { T1CON: [['TCS', 1, 1], ['TCKPS', 4, 2], ['TON', 15, 1]] } });
  for (const [text, error] of [['PR1', /line 1: not a register: PR1/], ['PR1 0102\nPR1 0104', /line 2: not a register/], ['PR1 102', /not a register/],
    ['T1CON 0104 TON', /T1CON: not a field: TON/], ['T1CON 0104 A:3+2 B:4', /not a field: B:4/], ['T1CON 0104 A:15+2', /not a field: A:15\+2/]]) assert.throws(() => readRegisters(text), error);
  assert.equal(Object.keys(REGISTERS).length, 969);
  assert.equal(Object.keys(FIELDS).length, 611);
  // (the rows a reset value of another form, or columns close to one another, could hide)
  assert.deepEqual([['RCON', 0xcbff], ['OSCCON', 0x77eb], ['U1ADDR', 0x00ff], ['CNPUD', 0xffff], ['CNPDD', 0xffff]].map(([r]) => bitsOf(r)), [0xcbff, 0x77eb, 0x00ff, 0xffff, 0xffff]);
  for (const [n, a] of Object.entries(REGISTERS)) assert.ok(a % 2 === 0 && a <= CHIP.sfrEnd, n);
});

test('#11044 the emulator\'s registers are the table\'s, and it lets a program write no bit the table has not (but the registers it keeps whole)', () => {
  const name = Object.fromEntries(Object.entries(REGISTERS).map(([n, a]) => [a, n]));
  const { mcu } = new DspicNode({ hex: ':00000001FF\n' });
  assert.ok(mcu.regs.size > 400);
  for (const [a, r] of mcu.regs) {
    assert.ok(name[a], `0x${a.toString(16)}`);
    if (!/^RPINR/.test(name[a]) && r.mask !== 0xffff) assert.equal((r.mask ?? 0) & ~bitsOf(name[a]) & 0xffff, 0, name[a]);
  }
  for (const [n, a] of Object.entries(CHIP.ints)) if (typeof a === 'number' && /^(INT|IFS|IEC|IPC)/.test(n) && n in REGISTERS) assert.equal(REGISTERS[n], a, n);
});

test('#11044 the interrupts: 113 of them, each with its enable and its priority, the priorities those of the emulator\'s reset', () => {
  assert.equal(Object.keys(IRQ_NAMES).length, 113);
  const field = (reg, bit) => FIELDS[reg]?.find((f) => f[1] === bit);
  for (const [q, n] of Object.entries(IRQ_NAMES).map(([k, v]) => [Number(k), v])) {
    assert.deepEqual(field(`IEC${q >> 4}`, q & 15), [`${n}IE`, q & 15, 1]);
    assert.deepEqual(field(`IPC${q >> 2}`, 4 * (q & 3)), [`${n}IP`, 4 * (q & 3), 3]);
  }
  for (let i = 0; i < 36; i++) assert.equal([0, 1, 2, 3].reduce((v, j) => v | (IRQ_NAMES[4 * i + j] ? 4 << 4 * j : 0), 0), CHIP.ints.ipc[i], `IPC${i}`);
  // (their vectors, table 7-1's; the traps', figure 7-1's)
  assert.deepEqual(['T1', 'AD1', 'U1RX', 'U1Err', 'SPI1Err', 'SPI1', 'RTCC', 'C1RxRdy', 'PWM6', 'DMA8', 'IC16'].map((n) => VECTORS[`__${n}Interrupt`]),
    [0x1a, 0x2e, 0x2a, 0x96, 0x26, 0x28, 0x90, 0x58, 0xda, 0x100, 0x12e]);
  assert.equal(new Set(Object.values(VECTORS)).size, 120);
  CHIP.traps.forEach((t) => t && assert.ok(Object.entries(VECTORS).some(([n, a]) => a === t.vector && !/Interrupt$/.test(n)), t.name));
});

test('#11044 a repeated peripheral\'s registers are the first one\'s, moved: addresses and fields', () => {
  const families = [['OC', 1, 16], ['IC', 1, 16], ['DMA', 0, 15], ['SPI', 1, 4]];
  for (const [f, first, count] of families) {
    const of = (n) => {
      const re = new RegExp(`^${f}${n}(?!\\d)(.*)$`), list = Object.entries(REGISTERS).filter(([r]) => re.test(r)).sort((a, b) => a[1] - b[1]);
      return list.map(([r, a]) => [re.exec(r)[1], a - list[0][1], FIELDS[r]]);
    };
    for (let n = first; n < first + count; n++) assert.deepEqual(of(n), of(first), `${f}${n}`);
  }
});

function runtime() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mu810-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'packages/silinx-xc16/build/gen-runtime.mjs'), ROOT, out]);
    execFileSync(process.execPath, [path.join(ROOT, 'packages/silinx-xc16/build/config.mjs'), out]);
    const text = (f) => fs.readFileSync(path.join(out, f), 'utf8');
    return { header: text('include/p33EP512MU810.h'), pic24: { header: text('include/p24FJ1024GB610.h'), gld: text('p24FJ1024GB610.gld') }, xc: text('include/xc.h'), gld: text('p33EP512MU810.gld'), config: text('xc16/bin/config/33EP512MU810/configuration.data') };
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
}

test('#11044 the header, <xc.h>, the linker script and the configuration bytes\' table', () => {
  const { header, xc, gld, config } = runtime();
  for (const [n, a] of Object.entries(REGISTERS)) {
    assert.ok(header.includes(`extern volatile unsigned int ${n} __attribute__((__sfr__));`), n);
    assert.ok(gld.includes(`\n_${n} = 0x${a.toString(16).toUpperCase().padStart(4, '0')};`), n);
    assert.equal(header.includes(` ${n}bits __attribute__`), n in FIELDS, n);
  }
  assert.match(xc, /#ifdef __dsPIC33EP512MU810__\n#include "p33EP512MU810\.h"\n#else\n#include "p24FJ1024GB610\.h"\n#endif/);
  assert.match(gld, /OUTPUT_ARCH\("33EP512MU810"\)/);
  assert.match(gld, new RegExp(`data {2}\\(a!xr\\) : ORIGIN = 0x1000, LENGTH = ${CHIP.dataBytes - CHIP.ramStart}\\n`), 'the emulator\'s RAM');
  assert.match(gld, /program \(xr\) : ORIGIN = 0x000200, LENGTH = 0x055600\n/);
  assert.equal(0x200 + 0x55600 - 2, CHIP.flashEnd);
  assert.equal(gld.match(/ {8}LONG\(/g).length, (0x200 - 4) / 2, 'the vector table to 0x01FE');
  assert.match(gld, /__YDATA_BASE = 0x9000;\n__YDATA_END = 0xDFFF;\n__DMA_BASE = 0xD000;\n__DMA_END = 0xDFFF;/);
  assert.equal(MU810.yData[0], CHIP.ySpace[0]);
  assert.equal(config, configurationData(CONFIG));
  assert.ok(config.includes('CWORD:00F8000A:000000FF:00FFFFFF\n') && config.includes('CSETTING:00000080:FWDTEN:') && config.includes('CVALUE:00000000:OFF:Watchdog Timer Enable'));
});

test('#11822 both headers declare the working registers WREG0 to WREG15, once each, where the linker script places them', () => {
  const { header, gld, pic24 } = runtime();
  for (const d of [{ header, gld }, pic24]) for (let i = 0; i < 16; i++) {
    assert.equal(d.header.split(`extern volatile unsigned int WREG${i} __attribute__((__sfr__));`).length, 2, `WREG${i}`);
    assert.ok(d.gld.includes(`\n_WREG${i} = 0x${(2 * i).toString(16).toUpperCase().padStart(4, '0')};`), `_WREG${i}`);
  }
});

test('#11044 the configuration bytes\' settings, as the emulator reads them', () => {
  const read = (set) => readMu810Config((a) => {
    const [name, [, def, settings]] = Object.entries(CONFIG).find(([, [at]]) => at === a);
    if (!set[name]) return 0xffffff;   // (a word the program sets none of: erased)
    return set[name].reduce((v, [s, value]) => { const [, b, w, values] = settings.find((x) => x[0] === s); return (v & ~(((1 << w) - 1) << b)) | values[value] << b; }, def);
  });
  assert.deepEqual((({ watchdog, jtag, oscillator }) => [watchdog, jtag, oscillator.source])(read({})), ['on', true, 'FRCDIV']);
  const off = read({ FWDT: [['FWDTEN', 'OFF']], FICD: [['JTAGEN', 'OFF']] });
  assert.deepEqual([off.watchdog, off.jtag], ['software', false]);
  for (const [value, source] of Object.entries({ FRC: 'FRC', FRCPLL: 'FRCPLL', PRI: 'PRI', PRIPLL: 'PRIPLL', SOSC: 'SOSC', LPRC: 'LPRC', FRCDIV16: 'FRCDIV16', FRCDIVN: 'FRCDIV' })) {
    assert.equal(read({ FOSCSEL: [['FNOSC', value]] }).oscillator.source, source);
  }
});

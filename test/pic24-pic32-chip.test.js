// The PIC32MX360F512L's chip around its core (#5506, packages/silinx-pic24/src/pic32/): the registers with their CLR, SET and
// INV words (sfr.js), the interrupt controller (interrupts.js, against DS61108E and the data sheet's table 7-1), the ports
// (ports.js, DS61143H section 12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { m32, texts, SFR, chip, put, get, priority, enable } from './pic24-pic32-lib.mjs';
import { IRQS } from '../packages/silinx-pic24/src/pic32/interrupts.js';
import { CN_PINS, PORT_PINS } from '../packages/silinx-pic24/src/pic32/ports.js';

const asked = ({ cpu }) => [cpu.irqLevel, cpu.irqVector, cpu.irqSet];

test('#5506 a peripheral register: CLR, SET and INV change the bits that are 1; bytes and halfwords; what is not writable stays', () => {
  const pic = chip();
  assert.deepEqual([pic.sfrs.offsetOf('TRISA'), pic.sfrs.offsetOf('IFS0'), pic.sfrs.offsetOf('IPC11'), pic.sfrs.offsetOf('INTSTATCLR'), pic.sfrs.offsetOf('NONE')], [0x86000, 0x81030, 0x81140, null, null]);
  put(pic, 'IEC0', 0x12345678); put(pic, 'IEC0SET', 0x80000001); put(pic, 'IEC0CLR', 0x00300000); put(pic, 'IEC0INV', 0x0000000f);
  assert.equal(get(pic, 'IEC0'), 0x92045676);
  assert.equal(get(pic, 'IEC0SET'), 0);
  put(pic, 'IEC0', 0xab, 1, 2); put(pic, 'IEC0SET', 0x0100, 2, 0); put(pic, 'IEC0INV', 0xff, 1, 3);
  assert.deepEqual([get(pic, 'IEC0'), get(pic, 'IEC0', 1, 2), get(pic, 'IEC0', 2, 2)], [0x6dab5776, 0xab, 0x6dab]);
  put(pic, 'INTCON', -1); put(pic, 'IPC3', -1); put(pic, 'IEC1', -1); put(pic, 'INTSTAT', -1);
  assert.deepEqual(['INTCON', 'IPC3', 'IEC1', 'INTSTAT'].map((n) => get(pic, n)), [0x1171f, 0x1f1f1f1f, 0x010fffff, 0]);
  assert.deepEqual(texts(pic.cpu), []);
  pic.reset();
  assert.deepEqual(['INTCON', 'IPC3', 'IEC1', 'TRISC', 'DDPCON'].map((n) => get(pic, n)), [0, 0, 0, 0xf01e, 8]);
});

test('#5506 a register that is not emulated: said once by its address, its CLR, SET and INV with it', () => {
  const pic = chip();
  pic.bus.write(0x1f800208, 4, 1);
  assert.deepEqual([pic.bus.read(0x1f800200, 4), pic.bus.read(0x1f800200, 1)], [0, 0]);
  assert.deepEqual(texts(pic.cpu), ['warning: the peripheral register at 0xBF800208 is not emulated: it reads 0 and ignores writes']);
});

test('#5506 the interrupt requests: a flag, its enable and a priority above 0; the core asked by the vector', () => {
  const pic = chip();
  put(pic, 'INTCON', 0x1000);
  for (const [name, [n, vector]] of Object.entries(IRQS)) {
    pic.interrupts.raise(name);
    assert.deepEqual([get(pic, `IFS${n >> 5}`) >>> (n & 31) & 1, asked(pic)], [1, [0, 0, 0]], `${name}: not enabled`);
    enable(pic, name, 0);
    assert.deepEqual(asked(pic), [0, 0, 0], `${name}: priority 0`);
    enable(pic, name, 1 + (n % 7));
    assert.deepEqual([asked(pic), get(pic, 'INTSTAT')], [[1 + (n % 7), vector, n % 7 === 6 ? 1 : 0], ((1 + (n % 7)) << 8) | vector], name);
    put(pic, `IFS${n >> 5}CLR`, 1 << (n & 31)); put(pic, `IEC${n >> 5}`, 0); priority(pic, name, 0);
    assert.deepEqual(asked(pic), [0, 0, 0], `${name}: cleared`);
  }
  assert.equal(pic.interrupts.flag('CT'), 0);
});

test('#5506 the first of several requests: the priority, then the subpriority, then the lowest vector', () => {
  const pic = chip();
  put(pic, 'INTCON', 0x1000);
  const on = (...names) => { put(pic, 'IFS0', 0); put(pic, 'IFS1', 0); names.forEach((n) => pic.interrupts.raise(n)); return pic.cpu.irqVector; };
  enable(pic, 'T1', 2, 3); enable(pic, 'U1RX', 3, 0); enable(pic, 'DMA0', 3, 1); enable(pic, 'CN', 3, 1); enable(pic, 'U1E', 3, 0);
  assert.deepEqual([on('T1', 'U1RX'), on('U1RX', 'DMA0'), on('DMA0', 'CN'), on('T1', 'U1RX', 'DMA0', 'CN'), on('U1E', 'U1RX')], [24, 36, 26, 26, 24]);
});

test('#5506 a single vector: number 0, the shadow set by SS0; by its vectors, the shadow set at priority 7', () => {
  const pic = chip();
  enable(pic, 'T2', 7);
  pic.interrupts.raise('T2');
  assert.deepEqual([asked(pic), get(pic, 'INTSTAT')], [[7, 0, 0], 0x708]);
  put(pic, 'INTCONSET', 0x10000);
  assert.deepEqual(asked(pic), [7, 0, 1]);
  put(pic, 'INTCON', 0x1000);
  assert.deepEqual(asked(pic), [7, 8, 1]);
  priority(pic, 'T2', 6);
  assert.deepEqual(asked(pic), [6, 8, 0]);
});

test('#5506 the core taking a request: its handler clears the flag by IFS0CLR; the core\'s timer and software interrupts', () => {
  const at = (name) => (SFR + chip().sfrs.offsetOf(name)) >>> 0, handler = (bit) => [m32('LUI', { t: 8, i: 0xbf88 }), m32('ADDIU', { t: 9, i: bit }),
    m32('SW', { s: 8, t: 9, i: at('IFS0CLR') & 0xffff }), m32('ADDIU', { s: 16 + Math.log2(bit), t: 16 + Math.log2(bit), i: 1 }), m32('ERET')];
  assert.equal(at('IFS0CLR'), 0xbf881034);
  const pic = chip([], { vectors: { 0: handler(1), 1: handler(2) } }), { cpu } = pic;
  put(pic, 'INTCON', 0x1000); enable(pic, 'CT', 2); enable(pic, 'CS0', 1);
  cpu.cp0.write(11, 0, 100);
  pic.run(150);
  assert.deepEqual([cpu.r[16], get(pic, 'IFS0')], [0, 0], 'Count 75');
  pic.run(150);
  assert.deepEqual([cpu.r[16], cpu.r[17], get(pic, 'IFS0')], [1, 0, 0], 'once, Compare not written');
  cpu.cp0.write(13, 0, 0x800100);
  pic.run(50);
  assert.deepEqual([cpu.r[16], cpu.r[17], get(pic, 'IFS0'), texts(cpu)], [1, 1, 0, []]);
});

test('#5506 the external inputs: at INTCON\'s edge, not at the first level', () => {
  const pic = chip();
  for (const [n, edge, levels, want] of [[0, 0, [1, 0], 1], [0, 0, [0, 1], 0], [3, 8, [0, 1], 1], [3, 8, [1, 1, 0], 0], [4, 0, [0], 0]]) {
    pic.reset(); pic.interrupts.pins.fill(null); put(pic, 'INTCON', edge);
    for (const l of levels) pic.interrupts.external(n, l);
    assert.equal(pic.interrupts.flag(`INT${n}`), want, `INT${n} ${levels}`);
  }
});

test('#5506 the proximity timer: it holds the requests up to its priority, not the higher ones, and lets them go together', () => {
  const pic = chip(), { cpu } = pic;
  cpu.cp0.status = 0;
  put(pic, 'IPTMR', 500); put(pic, 'INTCON', 0x1300);
  enable(pic, 'T1', 3); enable(pic, 'T2', 2); enable(pic, 'T3', 4);
  pic.interrupts.raise('T1');
  assert.deepEqual([asked(pic), get(pic, 'IPTMR')], [[0, 0, 0], 500]);
  pic.run(200);
  assert.deepEqual([asked(pic), get(pic, 'IPTMR')], [[0, 0, 0], 300]);
  pic.interrupts.raise('T3');
  assert.deepEqual(asked(pic), [4, 12, 0]);
  put(pic, 'IFS0CLR', 1 << 12);
  pic.interrupts.raise('T2');
  pic.run(300);
  assert.deepEqual([asked(pic), get(pic, 'IPTMR')], [[3, 4, 0], 500]);
  put(pic, 'IFS0CLR', 1 << 4);
  assert.deepEqual(asked(pic), [2, 8, 0], 'its companion at once');
  put(pic, 'IFS0CLR', 1 << 8);
  pic.interrupts.raise('T2');
  assert.deepEqual(asked(pic), [0, 0, 0], 'a new one waits again');
});

test('#5506 the ports: a pin\'s level by TRIS, LAT, ODC; PORT writes the latch, by its CLR, SET and INV too; the changes told', () => {
  const pic = chip(), told = [];
  pic.ports.onChange((name, v) => told.push([name, v]));
  put(pic, 'TRISDCLR', 0xf);
  put(pic, 'PORTD', 0x5); put(pic, 'PORTDINV', 0x3); put(pic, 'LATDSET', 0x8);
  assert.deepEqual([get(pic, 'LATD'), get(pic, 'PORTD')], [0xe, 0xe]);
  assert.deepEqual(told, [['RD0', 0], ['RD1', 0], ['RD2', 0], ['RD3', 0], ['RD0', 1], ['RD2', 1], ['RD0', 0], ['RD1', 1], ['RD3', 1]]);
  put(pic, 'ODCD', 0x2);
  assert.deepEqual([pic.ports.driven('RD1'), get(pic, 'PORTD'), get(pic, 'LATD')], [null, 0xc, 0xe], 'an open drain\'s 1');
  pic.ports.setInput('RD1', 1); pic.ports.setInput('RD9', 1); pic.ports.setInput('RD2', 0);
  assert.equal(get(pic, 'PORTD'), 0x20e, 'an output keeps its own');
  pic.ports.setInput('RD9', null);
  put(pic, 'CNPUE', 1 << 15);
  assert.deepEqual([get(pic, 'PORTD'), CN_PINS[15]], [0x4e, 'RD6'], 'CN15\'s pull-up');
  pic.ports.override('RD0', 1);
  assert.equal(get(pic, 'PORTD'), 0x4f);
  pic.ports.override('RD0', undefined);
  assert.equal(get(pic, 'PORTD'), 0x4e);
  pic.reset();
  assert.deepEqual([pic.ports.driven('RD3'), get(pic, 'TRISD')], [null, 0xffff]);
  assert.throws(() => pic.ports.setInput('RC0', 1), /the PIC32MX360F512L has no pin 'RC0'/);
  assert.deepEqual([pic.ports.pins.size, Object.values(PORT_PINS).reduce((n, v) => n + v.toString(2).replace(/0/g, '').length, 0), CN_PINS.every((p) => pic.ports.pins.has(p))], [85, 85, true]);
});

test('#5506 the pins that a reset gives to others: port B analog, read 0; the JTAG port\'s four, said when made outputs', () => {
  const pic = chip();
  pic.ports.setInput('RB3', 1);
  assert.equal(get(pic, 'PORTB'), 0);
  put(pic, 'AD1PCFGSET', 8);
  assert.equal(get(pic, 'PORTB'), 8);
  put(pic, 'LATA', 0xff); put(pic, 'TRISACLR', 0xff);
  assert.deepEqual([...'01234567'].map((b) => pic.ports.driven(`RA${b}`)), [null, null, 1, 1, null, null, 1, 1]);
  assert.deepEqual(texts(pic.cpu), [['RA0', 'TMS'], ['RA1', 'TCK'], ['RA4', 'TDI'], ['RA5', 'TDO']].map(([p, s]) => `warning: ${p} is the JTAG port's ${s} until DDPCON's JTAGEN is cleared: the port does not drive it`));
  put(pic, 'DDPCONCLR', 8);
  assert.equal(get(pic, 'PORTA'), 0xff);
});

test('#10985 BMXCON: at 0, BMXERRDS (the data) and BMXERRIS (the instructions) turn off the bus errors of an address with nothing there (DS61115E, register 3-1)', () => {
  const lui = (t, i) => m32('LUI', { t, i }), li = (t, v) => [lui(t, v >>> 16), m32('ORI', { s: t, t, i: v & 0xffff })];
  // BMXCON written, then a load, a halfword's load and a store at 0xBF000000, where there is nothing
  const run = (bmx, last = []) => {
    const words = [...li(8, bmx), ...li(9, SFR + 0x82000), m32('SW', { s: 9, t: 8 }), lui(4, 0xbf00), m32('ADDIU', { t: 5, i: 7 }), m32('ADDIU', { t: 6, i: 7 }),
      m32('LW', { s: 4, t: 5 }), m32('LHU', { s: 4, t: 6, i: 2 }), m32('SW', { s: 4, t: 8 }), ...last];
    const pic = chip(words);
    for (let i = 0; i < words.length && !(pic.cpu.cp0.status & 2); i++) pic.cpu.step();   // (up to the first exception)
    return pic;
  };
  const cause = (pic) => (pic.cpu.cp0.cause >> 2) & 31, nothing = 'the physical address 0x1F000000: no memory or device there', none = 'no exception, as BMXCON\'s BMXERRDS is 0:';
  for (const bmx of [0x001f0042, 0x00020042]) {
    const on = run(bmx);
    assert.equal(cause(on), 7, 'a data bus error');
    assert.equal(on.cpu.r[5], 7, 'no result');
    assert.equal(texts(on.cpu)[0], `warning: exception: read of ${nothing}`);
  }
  for (const bmx of [0x00000042, 0x001d0042]) {
    const off = run(bmx);
    assert.deepEqual([cause(off), off.cpu.cp0.epc, off.cpu.r[5], off.cpu.r[6]], [0, 0, 0, 0], 'no exception, and 0 read');
    assert.deepEqual(texts(off.cpu), [`warning: ${none} read of ${nothing}`, `warning: ${none} read of the physical address 0x1F000002: no memory or device there`, `warning: ${none} write to ${nothing}`]);
  }
  // what is there keeps its own: a store to the flash, a misaligned load
  const flash = run(0x42, [lui(4, 0xbd00), m32('SW', { s: 4, t: 8 })]);
  assert.deepEqual([cause(flash), texts(flash.cpu).at(-1)], [7, 'warning: exception: write to the physical address 0x1D000000: the program flash is read-only']);
  assert.equal(cause(run(0x42, [m32('LW', { s: 4, t: 5, i: 2 })])), 4);
  // the instructions': by their own bit, the word there a NOP
  const jump = [lui(4, 0xbf00), m32('JR', { s: 4 }), 0, 0], other = run(0x00010042, jump), own = run(0x42, jump);
  assert.equal(cause(other), 6, 'an instruction bus error');
  assert.deepEqual([cause(own), own.cpu.pc >>> 0, texts(own.cpu).at(-1)], [0, 0xbf000004, `warning: no exception, as BMXCON's BMXERRIS is 0: read of ${nothing}`]);
  // the program goes on from word to word, each a NOP: said once, not at each
  const before = texts(own.cpu).length;
  for (let i = 0; i < 400; i++) own.cpu.step();
  assert.deepEqual([own.cpu.pc >>> 0, cause(own), texts(own.cpu).length], [0xbf000004 + 4 * 400, 0, before]);
  assert.equal(texts(own.cpu).filter((t) => t.includes('BMXERRIS')).length, 1);
  // a reset turns them on again
  own.reset();
  assert.equal(get(own, 'BMXCON'), 0x001f0042);
  assert.throws(() => own.cpu.load(0xbf000000, 4), /no memory or device there$/);
});

// The PIC32MX's UARTs, SPI modules and A/D converter (#5506, packages/silinx-pic24/src/pic32/uart.js, spi.js, adc.js, against
// DS61107G, DS61106G, DS61104E and the PIC32MX360F512L's data sheet). The bits on the pins are read by the test's own decoder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { m32, texts, chip, put, get, enable, CONFIG } from './pic24-pic32-lib.mjs';

const flag = (pic, name) => pic.interrupts.flag(name);
const clear = (pic, name) => { pic.interrupts.ifs.forEach((_, w) => put(pic, `IFS${w}`, 0)); assert.equal(flag(pic, name), 0); };
/** A pin's levels as they change: [cycle, driven]. */
const watch = (pic, pin) => { const seen = []; pic.ports.onChange((name, v) => { if (name === pin) seen.push([pic.cpu.now, v]); }); return seen; };
/** The level that a watched pin had at a cycle. */
const at = (seen, cycle, before) => seen.filter(([c]) => c <= cycle).at(-1)?.[1] ?? before;
/** Two chips run together, `cycles` each, their pins joined: [a's pin, b's pin], each way. */
function join(a, b, wires) {
  const link = (from, to, k) => from.ports.onChange((name, v) => { for (const w of wires) if (w[k] === name) to.ports.setInput(w[1 - k], v); });
  link(a, b, 0); link(b, a, 1);
  for (const [p, q] of wires) { b.ports.setInput(q, a.ports.driven(p)); a.ports.setInput(p, b.ports.driven(q)); }
  return (cycles) => { for (let i = 0; i < cycles; i += 4) { a.run(4); b.run(4); } };
}

test('#5506 a UART sends: the bits on its pin, at PBCLK / (16 or 4 x (BRG + 1)), by its form; TRMT at the end', () => {
  // [UxMODE's BRGH, PDSEL, STSEL; UxBRG; the character; its bits after the start]
  for (const [n, mode, brg, v, bits] of [[1, 0, 51, 0x55, '101010101'], [2, 8, 16, 0xa3, '110001011'], [1, 2, 3, 0x07, '1110000011'], [1, 4, 3, 0x07, '1110000001'], [2, 6, 0, 0x181, '1000000111'], [1, 1, 5, 0x00, '0000000011']]) {
    const pic = chip(), pin = n === 1 ? 'RF3' : 'RF5', seen = watch(pic, pin), sent = [], { bit } = (put(pic, `U${n}BRG`, brg), put(pic, `U${n}MODE`, 0x8000 | mode), pic.uarts[n - 1]);
    pic.uarts[n - 1].onTransmit((c) => sent.push(c));
    assert.equal(bit, (mode & 8 ? 4 : 16) * (brg + 1));
    put(pic, `U${n}STA`, 0x400);
    assert.deepEqual([seen.map(([, l]) => l), flag(pic, `U${n}TX`), get(pic, `U${n}STA`)], [[1], 1, 0x510]);
    const t0 = pic.cpu.cycles;
    put(pic, `U${n}TXREG`, v);
    assert.equal(get(pic, `U${n}STA`) & 0x100, 0);
    pic.run(bit * (bits.length + 1) - 2);
    assert.equal(get(pic, `U${n}STA`) & 0x100, 0, 'the last stop bit is not over');
    pic.run(5);
    assert.deepEqual([get(pic, `U${n}STA`) & 0x100, sent], [0x100, [v]]);
    assert.equal(Array.from({ length: bits.length + 1 }, (_, i) => at(seen, t0 + (i + 0.5) * bit)).join(''), `0${bits}`, `${v}`);
    assert.deepEqual(texts(pic.cpu), []);
  }
  const pic = chip([], { config: { DEVCFG1: CONFIG.DEVCFG1 | 0x1000 } });
  put(pic, 'U1BRG', 25);
  assert.equal(Math.round(pic.uarts[0].baud), 9615, 'the manual\'s example: PBCLK 4 MHz, 9600 asked');
});

test('#5506 a UART\'s buffer: four characters wait, a fifth is lost, said; the transmit request by UTXISEL', () => {
  const run = (select) => {
    const pic = chip(), sent = [], asked = [];
    pic.uarts[0].onTransmit((c) => sent.push(c));
    put(pic, 'U1BRG', 1); put(pic, 'U1MODE', 0x8008); put(pic, 'U1STA', (select << 14) | 0x400);
    clear(pic, 'U1TX');
    for (let c = 1; c <= 6; c++) { put(pic, 'U1TXREG', c); if (flag(pic, 'U1TX')) { asked.push(`w${c}`); clear(pic, 'U1TX'); } }
    assert.equal(get(pic, 'U1STA') & 0x200, 0x200);
    for (let i = 1; i <= 7; i++) { pic.run(80); if (flag(pic, 'U1TX')) { asked.push(i); clear(pic, 'U1TX'); } }
    assert.deepEqual([sent, texts(pic.cpu)], [[1, 2, 3, 4, 5], ['warning: UART1: U1TXREG is written with its buffer full (UTXBF): the character is lost']]);
    return asked;
  };
  assert.deepEqual([run(0), run(1), run(2)], [['w1', 1, 2, 3, 4], [5], ['w1', 4]]);
});

test('#5506 a UART receives: what another chip\'s sends, by its form; the parity and framing errors; the overrun', () => {
  for (const mode of [0, 2, 4, 6, 1]) {
    const a = chip(), b = chip(), go = join(a, b, [['RF3', 'RF4']]);
    for (const [p, n] of [[a, 1], [b, 2]]) { put(p, `U${n}BRG`, 1); put(p, `U${n}MODE`, 0x8000 | mode); put(p, `U${n}STA`, 0x1400); }
    for (const c of [0x41, 0x1fe, 0]) put(a, 'U1TXREG', c);
    go(32 * 40);
    const mask = mode === 6 ? 0x1ff : 0xff;
    assert.equal(flag(b, 'U2RX'), 1);
    assert.deepEqual([1, 2, 3].map(() => [get(b, 'U2STA') & 0xf, get(b, 'U2RXREG')]), [[1, 0x41], [1, 0x1fe & mask], [1, 0]], `${mode}`);
    assert.deepEqual([get(b, 'U2STA') & 0x1f, flag(b, 'U2E')], [0x10, 0]);
  }
  // even sent, odd read; then a line held low
  const a = chip(), b = chip(), go = join(a, b, [['RF3', 'RF4']]);
  put(a, 'U1BRG', 1); put(b, 'U2BRG', 1); put(a, 'U1MODE', 0x8002); put(b, 'U2MODE', 0x8004); put(a, 'U1STA', 0x400); put(b, 'U2STA', 0x1000);
  put(a, 'U1TXREG', 0x41); go(400);
  assert.deepEqual([get(b, 'U2STA') & 0xf, flag(b, 'U2E'), get(b, 'U2RXREG')], [9, 1, 0x41]);
  put(b, 'U2MODE', 0x8000); b.ports.setInput('RF4', 0); go(400);
  assert.deepEqual([get(b, 'U2STA') & 0x1f, get(b, 'U2RXREG')], [0x15, 0]);
  b.ports.setInput('RF4', 1);
  for (let c = 1; c <= 4; c++) assert.equal(b.uarts[1].receive(c), true);
  clear(b, 'U2E');
  assert.deepEqual([b.uarts[1].receive(5), get(b, 'U2STA') & 3, flag(b, 'U2E'), get(b, 'U2RXREG')], [false, 3, 1, 1]);
  assert.equal(b.uarts[1].receive(6), false, 'none more while OERR is set');
  put(b, 'U2STACLR', 2);
  assert.deepEqual([get(b, 'U2STA') & 3, b.uarts[1].receive(7), get(b, 'U2RXREG')], [0, true, 7]);
});

test('#5506 a UART\'s receive request by URXISEL; 9 bits with ADDEN; loopback; the break; off, all forgotten', () => {
  const asked = (select) => { const pic = chip(); put(pic, 'U1MODE', 0x8000); put(pic, 'U1STA', 0x1000 | (select << 6)); return [1, 2, 3, 4].map((c) => { clear(pic, 'U1RX'); pic.uarts[0].receive(c); return flag(pic, 'U1RX'); }); };
  assert.deepEqual([0, 1, 2, 3].map(asked), [[1, 1, 1, 1], [1, 1, 1, 1], [0, 0, 1, 0], [0, 0, 0, 1]]);
  const pic = chip(), [u1] = pic.uarts;
  put(pic, 'U1MODE', 0x8006); put(pic, 'U1STA', 0x1020);
  assert.deepEqual([u1.receive(0x12), u1.receive(0x112), get(pic, 'U1RXREG')], [false, true, 0x112]);
  put(pic, 'U1MODE', 0x8048); put(pic, 'U1STA', 0x1400);
  const seen = watch(pic, 'RF3');
  put(pic, 'U1TXREG', 0x5a); pic.run(60);
  assert.equal(get(pic, 'U1RXREG'), 0x5a);
  put(pic, 'U1MODE', 0x8008); put(pic, 'U1STASET', 0x800);
  seen.length = 0;
  put(pic, 'U1TXREG', 0xff); put(pic, 'U1TXREG', 0x55); pic.run(13 * 4 + 1);
  assert.deepEqual([seen[0][1], seen[1][1], seen[1][0] - seen[0][0], get(pic, 'U1STA') & 0x800], [0, 1, 52, 0x800]);
  pic.run(4 * 12);
  assert.equal(get(pic, 'U1STA') & 0x900, 0x100, 'the break over, then 0x55');
  u1.receive(1); put(pic, 'U1TXREG', 1); put(pic, 'U1MODECLR', 0x8000);
  assert.deepEqual([get(pic, 'U1STA'), pic.ports.driven('RF3')], [0x110, null]);
  assert.deepEqual(texts(pic.cpu), []);
});

test('#5506 a UART\'s RTS and CTS, its WAKE; what is not emulated, said', () => {
  const pic = chip([m32('WAIT')]), [u1, u2] = pic.uarts, sent = [];
  u1.onTransmit((c) => sent.push(c));
  pic.ports.setInput('RD14', 1);
  put(pic, 'U1MODE', 0x8208); put(pic, 'U1STA', 0x1400);
  put(pic, 'U1TXREG', 9); pic.run(100);
  assert.deepEqual([sent, get(pic, 'U1STA') & 0x100, pic.ports.driven('RD15')], [[], 0, 0]);
  pic.ports.setInput('RD14', 0); pic.run(50);
  assert.deepEqual(sent, [9]);
  for (const c of [1, 2, 3]) u1.receive(c);
  assert.equal(pic.ports.driven('RD15'), 1, 'room for one only');
  get(pic, 'U1RXREG');
  assert.equal(pic.ports.driven('RD15'), 0);
  put(pic, 'U2MODE', 0x8080); put(pic, 'U2STA', 0x1000);
  pic.ports.setInput('RF4', 1); pic.ports.setInput('RF4', 0);
  assert.deepEqual([flag(pic, 'U2RX'), get(pic, 'U2MODE') & 0x80], [1, 0x80]);
  pic.ports.setInput('RF4', 1);
  assert.deepEqual([get(pic, 'U2MODE') & 0x80, get(pic, 'U2STA') & 1, u2.receiving], [0, 0, null]);
  put(pic, 'U2MODE', 0x9820); put(pic, 'U2STASET', 0x1000000);
  assert.deepEqual(texts(pic.cpu), ['UART2: IREN, its infrared coder, is not emulated', 'UART2: ABAUD, its measure of the bauds, is not emulated', "UART2: RTSMD, RTS's simplex mode, is not emulated",
    'UART2: ADM_EN, its automatic address detection, is not emulated'].map((t) => `warning: ${t}`));
});

test('#5506 a UART asleep, or in Idle with SIDL: the character dropped, the line at rest; those waiting go after', () => {
  const pic = chip([0, 0, 0, 0, m32('WAIT')], { vectors: { 0: [m32('BEQ', { i: 0xffff }), 0] } }), sent = [], seen = watch(pic, 'RF3');
  pic.uarts[0].onTransmit((c) => sent.push(c));
  put(pic, 'U1BRG', 4); put(pic, 'U1MODE', 0xa000); put(pic, 'U1STA', 0x400);
  put(pic, 'U1TXREG', 1); put(pic, 'U1TXREG', 2);
  pic.run(2000);
  assert.deepEqual([pic.asleep, sent, seen.at(-1)[1]], ['idle', [], 1]);
  enable(pic, 'INT0', 1); pic.interrupts.raise('INT0');
  pic.run(1000);
  assert.deepEqual([pic.asleep, sent], [null, [2]]);
});

test('#5506 an SPI master: its clock and data on the pins, in the four modes; PBCLK / (2 x (BRG + 1))', () => {
  for (const cke of [0, 0x100]) for (const ckp of [0, 0x40]) for (const [size, bits, v] of [[0, 8, 0xc5], [0x400, 16, 0x8abc], [0x800, 32, 0x9234567d]]) {
    const pic = chip(), sck = watch(pic, 'RG6'), sdo = watch(pic, 'RG8'), rest = ckp ? 1 : 0, half = 4;
    put(pic, 'SPI2BRG', half - 1); put(pic, 'SPI2CON', 0x8020 | cke | ckp | size);
    assert.deepEqual([pic.ports.driven('RG6'), get(pic, 'SPI2STAT'), pic.spis[1].sckHz], [rest, 8, 1e6]);
    sck.length = 0;
    const t0 = pic.cpu.cycles;
    put(pic, 'SPI2BUF', v);
    assert.equal(get(pic, 'SPI2STAT'), 0x808, 'in the shift register');
    pic.run(2 * bits * half + 4);
    assert.deepEqual(sck.map(([c, l]) => [c - t0, l]), Array.from({ length: 2 * bits }, (_, i) => [(i + 1) * half, i & 1 ? rest : 1 - rest]), `${cke} ${ckp} ${bits}`);
    // (a receiver reads at the first edge with CKE, at the second without)
    let read = 0;
    for (let i = 0; i < bits; i++) read = read * 2 + at(sdo, t0 + (2 * i + (cke ? 1 : 2)) * half - 1, 0);
    assert.equal(read, v);
    assert.deepEqual([get(pic, 'SPI2STAT'), flag(pic, 'SPI2RX'), flag(pic, 'SPI2TX'), texts(pic.cpu)], [9, 1, 1, []]);
  }
});

test('#5506 an SPI master and another chip\'s slave: each has the other\'s words, in every mode, with SS and without', () => {
  for (const cke of [0, 0x100]) for (const ckp of [0, 0x40]) for (const smp of [0, 0x200]) for (const ssen of [0, 0x80]) {
    const m = chip(), s = chip(), go = join(m, s, [['RG6', 'RF6'], ['RG8', 'RF7'], ['RG7', 'RF8'], ['RD0', 'RB2']]), what = `${cke} ${ckp} ${smp} ${ssen}`;
    put(s, 'AD1PCFG', 0xffff); put(m, 'LATD', 1); put(m, 'TRISDCLR', 1);
    put(m, 'SPI2BRG', 7); put(m, 'SPI2CON', 0x8420 | cke | ckp | smp); put(s, 'SPI1CON', 0x8400 | cke | ckp | ssen);
    put(s, 'SPI1BUF', 0xbeef); put(m, 'LATDCLR', 1);
    put(m, 'SPI2BUF', 0x1234); go(300);
    assert.deepEqual([get(m, 'SPI2BUF').toString(16), get(s, 'SPI1BUF').toString(16)], ['beef', '1234'], what);
    put(s, 'SPI1BUF', 0x8001);
    put(m, 'SPI2BUF', 0xffff); go(300);
    assert.deepEqual([get(m, 'SPI2BUF').toString(16), get(s, 'SPI1BUF').toString(16), get(s, 'SPI1STAT') & 0x49], ['8001', 'ffff', 8], what);
  }
});

test('#5506 the SPI\'s buffers: a word waiting, one more lost, said; the overflow; a device\'s answer; off', () => {
  const pic = chip(), [spi] = pic.spis, heard = [];
  spi.onTransfer((w, bits) => { heard.push([w, bits]); return w === 3 ? undefined : w + 0x10; });
  pic.ports.setInput('RF7', 1);
  put(pic, 'SPI1CON', 0x8020);
  put(pic, 'SPI1BUF', 1); put(pic, 'SPI1BUF', 2);
  assert.equal(get(pic, 'SPI1STAT'), 0x800);
  put(pic, 'SPI1BUF', 9);
  pic.run(18);
  assert.deepEqual([get(pic, 'SPI1STAT'), flag(pic, 'SPI1E')], [0x809, 0]);
  pic.run(20);
  assert.deepEqual([get(pic, 'SPI1STAT'), flag(pic, 'SPI1E'), get(pic, 'SPI1BUF'), get(pic, 'SPI1STAT')], [0x49, 1, 0x11, 0x48]);
  put(pic, 'SPI1STATCLR', 0x40); put(pic, 'SPI1BUF', 3); pic.run(20);
  assert.deepEqual([get(pic, 'SPI1STAT'), get(pic, 'SPI1BUF'), heard], [9, 0xff, [[1, 8], [2, 8], [3, 8]]]);
  put(pic, 'SPI1BUF', 4); put(pic, 'SPI1CONCLR', 0x8000); pic.run(20);
  assert.deepEqual([heard.length, get(pic, 'SPI1STAT'), pic.ports.driven('RF6')], [3, 8, null]);
  put(pic, 'SPI1CON', 0x80009020);
  assert.deepEqual([pic.ports.driven('RF6'), pic.ports.driven('RF8')], [0, null], 'DISSDO');
  assert.deepEqual(texts(pic.cpu), ['warning: SPI1: SPI1BUF is written with a word still waiting (SPITBE 0): the new one is lost',
    "warning: SPI1: the framed mode (FRMEN) is not emulated: it works without its frame's pulse"]);
});

test('#10984 AD1CON1\'s DONE: a program clears it and cannot set it (DS61104E, register 17-1); the converter sets it', () => {
  const pic = chip();
  const done = () => get(pic, 'AD1CON1') & 1;
  put(pic, 'AD1CON1', 1); assert.equal(done(), 0, 'off');
  put(pic, 'AD1CON3', 2); put(pic, 'AD1CON1', 0x8001);
  for (const name of ['AD1CON1', 'AD1CON1SET', 'AD1CON1INV']) { put(pic, name, name === 'AD1CON1' ? 0x8001 : 1); assert.equal(done(), 0, name); }
  assert.equal(get(pic, 'AD1CON1'), 0x8000);
  const convert = () => { put(pic, 'AD1CON1SET', 2); put(pic, 'AD1CON1CLR', 2); assert.equal(done(), 0); pic.run(200); assert.equal(done(), 1); };
  convert();
  put(pic, 'AD1CON1SET', 1); assert.equal(done(), 1, 'a 1 changes nothing');
  put(pic, 'AD1CON1CLR', 1); assert.equal(done(), 0, 'CLR');
  convert();
  put(pic, 'AD1CON1', 0x8000); assert.equal(done(), 0, 'a 0 written');
  assert.deepEqual(texts(pic.cpu), []);
});

test('#5506 the A/D converter by the program: the manual\'s example, 12 periods, its codes and FORM\'s formats', () => {
  const pic = chip(), { adc } = pic;
  put(pic, 'AD1PCFG', 0xfffb); put(pic, 'AD1CHS', 0x00020000); put(pic, 'AD1CON3', 2); put(pic, 'AD1CON1SET', 0x8000);
  const convert = (volts, form = 0) => {
    adc.setAnalog('RB2', volts);
    put(pic, 'AD1CON1', 0x8000 | (form << 8)); put(pic, 'AD1CON1SET', 2);
    pic.run(20);
    assert.equal(get(pic, 'AD1CON1') & 3, 2);
    put(pic, 'AD1CON1CLR', 2);
    pic.run(12 * 6 - 3);
    assert.equal(get(pic, 'AD1CON1') & 3, 0);
    pic.run(5);
    assert.equal(get(pic, 'AD1CON1') & 3, 1);
    return get(pic, 'ADC1BUF0');
  };
  assert.deepEqual([0, 1.65, 3.3, 5, 3.3 / 2048 - 1e-6, 3.3 / 2048 + 1e-6, 1].map((v) => convert(v)), [0, 512, 1023, 1023, 0, 1, 310]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => convert(3.3, f).toString(16)), ['3ff', '1ff', 'ffc0', '7fc0', '3ff', '1ff', 'ffc00000', '7fc00000']);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => convert(0, f).toString(16)), ['0', 'fe00', '0', '8000', '0', 'fffffe00', '0', '80000000']);
  assert.equal(flag(pic, 'AD1'), 1);
  put(pic, 'AD1PCFG', 0xffff);
  assert.equal(convert(3.3), 0, 'a digital pin');
  assert.deepEqual(texts(pic.cpu), []);
});

test('#5506 the A/D converter by itself: SAMC, the scan, SMPI, two buffers, the alternate inputs, CLRASAM', () => {
  const pic = chip(), { adc } = pic, bufs = (n, k = 0) => Array.from({ length: n }, (_, i) => get(pic, `ADC1BUF${(i + k).toString(16).toUpperCase()}`));
  for (let n = 0; n < 16; n++) adc.setAnalog(`RB${n}`, n * 3.3 / 32);
  const code = (n) => 32 * n;
  put(pic, 'AD1CSSL', 0x8012); put(pic, 'AD1CON3', 0x0201); put(pic, 'AD1CON2', 0x0408); put(pic, 'AD1CON1', 0x80f4);
  const t0 = pic.cpu.cycles;
  while (!flag(pic, 'AD1')) pic.run(1);
  assert.ok(Math.abs(pic.cpu.cycles - t0 - 3 * (2 + 12) * 4) <= 3, `${pic.cpu.cycles - t0}`);
  assert.deepEqual([bufs(4), get(pic, 'AD1CON1') & 7], [[code(1), code(4), code(15), 0], 1], 'CLRASAM: no more');
  put(pic, 'AD1CON1', 0); clear(pic, 'AD1');
  put(pic, 'AD1CHS', 0x03050000); put(pic, 'AD1CON2', 0x0007); put(pic, 'AD1CON1', 0x80e4);
  assert.equal(get(pic, 'AD1CON2') & 0x80, 0);
  while (!flag(pic, 'AD1')) pic.run(1);
  assert.deepEqual([bufs(2), get(pic, 'AD1CON2') & 0x80], [[code(5), code(3)], 0x80]);
  clear(pic, 'AD1');
  while (!flag(pic, 'AD1')) pic.run(1);
  assert.deepEqual([bufs(2, 8), get(pic, 'AD1CON2') & 0x80], [[code(5), code(3)], 0]);
  put(pic, 'AD1CON1', 0); put(pic, 'AD1CHS', 0x00850000); put(pic, 'AD1CON2', 0); put(pic, 'AD1CON1', 0x80f4); pic.run(100);
  assert.equal(bufs(1)[0], code(4), 'AN5 less AN1');
  adc.setAnalog('RA10', 1.65); adc.setAnalog('RA9', 0.4125);
  put(pic, 'AD1CON1', 0); put(pic, 'AD1CHS', 0x00080000); put(pic, 'AD1CON2', 0x6000); put(pic, 'AD1CON1', 0x80f4); pic.run(100);
  assert.equal(bufs(1)[0], Math.round((0.825 - 0.4125) / (1.65 - 0.4125) * 1024), 'the external references');
});

test('#5506 the A/D converter started by Timer3 and by INT0; asleep; its clock too fast, said', () => {
  const pic = chip(), { adc } = pic;
  adc.setAnalog('RB0', 1.65);
  put(pic, 'AD1CON3', 1); put(pic, 'AD1CON1', 0x8044); put(pic, 'PR3', 499); put(pic, 'T3CON', 0x8000);
  pic.run(490);
  assert.deepEqual([flag(pic, 'AD1'), get(pic, 'AD1CON1') & 2], [0, 2]);
  pic.run(70);
  assert.deepEqual([flag(pic, 'AD1'), get(pic, 'ADC1BUF0')], [1, 512]);
  put(pic, 'AD1CON1', 0); clear(pic, 'AD1'); put(pic, 'INTCON', 1); put(pic, 'AD1CON1', 0x8024);
  pic.ports.setInput('RF6', 0); pic.run(100);
  assert.equal(flag(pic, 'AD1'), 0);
  pic.ports.setInput('RF6', 1); pic.run(60);
  assert.equal(flag(pic, 'AD1'), 1);
  assert.deepEqual(texts(pic.cpu), []);
  const fast = chip([], { config: { DEVCFG1: (CONFIG.DEVCFG1 & ~7) | 3, DEVCFG2: (CONFIG.DEVCFG2 & ~0x70077) | 0x51 } });
  put(fast, 'AD1CON1', 0x8000);
  assert.deepEqual(texts(fast.cpu), ["warning: the A/D converter's clock period (ADCS) is 25 ns: the data sheet asks for 65 ns at least"]);
});

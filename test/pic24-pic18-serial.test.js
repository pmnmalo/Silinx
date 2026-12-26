// The PIC18F452's peripherals that are the mid-range's (#5506, packages/silinx-pic24/src/pic16's usart.js, adc.js, mssp.js in
// the PIC18's mcu.js), by its own registers and data sheet (DS39564C sections 15.4, 16, 17): the A/D converter's channels,
// references, clocks and Sleep; the USART's rates, frames, FIFO and interrupt; the I2C master. The rest of each is in the
// PIC16's own tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcuWith, write, read, raised, texts, R } from './pic24-pic18-lib.mjs';

const US = 1e6;

test('#5506 the A/D converter: each channel\'s pin, 10 bits of the reference, either justification', () => {
  const pins = ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2'];
  pins.forEach((pin, channel) => {
    for (const right of [0, 0x80]) {
      const mcu = mcuWith();
      pins.forEach((p, i) => mcu.ports.setAnalog(p, (i + 1) * 0.5));
      write(mcu, 'ADCON1', right);
      write(mcu, 'ADCON0', 0x41 | (channel << 3));   // Fosc / 8
      mcu.runTo(20 * US);
      write(mcu, 'ADCON0', 0x45 | (channel << 3));
      mcu.runTo(60 * US);
      const [h, l] = [read(mcu, 'ADRESH'), read(mcu, 'ADRESL')], code = Math.floor((channel + 1) * 102.4);
      assert.equal(right ? (h << 8) | l : (h << 2) | (l >> 6), code, pin);
      assert.deepEqual([read(mcu, 'ADCON0') & 4, mcu.get('PIR1') & 0x40, texts(mcu.cpu)], [0, 0x40, []]);
    }
  });
});

test('#5506 the A/D converter\'s references by PCFG (register 17-2)', () => {
  const plus = [1, 3, 5, 8, 10, 11, 12, 13, 15], minus = [8, 11, 12, 13, 15];
  for (let pcfg = 0; pcfg < 16; pcfg++) {
    const mcu = mcuWith(), high = plus.includes(pcfg) ? 4 : 5, low = minus.includes(pcfg) ? 1 : 0;
    for (const [pin, v] of [['RA0', 2], ['RA2', 1], ['RA3', 4]]) mcu.ports.setAnalog(pin, v);
    write(mcu, 'ADCON1', 0x80 | pcfg);
    write(mcu, 'ADCON0', 0x41);
    mcu.runTo(20 * US);
    write(mcu, 'ADCON0', 0x45);
    mcu.runTo(60 * US);
    assert.equal((read(mcu, 'ADRESH') << 8) | read(mcu, 'ADRESL'), Math.floor((2 - low) / (high - low) * 1024), `PCFG ${pcfg}`);
  }
});

test('#5506 a conversion is 12 TAD on each clock, up to 40 MHz with the PLL; one too fast is said', () => {
  for (const [adcs2, adcs, divisor] of [[0, 0, 2], [0, 1, 8], [0, 2, 32], [0x40, 0, 4], [0x40, 1, 16], [0x40, 2, 64]]) for (const fosc of [1e6, 40e6]) {
    const mcu = mcuWith([], fosc > 1e6 ? { fosc: fosc / 4, bytes: { 1: 0x26 } } : { fosc }), at = raised(mcu, 'PIR1', 0x40);
    write(mcu, 'ADCON1', adcs2);
    write(mcu, 'ADCON0', 0x01 | (adcs << 6));
    mcu.cpu.run(400);
    write(mcu, 'ADCON0', 0x05 | (adcs << 6));
    mcu.cpu.run(200);
    assert.deepEqual(at, [400 + 3 * divisor], `Fosc / ${divisor}`);
    const tad = divisor * 1e6 / fosc;
    assert.deepEqual(texts(mcu.cpu), tad >= 1.6 ? [] : [`warning: the A/D converter's clock is too fast: TAD ${+tad.toFixed(2)} us (Fosc / ${divisor}), 1.6 us at least`]);
  }
});

test('#5506 a conversion on the RC clock ends in Sleep and wakes the device; on another it is stopped', () => {
  for (const [adcs, awake] of [[0xc0, true], [0x40, false]]) {
    const mcu = mcuWith({ 0: [...Array(20).fill(['NOP']), ['BSF', R.ADCON0 & 0xff, 2, 0], ['SLEEP'], ['SETF', 0x10], ['BRA', -1]] }, { bytes: { 1: 0x24 } });
    write(mcu, 'PIE1', 0x40);
    write(mcu, 'INTCON', 0x40);
    write(mcu, 'ADCON0', adcs | 1);
    mcu.runTo(200 * US);
    assert.deepEqual([mcu.cpu.mem[0x10] === 0xff, mcu.cpu.sleeping, texts(mcu.cpu)], [awake, !awake, []]);
  }
});

// ---- the USART
test('#5506 the USART\'s rates (section 16.1) and a frame on RC6, at 4 and 40 MHz', () => {
  for (const [fosc, bytes, brgh, spbrg] of [[4e6, undefined, 1, 25], [4e6, undefined, 0, 25], [10e6, { 1: 0x26 }, 1, 255], [10e6, { 1: 0x26 }, 0, 64]]) {
    const mcu = mcuWith([], { fosc, bytes }), edges = [], bit = (brgh ? 16 : 64) * (spbrg + 1) * 1e12 / (bytes ? 4 * fosc : fosc);
    write(mcu, 'SPBRG', spbrg);
    write(mcu, 'RCSTA', 0x80);
    write(mcu, 'TXSTA', 0x20 | (brgh << 2));
    mcu.ports.onChange((pin, v, t) => { if (pin === 'RC6') edges.push([v, t]); });
    write(mcu, 'TXREG', 0x55);   // (an edge each bit)
    mcu.runTo(12 * bit);
    assert.equal(edges.length, 10);
    edges.forEach(([v, t], i) => { assert.equal(v, i & 1); if (i) assert.ok(Math.abs(t - edges[i - 1][1] - bit) < 1, `${t - edges[i - 1][1]} ${bit}`); });
    assert.deepEqual(texts(mcu.cpu), []);
  }
});

test('#11031 regression: TXIF is valid from the second instruction after TXREG\'s write (section 16.2.1\'s note): the first reads the old 1; a word the shift register takes at once leaves it 1; TXEN cleared, 0 at once', () => {
  const PIR = R.PIR1 & 0xff, TX = R.TXREG & 0xff;
  // two words: the first to the shift register, the second waits; PIR1 read by the two instructions after each write
  const lines = [['MOVWF', TX], ['MOVFF', R.PIR1, 0x10], ['MOVFF', R.PIR1, 0x11],
    ['MOVWF', TX], ['BTFSC', PIR, 4], ['BSF', 0x20, 0], ['BTFSC', PIR, 4], ['BSF', 0x20, 1],
    ['BCF', R.TXSTA & 0xff, 5], ['BTFSC', PIR, 4], ['BSF', 0x20, 2], ['BRA', -1]];
  const mcu = mcuWith({ 0x200: lines }), { cpu } = mcu;
  write(mcu, 'SPBRG', 25); write(mcu, 'RCSTA', 0x80); write(mcu, 'TXSTA', 0x24);
  assert.equal(mcu.get('PIR1') & 0x10, 0x10, 'TXEN sets it');
  cpu.pc = 0x200; cpu.step();
  assert.equal(mcu.get('PIR1') & 0x10, 0x10, 'not cleared by the write itself');
  for (let i = 0; i < 14; i++) cpu.step();
  assert.deepEqual([cpu.mem[0x10] & 0x10, cpu.mem[0x11] & 0x10, cpu.mem[0x20] & 7, texts(cpu)], [0x10, 0x10, 1, []]);
});

test('#5506 a word on RC7: RCIF, its high-priority interrupt at 0x0008, RCREG', () => {
  const mcu = mcuWith({ 0x08: [['MOVFF', R.RCREG, 0x10], ['INCF', 0x11, 1, 0], ['RETFIE', 1]] }), BIT = 104;
  mcu.cpu.pc = 0x100;
  mcu.ports.setInput('RC7', 1);
  write(mcu, 'SPBRG', 25);
  write(mcu, 'TXSTA', 0x04);
  write(mcu, 'RCSTA', 0x90);
  write(mcu, 'RCON', 0x9c);
  write(mcu, 'IPR1', 0x20);
  write(mcu, 'PIE1', 0x20);
  write(mcu, 'INTCON', 0x80);
  [0, 1, 1, 0, 0, 1, 0, 1, 0, 1].forEach((v, i) => mcu.schedule(200 + i * BIT, () => mcu.ports.setInput('RC7', v)));   // 0x53
  mcu.cpu.run(200 + 11 * BIT);
  assert.deepEqual([mcu.cpu.mem[0x10], mcu.cpu.mem[0x11], mcu.get('PIR1') & 0x20, texts(mcu.cpu)], [0x53, 1, 0, []]);
});

test('#10948 MOVWF, CLRF and SETF on RCREG read it, as their Q cycles have it: the word is taken, and nothing written', () => {
  for (const name of ['MOVWF', 'CLRF', 'SETF']) {
    const mcu = mcuWith([[name, R.RCREG & 0xff]]);
    mcu.cpu.pc = 0x100;
    mcu.ports.setInput('RC7', 1);
    write(mcu, 'SPBRG', 25);
    write(mcu, 'TXSTA', 0x04);
    write(mcu, 'RCSTA', 0x90);
    [0, 1, 1, 0, 0, 1, 0, 1, 0, 1].forEach((v, i) => mcu.schedule(200 + i * 104, () => mcu.ports.setInput('RC7', v)));   // 0x53
    mcu.cpu.run(200 + 11 * 104);
    assert.equal(mcu.get('PIR1') & 0x20, 0x20);
    mcu.cpu.pc = 0;
    mcu.cpu.step();
    assert.deepEqual([mcu.get('PIR1') & 0x20, read(mcu, 'RCREG'), texts(mcu.cpu)], [0, 0x53, []], name);
  }
});

// ---- the MSSP
test('#5506 the I2C master: a start and an address on RC3 and RC4, no acknowledge; the other modes said', () => {
  const mcu = mcuWith(), bits = [];
  mcu.ports.pullUp(['RC3', 'RC4']);
  mcu.ports.onLevel('RC3', (v) => { if (v) bits.push([mcu.ports.level('RC4'), mcu.cpu.now]); });
  write(mcu, 'SSPADD', 9);
  write(mcu, 'SSPCON1', 0x28);
  write(mcu, 'SSPCON2', 1);
  mcu.cpu.run(50);
  assert.deepEqual([mcu.get('PIR1') & 8, read(mcu, 'SSPCON2') & 1, mcu.ports.level('RC4')], [8, 0, 0]);
  bits.length = 0;
  write(mcu, 'SSPBUF', 0xa6);
  mcu.cpu.run(150);
  assert.deepEqual(bits.map(([v]) => v), [1, 0, 1, 0, 0, 1, 1, 0, 1]);
  bits.slice(1).forEach(([, t], i) => assert.equal(t - bits[i][1], 10));
  assert.equal(read(mcu, 'SSPCON2') & 0x40, 0x40);
  assert.deepEqual(texts(mcu.cpu), []);
  const spi = mcuWith();
  write(spi, 'SSPCON1', 0x20);
  assert.deepEqual(texts(spi.cpu), ['warning: the MSSP as SPI (SSPM 0000) is not emulated: RC3, RC4 and RC5 stay ports']);
});

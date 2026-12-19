// The STM32's SPI1 in the Cortex-M emulator (#9039, phase 1; packages/silinx-cortexm/src/stm32-spi.js): programs in
// register-level C (Silinx's headers, built by @silinx/clang-arm) as masters, a peripheral modelled here (a shift
// register answering its bytes, its MISO changed on the edges that do not sample), the pins' waveforms decoded by the
// bench's SPI decoder (core/bench-decode.js decodeSpi, written from the SPI's modes, not from the emulator) and checked
// against RM0008's and RM0368's SPI: SCK at PCLK / 2^(BR+1), each mode's edges, MSB or LSB first, 16-bit frames, frames
// back to back with no gap, the bytes the program read; the Blue Pill's SPI1 remapped to PB3-PB5; NSS driven by SSOE; a
// mode fault (SSI low, the NSS pin low), an overrun; what is not modelled, said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC } from './stm32-lib.mjs';
import { decodeSpi } from '../core/bench-decode.js';

// the Nucleo's SPI1 on PA5 (SCK), PA6 (MISO), PA7 (MOSI), AF5; its PCLK2 the HSI's 16 MHz
const F4_PINS = `  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB2ENR |= RCC_APB2ENR_SPI1EN;
  GPIOA->MODER = (GPIOA->MODER & ~(0x3FUL << 10)) | (0x2AUL << 10);
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~(0xFFFUL << 20)) | (0x555UL << 20);`;
// the Blue Pill's on PA5 and PA7 (AF push-pull), PA6 a floating input; its PCLK2 the HSI's 8 MHz
const F1_PINS = `  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_SPI1EN;
  GPIOA->CRL = (GPIOA->CRL & ~(0xFFFUL << 20)) | (0xB4BUL << 20);`;
// the same remapped (AFIO's SPI1_REMAP) to PB3 (SCK), PB4 (MISO), PB5 (MOSI), the JTAG port's PB3 and PB4 freed
const F1_REMAP = `  RCC->APB2ENR |= RCC_APB2ENR_IOPBEN | RCC_APB2ENR_AFIOEN | RCC_APB2ENR_SPI1EN;
  AFIO->MAPR = AFIO_MAPR_SWJ_CFG_JTAGDISABLE | AFIO_MAPR_SPI1_REMAP;
  GPIOB->CRL = (GPIOB->CRL & ~(0xFFFUL << 12)) | (0xB4BUL << 12);`;

/** A master's program: SPI1 set up (`pins`, CR1's `cr1`), `bytes` exchanged one by one, those read kept in got[]. */
const MASTER = (pins, cr1, bytes, { wide = false } = {}) => `#include "stm32.h"
volatile uint32_t got[${bytes.length}];
static uint32_t xfer(uint32_t b) {
  while (!(SPI1->SR & SPI_SR_TXE)) { }
  SPI1->DR = b;
  while (!(SPI1->SR & SPI_SR_RXNE)) { }
  return SPI1->DR;
}
int main(void) {
${pins}
  SPI1->CR1 = SPI_CR1_MSTR | SPI_CR1_SSM | SPI_CR1_SSI | ${cr1}${wide ? ' | SPI_CR1_DFF' : ''};
  SPI1->CR1 |= SPI_CR1_SPE;
  static const uint32_t out[] = { ${bytes.join(', ')} };
  for (int i = 0; i < ${bytes.length}; i++) got[i] = xfer(out[i]);
  __BKPT();
  return 0;
}
`;

/**
 * The program run to `until` (ps) in steps of `step` with a peripheral on its pins: a shift register of `bits` bits
 * answering `reply` (each word MSB first) in SPI `mode`, its next bit put on MISO at each edge of SCK that does not
 * sample (its first one before the first edge with CPHA 0). The part, and its SCK's, MOSI's and MISO's changes in ps
 * ([t, level, …], the decoder's).
 */
function withPeripheral(soc, { sck, mosi, miso, mode = 0, reply = [], bits = 8, until = 200e6, step = 20e3 }) {
  const cpol = mode >> 1, cpha = mode & 1, stream = reply.flatMap((w) => Array.from({ length: bits }, (_, i) => (w >> (bits - 1 - i)) & 1));
  let k = 0, last = cpol, seen = 0;
  const lines = { [sck]: [0, cpol], [mosi]: [0, 0], [miso]: [0, 0] };
  const put = () => { const b = stream[k] ?? 0; soc.setInput(miso, b); lines[miso].push(soc.time, b); };
  if (!cpha) { put(); k++; }
  for (let t = step; t <= until; t += step) {
    soc.runTo(t);
    for (; seen < soc.changes.length; seen++) {
      const [pin, v, us] = soc.changes[seen];
      // (released, before SPE: SCK held at its rest level, as a pull to CPOL holds it on a board)
      const level = v ?? (pin === sck ? cpol : 0);
      if ((pin === sck || pin === mosi) && lines[pin].at(-1) !== level) lines[pin].push(us * 1e6, level);
      if (pin !== sck || v == null || v === last) continue;
      last = v;
      // (CPHA 0: a bit out on each trailing edge; CPHA 1: on each leading one)
      if ((v !== cpol) === !!cpha) { put(); k++; }
    }
  }
  return lines;
}

const words = (soc, n) => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym('got') + 4 * i, 4));
const hex = (a) => a.map((x) => x.toString(16).padStart(2, '0')).join(' ');

test('#9039 the Nucleo\'s SPI1 in mode 0 at 1 MHz (16 MHz / 16, BR 3): MOSI\'s bytes, the peripheral\'s answers read by the program, SCK\'s rate', async () => {
  const soc = await runC('stm32f401re', MASTER(F4_PINS, 'SPI_CR1_BR_0 | SPI_CR1_BR_1', [0x41, 0x42, 0xa5, 0x00]));
  const lines = withPeripheral(soc, { sck: 'PA5', mosi: 'PA7', miso: 'PA6', reply: [0x3c, 0x81, 0xff, 0x5a] });
  const d = decodeSpi({ sck: lines.PA5, mosi: lines.PA7, miso: lines.PA6 }, { mode: 0 });
  assert.equal(hex(d.transfers.map((x) => x.mosi)), '41 42 a5 00');
  assert.equal(hex(d.transfers.map((x) => x.miso)), '3c 81 ff 5a');
  assert.equal(hex(words(soc, 4)), '3c 81 ff 5a', 'what the program read');
  assert.equal(d.hz, 1e6);
  assert.equal(soc.cpu.log.length, 0, soc.cpu.log.map((m) => m.message).join('\n'));
});

test('#9039 each SPI mode (CPOL, CPHA) at 4 MHz (BR 1), MSB and LSB first: the bytes both ways, decoded in that mode', async () => {
  for (const mode of [0, 1, 2, 3]) {
    for (const lsb of [false, true]) {
      const cr1 = `SPI_CR1_BR_0${mode & 1 ? ' | SPI_CR1_CPHA' : ''}${mode & 2 ? ' | SPI_CR1_CPOL' : ''}${lsb ? ' | SPI_CR1_LSBFIRST' : ''}`;
      const soc = await runC('stm32f401re', MASTER(F4_PINS, cr1, [0x96, 0x01]));
      // (the peripheral's words MSB first on its wire: LSB first, the program reads them reversed)
      const lines = withPeripheral(soc, { sck: 'PA5', mosi: 'PA7', miso: 'PA6', mode, reply: [0xc3, 0x80], until: 60e6, step: 5e3 });
      const d = decodeSpi({ sck: lines.PA5, mosi: lines.PA7, miso: lines.PA6 }, { mode, lsbFirst: lsb });
      const rev = (b) => parseInt(b.toString(2).padStart(8, '0').split('').reverse().join(''), 2);
      assert.equal(hex(d.transfers.map((x) => x.mosi)), '96 01', `mode ${mode}${lsb ? ' LSB first' : ''}`);
      assert.equal(hex(d.transfers.map((x) => x.miso)), lsb ? hex([rev(0xc3), rev(0x80)]) : 'c3 80', `mode ${mode}`);
      assert.equal(hex(words(soc, 2)), lsb ? hex([rev(0xc3), rev(0x80)]) : 'c3 80', `mode ${mode}: read`);
      assert.equal(d.hz, 4e6, `mode ${mode}`);
      assert.equal(lines.PA5[1], mode >> 1, 'SCK at rest at CPOL');
    }
  }
});

test('#9039 16-bit frames (DFF): a word\'s 16 cycles MSB first, the peripheral\'s word read back', async () => {
  const soc = await runC('stm32f401re', MASTER(F4_PINS, 'SPI_CR1_BR_0 | SPI_CR1_BR_1', [0x1234, 0xbeef], { wide: true }));
  const lines = withPeripheral(soc, { sck: 'PA5', mosi: 'PA7', miso: 'PA6', bits: 16, reply: [0xcafe, 0x0f0f] });
  const d = decodeSpi({ sck: lines.PA5, mosi: lines.PA7, miso: lines.PA6 });
  assert.equal(hex(d.transfers.map((x) => x.mosi)), '12 34 be ef');
  assert.equal(hex(d.transfers.map((x) => x.miso)), 'ca fe 0f 0f');
  assert.deepEqual(words(soc, 2), [0xcafe, 0x0f0f]);
});

test('#9039 frames written while one is shifted follow it with no gap: SCK\'s edges every half cycle across them; BSY while it shifts', async () => {
  const soc = await runC('stm32f401re', `#include "stm32.h"
volatile uint32_t busy;
int main(void) {
${F4_PINS}
  SPI1->CR1 = SPI_CR1_MSTR | SPI_CR1_SSM | SPI_CR1_SSI | SPI_CR1_BR_0 | SPI_CR1_BR_1 | SPI_CR1_SPE;
  for (int i = 0; i < 3; i++) { while (!(SPI1->SR & SPI_SR_TXE)) { } SPI1->DR = 0x55 + i; }
  busy = SPI1->SR & SPI_SR_BSY;
  while (SPI1->SR & SPI_SR_BSY) { }
  __BKPT();
  return 0;
}
`);
  soc.runTo(100e6);
  const sck = soc.changes.filter(([p]) => p === 'PA5').map(([, , t]) => t).slice(1);
  assert.equal(sck.length, 48, 'three frames\' 8 cycles');
  const gaps = new Set(sck.slice(1).map((t, i) => Math.round((t - sck[i]) * 1000)));
  assert.deepEqual([...gaps], [500], 'every edge half a microsecond after the last');
  assert.ok(soc.word('busy'));
});

test('#9039 the Blue Pill\'s SPI1 on PA5-PA7 at 1 MHz (8 MHz / 8), and remapped to PB3-PB5 with the JTAG port\'s pins freed', async () => {
  for (const [pins, sck, miso, mosi] of [[F1_PINS, 'PA5', 'PA6', 'PA7'], [F1_REMAP, 'PB3', 'PB4', 'PB5']]) {
    const soc = await runC('stm32f103c8', MASTER(pins, 'SPI_CR1_BR_1', [0x7e, 0x18]));
    const lines = withPeripheral(soc, { sck, mosi, miso, reply: [0xe7, 0x42] });
    const d = decodeSpi({ sck: lines[sck], mosi: lines[mosi], miso: lines[miso] });
    assert.equal(hex(d.transfers.map((x) => [x.mosi, x.miso]).flat()), '7e e7 18 42', sck);
    assert.equal(hex(words(soc, 2)), 'e7 42', sck);
    assert.equal(d.hz, 1e6, sck);
    assert.equal(soc.cpu.log.length, 0, soc.cpu.log.map((m) => m.message).join('\n'));
  }
});

test('#9039 NSS: driven low by SSOE while the SPI is an enabled master; a mode fault from SSI low or from the NSS pin pulled low, SPE and MSTR cleared, said', async () => {
  const prog = (cr1, cr2, after = '') => `#include "stm32.h"
volatile uint32_t sr, cr1;
int main(void) {
${F4_PINS}
  GPIOA->MODER = (GPIOA->MODER & ~(3UL << 8)) | (2UL << 8);   /* PA4: AF5, SPI1's NSS */
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~(0xFUL << 16)) | (5UL << 16);
  SPI1->CR2 = ${cr2};
  SPI1->CR1 = SPI_CR1_MSTR | ${cr1};
  SPI1->CR1 |= SPI_CR1_SPE;
  ${after}
  for (volatile int i = 0; i < 2000; i++) { }
  sr = SPI1->SR; cr1 = SPI1->CR1;
  __BKPT();
  return 0;
}
`;
  const ssoe = await runC('stm32f401re', prog('0', 'SPI_CR2_SSOE'));
  ssoe.runTo(2e9);
  assert.equal(ssoe.pinLevel('PA4'), 0, 'NSS low');
  assert.equal(ssoe.word('sr') & 0x20, 0);
  const ssi = await runC('stm32f401re', prog('SPI_CR1_SSM', '0'));
  ssi.runTo(2e9);
  assert.equal(ssi.word('sr') & 0x20, 0x20, 'MODF');
  assert.equal(ssi.word('cr1') & 0x44, 0, 'SPE and MSTR cleared');
  assert.deepEqual(ssi.cpu.log.map((m) => m.message), ['SPI1: a master whose NSS is low (CR1\'s SSM and SSI, or its NSS pin): a mode fault (MODF), SPE and MSTR cleared']);
  const pin = await runC('stm32f401re', prog('0', '0'));
  pin.setInput('PA4', 1);
  pin.runTo(50e6);
  assert.equal(pin.bus.read(0x40013000, 4) & 0x44, 0x44, 'an enabled master while NSS is high');
  pin.setInput('PA4', 0);
  assert.equal(pin.bus.read(0x40013008, 4) & 0x20, 0x20, 'MODF when NSS falls');
  assert.equal(pin.bus.read(0x40013000, 4) & 0x44, 0);
});

test('#9039 an overrun: a frame received while the last is unread (OVR), the first kept; cleared by DR then SR read; the SPI off, a frame lost, said', async () => {
  const soc = await runC('stm32f401re', `#include "stm32.h"
volatile uint32_t sr1, dr, sr2, sr3;
int main(void) {
${F4_PINS}
  SPI1->DR = 0x11;
  SPI1->CR1 = SPI_CR1_MSTR | SPI_CR1_SSM | SPI_CR1_SSI | SPI_CR1_SPE;
  SPI1->DR = 0x01;
  while (!(SPI1->SR & SPI_SR_TXE)) { }
  SPI1->DR = 0x02;
  while (SPI1->SR & SPI_SR_BSY) { }
  sr1 = SPI1->SR; dr = SPI1->DR; sr2 = SPI1->SR; sr3 = SPI1->SR;
  __BKPT();
  return 0;
}
`);
  soc.setInput('PA6', 1);
  soc.runTo(100e6);
  assert.equal(soc.word('sr1') & 0x41, 0x41, 'OVR and RXNE');
  assert.equal(soc.word('dr'), 0xff);
  assert.equal(soc.word('sr2') & 0x40, 0, 'OVR cleared by DR read then SR');
  assert.deepEqual(soc.cpu.log.map((m) => m.message), ['SPI1: DR written with the SPI off (CR1\'s SPE): the frame is lost']);
});

test('#9039 the slave mode, the CRC and the receive-only mode are not modelled: said once each; SCK and MOSI released while the SPI is off', async () => {
  const soc = await runC('stm32f401re', `#include "stm32.h"
int main(void) {
${F4_PINS}
  SPI1->CR1 = SPI_CR1_SPE;
  SPI1->CR1 = SPI_CR1_SPE | SPI_CR1_MSTR | SPI_CR1_SSM | SPI_CR1_SSI | SPI_CR1_CRCEN | SPI_CR1_RXONLY;
  SPI1->CR1 = 0;
  __BKPT();
  return 0;
}
`);
  soc.runTo(50e6);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), [
    'SPI1: the slave mode (SPE with MSTR clear) is not modelled: it shifts nothing',
    'SPI1: the CRC (CR1\'s CRCEN) is not modelled',
    'SPI1: the bidirectional and receive-only modes (CR1\'s BIDIMODE, RXONLY) are not modelled',
  ]);
  assert.equal(soc.pinLevel('PA5'), null, 'SCK released');
  assert.equal(soc.pinLevel('PA7'), null, 'MOSI released');
});

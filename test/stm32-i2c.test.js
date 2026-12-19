// The STM32's I2C1 in the Cortex-M emulator (#9039, phase 2; packages/silinx-cortexm/src/stm32-i2c.js): programs in
// register-level C (Silinx's headers, built by @silinx/clang-arm) as masters, written as ST's reference manuals sequence
// them (a write; reads of one byte, of two with POS, of several with BTF), a peripheral modelled here (a memory at 0x50
// whose first byte written is its pointer, an open-drain end of SCL and SDA, holding SCL low after its address), the
// bus's lines (both ends' wired AND) decoded by the bench's I²C decoder (core/bench-decode.js decodeI2c, written from the
// bus's rules, not from the emulator) and checked against RM0008's and RM0368's I²C: SCL at CCR's rate in standard and
// fast mode, START, the address and its ACK, each byte's ACK or NACK, a repeated START, STOP; the bytes the program
// read; an address no one acknowledges (AF); the Blue Pill's I2C1 remapped to PB8 and PB9; the clock stretching heard;
// open drain: the part's 0 and the peripheral's released line no short circuit; what is not modelled, said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC } from './stm32-lib.mjs';
import { decodeI2c } from '../core/bench-decode.js';

// the Nucleo's I2C1 on PB8 (SCL), PB9 (SDA): AF4, open drain; its PCLK1 the HSI's 16 MHz
const F4_PINS = `  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOBEN;
  RCC->APB1ENR |= RCC_APB1ENR_I2C1EN;
  GPIOB->MODER = (GPIOB->MODER & ~(0xFUL << 16)) | (0xAUL << 16);
  GPIOB->OTYPER |= (3UL << 8);
  GPIOB->AFR[1] = (GPIOB->AFR[1] & ~0xFFUL) | 0x44UL;
  I2C1->CR2 = 16;`;
// the Blue Pill's on PB6 and PB7 (AF open drain, 0xF), or remapped to PB8 and PB9; its PCLK1 the HSI's 8 MHz
const F1_PINS = `  RCC->APB2ENR |= RCC_APB2ENR_IOPBEN;
  RCC->APB1ENR |= RCC_APB1ENR_I2C1EN;
  GPIOB->CRL = (GPIOB->CRL & ~(0xFFUL << 24)) | (0xFFUL << 24);
  I2C1->CR2 = 8;`;
const F1_REMAP = `  RCC->APB2ENR |= RCC_APB2ENR_IOPBEN | RCC_APB2ENR_AFIOEN;
  RCC->APB1ENR |= RCC_APB1ENR_I2C1EN;
  AFIO->MAPR |= AFIO_MAPR_I2C1_REMAP;
  GPIOB->CRH = (GPIOB->CRH & ~0xFFUL) | 0xFFUL;
  I2C1->CR2 = 8;`;

/** A master's program: I2C1 set up (`pins`, CCR `ccr`), then `body` (its helpers: wr, rd1, rd2, rdn), got[] the bytes
 *  read, ok its results. */
const MASTER = (pins, ccr, body) => `#include "stm32.h"
volatile uint32_t got[8], ok[4];
static void start(void) { I2C1->CR1 |= I2C_CR1_START; while (!(I2C1->SR1 & I2C_SR1_SB)) { } }
static int addr(uint32_t a) {
  I2C1->DR = a;
  while (!(I2C1->SR1 & (I2C_SR1_ADDR | I2C_SR1_AF))) { }
  if (I2C1->SR1 & I2C_SR1_AF) { I2C1->SR1 &= ~I2C_SR1_AF; I2C1->CR1 |= I2C_CR1_STOP; return 0; }
  return 1;
}
static void clear(void) { (void) I2C1->SR1; (void) I2C1->SR2; }
/* a write: its pointer, then n bytes; STOP after the last's BTF */
static int wr(uint32_t a, uint32_t ptr, const uint8_t *b, int n) {
  start();
  if (!addr(a << 1)) return 0;
  clear();
  I2C1->DR = ptr;
  for (int i = 0; i < n; i++) { while (!(I2C1->SR1 & I2C_SR1_TXE)) { } I2C1->DR = b[i]; }
  while (!(I2C1->SR1 & I2C_SR1_BTF)) { }
  I2C1->CR1 |= I2C_CR1_STOP;
  return 1;
}
/* the pointer written, then a repeated START */
static int at(uint32_t a, uint32_t ptr) {
  start();
  if (!addr(a << 1)) return 0;
  clear();
  I2C1->DR = ptr;
  while (!(I2C1->SR1 & I2C_SR1_BTF)) { }
  start();
  return addr((a << 1) | 1);
}
/* one byte: ACK cleared before ADDR, STOP after */
__attribute__((unused)) static void rd1(uint32_t a, uint32_t ptr, volatile uint32_t *out) {
  if (!at(a, ptr)) return;
  I2C1->CR1 &= ~I2C_CR1_ACK;
  clear();
  I2C1->CR1 |= I2C_CR1_STOP;
  while (!(I2C1->SR1 & I2C_SR1_RXNE)) { }
  out[0] = I2C1->DR;
}
/* two: POS and ACK, ACK cleared after ADDR, STOP at BTF */
__attribute__((unused)) static void rd2(uint32_t a, uint32_t ptr, volatile uint32_t *out) {
  I2C1->CR1 |= I2C_CR1_POS | I2C_CR1_ACK;
  if (!at(a, ptr)) return;
  clear();
  I2C1->CR1 &= ~I2C_CR1_ACK;
  while (!(I2C1->SR1 & I2C_SR1_BTF)) { }
  I2C1->CR1 |= I2C_CR1_STOP;
  out[0] = I2C1->DR; out[1] = I2C1->DR;
  I2C1->CR1 &= ~I2C_CR1_POS;
}
/* n > 2: RXNE each, the last three by BTF (ACK cleared, STOP) */
__attribute__((unused)) static void rdn(uint32_t a, uint32_t ptr, volatile uint32_t *out, int n) {
  I2C1->CR1 |= I2C_CR1_ACK;
  if (!at(a, ptr)) return;
  clear();
  int i = 0;
  for (; i < n - 3; i++) { while (!(I2C1->SR1 & I2C_SR1_RXNE)) { } out[i] = I2C1->DR; }
  while (!(I2C1->SR1 & I2C_SR1_BTF)) { }
  I2C1->CR1 &= ~I2C_CR1_ACK;
  out[i++] = I2C1->DR;
  I2C1->CR1 |= I2C_CR1_STOP;
  out[i++] = I2C1->DR;
  while (!(I2C1->SR1 & I2C_SR1_RXNE)) { }
  out[i] = I2C1->DR;
}
static void idle(void) { while (I2C1->SR2 & I2C_SR2_BUSY) { } }
int main(void) {
${pins}
  I2C1->CCR = ${ccr};
  I2C1->TRISE = 17;
  I2C1->CR1 = I2C_CR1_PE;
${body}
  __BKPT();
  return 0;
}
`;

/**
 * The program run to `until` (ps) in steps of `step`, a memory at `address` on its SCL and SDA (an open-drain end: it
 * pulls a line low or releases it, the cable's pull-up its 1): its first byte written its pointer, each next one
 * written there, a read sending from there; SCL held low `stretch` ps after its address's ACK. The part, the memory, the
 * bus's levels ([t, level, …] in ps, the decoder's) and the longest time the part held SCL low against nothing.
 */
function withMemory(soc, { scl, sda, address = 0x50, mem = new Uint8Array(256), until = 3e9, step = 50e3, stretch = 0 }) {
  const me = { scl: null, sda: null }, lines = { scl: [0, 1], sda: [0, 1] };
  const own = (pin) => soc.pins.get(pin)?.driven ?? null;
  const bus = (pin, mine) => (own(pin) === 0 || mine === 0 ? 0 : 1);
  const drive = (line, v) => { me[line] = v; soc.setInput(line === 'scl' ? scl : sda, v === 0 ? 0 : 1); };
  let c = 1, d = 1, st = 'idle', bits = 0, byte = 0, ptr = 0, first = true, reading = false, holdUntil = null;
  const put = () => drive('sda', (mem[ptr] >> (7 - bits)) & 1 ? null : 0);
  for (let t = step; t <= until; t += step) {
    soc.runTo(t);
    if (holdUntil != null && t >= holdUntil) { holdUntil = null; drive('scl', null); }
    const nc = bus(scl, me.scl), nd = bus(sda, me.sda);
    if (nd !== d && c === 1 && nc === 1) {
      // (START: SDA falling while SCL is high; STOP: rising)
      if (nd === 0) { st = 'addr'; bits = 0; byte = 0; } else { st = 'idle'; drive('sda', null); }
    } else if (nc !== c) {
      if (nc === 1) {
        if (st === 'addr' || st === 'write') { byte = (byte << 1) | nd; bits++; }
        if (st === 'ackin') st = nd === 0 ? 'more' : 'done';
      } else {
        if ((st === 'addr' || st === 'write') && bits === 8) {
          const hit = st === 'write' || byte >> 1 === address;
          if (st === 'addr') { reading = !!(byte & 1); first = !reading; }
          else if (first) { ptr = byte; first = false; } else mem[ptr++ & 255] = byte;
          if (hit) { drive('sda', 0); st = st === 'addr' ? 'ackaddr' : 'ackdata'; } else st = 'idle';
        } else if (st === 'ackaddr' || st === 'ackdata') {
          drive('sda', null);
          if (st === 'ackaddr' && stretch) { drive('scl', 0); holdUntil = t + stretch; }
          bits = 0; byte = 0;
          st = st === 'ackaddr' && reading ? 'send' : 'write';
          if (st === 'send') put();
        } else if (st === 'send') {
          bits++;
          if (bits === 8) { drive('sda', null); st = 'ackin'; ptr = (ptr + 1) & 255; } else put();
        } else if (st === 'more') { bits = 0; st = 'send'; put(); } else if (st === 'done') st = 'idle';
      }
    }
    if (nc !== c) lines.scl.push(t, nc);
    if (nd !== d) lines.sda.push(t, nd);
    c = nc; d = nd;
  }
  return { mem, lines };
}

const words = (soc, n, name = 'got') => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym(name) + 4 * i, 4));
const said = (d) => d.transfers.map((x) => `${x.read ? 'R' : 'W'} ${x.addr.toString(16)}${x.ack ? '' : ' NACK'}: ${x.data.map((b) => b.byte.toString(16).padStart(2, '0') + (b.ack ? '' : '!')).join(' ')}`);
const MEM = () => Uint8Array.from({ length: 256 }, (_, i) => (i * 7 + 3) & 255);

test('#9039 the Nucleo\'s I2C1 at 100 kHz (CCR 80 at 16 MHz): a write, reads of 1, 2 and 5 bytes with a repeated START; the bytes decoded, the memory written, the program\'s', async () => {
  const soc = await runC('stm32f401re', MASTER(F4_PINS, 80, `  static const uint8_t w[] = { 0xde, 0xad, 0xbe };
  ok[0] = wr(0x50, 0x10, w, 3); idle();
  rd1(0x50, 0x11, &got[0]); idle();
  rd2(0x50, 0x10, &got[1]); idle();
  rdn(0x50, 0x20, &got[3], 5); idle();`));
  const { mem, lines } = withMemory(soc, { scl: 'PB8', sda: 'PB9', mem: MEM() });
  const d = decodeI2c(lines);
  assert.deepEqual(said(d), ['W 50: 10 de ad be', 'W 50: 11', 'R 50: ad!', 'W 50: 10', 'R 50: de ad!', 'W 50: 20', 'R 50: e3 ea f1 f8 ff!']);
  assert.deepEqual([...mem.slice(0x10, 0x13)], [0xde, 0xad, 0xbe]);
  assert.deepEqual(words(soc, 8), [0xad, 0xde, 0xad, 0xe3, 0xea, 0xf1, 0xf8, 0xff]);
  assert.equal(soc.word('ok'), 1);
  assert.ok(Math.abs(d.hz - 100000) <= 1010, `SCL at ${d.hz} Hz (its edges seen at the steps' 50 ns)`);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

// the part's own SCL drives (its changes, exact): each high phase's and low phase's length (µs) while a byte is sent
const phases = (soc, pin) => {
  const ch = soc.changes.filter(([p]) => p === pin).map(([, v, t]) => [v, t]), hi = [], lo = [];
  for (let i = 1; i < ch.length; i++) (ch[i - 1][0] === 0 ? lo : hi).push(Math.round((ch[i][1] - ch[i - 1][1]) * 1000) / 1000);
  return { hi, lo };
};

test('#9039 fast mode (F/S, DUTY 0: low 2·CCR, high CCR; CCR 14 at 16 MHz): its phases; the memory holding SCL low 20 µs after its address heard, the high phase counted from its release', async () => {
  const soc = await runC('stm32f401re', MASTER(F4_PINS, 'I2C_CCR_FS | 14', `  static const uint8_t w[] = { 0x5a };
  ok[0] = wr(0x50, 0x40, w, 1); idle();
  rd1(0x50, 0x40, &got[0]); idle();`));
  const { lines } = withMemory(soc, { scl: 'PB8', sda: 'PB9', stretch: 20e6, step: 20e3 });
  assert.deepEqual(said(decodeI2c(lines)), ['W 50: 40 5a', 'W 50: 40', 'R 50: 5a!']);
  assert.equal(words(soc, 1)[0], 0x5a);
  // (its high phases CCR's, 0.875 µs, but those of a repeated START and those it waited for the memory's release)
  const { hi, lo } = phases(soc, 'PB8');
  assert.ok(hi.filter((h) => h === 0.875).length >= 6 * 9, hi.join(' '));
  assert.ok(lo.filter((l) => l === 1.75).length >= 4 * 9, lo.join(' '));
  // (on the bus: SCL held low 20 µs by the memory, then high a full CCR from its release)
  const bus = []; for (let i = 1; i < lines.scl.length / 2; i++) bus.push([lines.scl[2 * i + 1], (lines.scl[2 * i] - lines.scl[2 * i - 2]) / 1e6]);
  const k = bus.findIndex(([v, us], i) => v === 1 && us >= 20 && i + 1 < bus.length);
  assert.ok(k > 0, 'SCL held low 20 µs by the memory');
  assert.ok(Math.abs(bus[k + 1][1] - 0.875) <= 0.02, `then high ${bus[k + 1][1]} µs`);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9039 the Blue Pill\'s I2C1 on PB6 and PB7 at 100 kHz (CCR 40 at 8 MHz), and remapped to PB8 and PB9: a write and a read', async () => {
  for (const [pins, scl, sda] of [[F1_PINS, 'PB6', 'PB7'], [F1_REMAP, 'PB8', 'PB9']]) {
    const soc = await runC('stm32f103c8', MASTER(pins, 40, `  static const uint8_t w[] = { 0x12, 0x34 };
  ok[0] = wr(0x50, 0x80, w, 2); idle();
  rd2(0x50, 0x80, &got[0]); idle();`));
    const { lines } = withMemory(soc, { scl, sda });
    assert.deepEqual(said(decodeI2c(lines)), ['W 50: 80 12 34', 'W 50: 80', 'R 50: 12 34!'], scl);
    assert.deepEqual(words(soc, 2), [0x12, 0x34], scl);
    assert.deepEqual(phases(soc, scl).hi.filter((h) => h !== 5).length < 4, true, `${scl}: its high phases 5 µs`);
    assert.deepEqual(soc.cpu.log.map((m) => m.message), [], scl);
  }
});

test('#9039 an address no one acknowledges: AF, the program\'s STOP; arbitration lost to another master pulling SDA low (ARLO, said); the event interrupt at SB', async () => {
  const soc = await runC('stm32f401re', MASTER(F4_PINS, 80, `  static const uint8_t w[] = { 1 };
  ok[0] = wr(0x51, 0, w, 1); idle();
  ok[1] = I2C1->SR2 & I2C_SR2_MSL;`));
  const { lines } = withMemory(soc, { scl: 'PB8', sda: 'PB9', until: 500e6 });
  assert.deepEqual(said(decodeI2c(lines)), ['W 51 NACK: ']);
  assert.deepEqual(words(soc, 2, 'ok'), [0, 0], 'refused; the bus left');
  // (arbitration: SDA held low from outside once the START is made, the address's first bit a 1)
  const arb = await runC('stm32f401re', `#include "stm32.h"
volatile uint32_t sr1, sr2, events;
void I2C1_EV_IRQHandler(void) { events++; I2C1->CR2 &= ~I2C_CR2_ITEVTEN; }
int main(void) {
${F4_PINS}
  I2C1->CCR = 80;
  I2C1->CR1 = I2C_CR1_PE;
  I2C1->CR2 |= I2C_CR2_ITEVTEN;
  NVIC_EnableIRQ(I2C1_EV_IRQn);
  I2C1->CR1 |= I2C_CR1_START;
  while (!(I2C1->SR1 & I2C_SR1_SB)) { }
  I2C1->DR = 0xA0;
  while (!(I2C1->SR1 & (I2C_SR1_ADDR | I2C_SR1_AF | I2C_SR1_ARLO))) { }
  sr1 = I2C1->SR1; sr2 = I2C1->SR2;
  __BKPT();
  return 0;
}
`);
  arb.setInput('PB8', 1);
  arb.setInput('PB9', 1);
  for (let t = 1e6; t <= 200e6; t += 1e6) { arb.runTo(t); if (arb.pins.get('PB9').driven === 0) arb.setInput('PB9', 0); }
  assert.equal(arb.word('sr1') & 0x200, 0x200, 'ARLO');
  assert.equal(arb.word('sr2') & 1, 0, 'MSL cleared');
  assert.equal(arb.word('events'), 1, 'the event interrupt at SB');
  assert.deepEqual(arb.cpu.log.map((m) => m.message), ['I2C1: arbitration lost (ARLO): a 1 it sent read back as 0, another master\'s']);
  assert.deepEqual([arb.pinLevel('PB8'), arb.pins.get('PB9').driven], [1, null], 'its lines released');
});

test('#9039 SMBus, PEC and DMA are not modelled: said once each; the lines released while PE is clear', async () => {
  const soc = await runC('stm32f401re', `#include "stm32.h"
int main(void) {
${F4_PINS}
  I2C1->CR1 = I2C_CR1_PE | I2C_CR1_SMBUS;
  I2C1->CR2 |= I2C_CR2_DMAEN;
  I2C1->CR1 = 0;
  __BKPT();
  return 0;
}
`);
  soc.runTo(50e6);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), ['I2C1: SMBus and PEC (CR1\'s SMBUS, ENPEC) are not modelled', 'I2C1: its DMA requests (CR2\'s DMAEN) are not modelled']);
  assert.deepEqual([soc.pins.get('PB8')?.driven ?? null, soc.pins.get('PB9')?.driven ?? null], [null, null]);
});

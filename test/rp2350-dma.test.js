// The RP2350 part's DMA (#9095, phase 2b; packages/silinx-cortexm/src/rp2350-dma.js): bare-metal programs compiled by
// LLVM (@silinx/clang-arm) for the Cortex-M33, the clocks set up as the Pico SDK does, checked against the RP2350
// datasheet's 12.6 and, on the pins, with the System's SPI decoder as the independent reference: a copy of words with no
// DREQ, its addresses moved on, TRANS_COUNT read down to 0, BUSY; CHAIN_TO a second channel (halfwords byte-swapped,
// its read address wrapped in a ring of 8 bytes) triggered by AL3_READ_ADDR_TRIG's layout; INTR, INTS0 and DMA_IRQ_0's
// handler, IRQ_QUIET; a null trigger; SPI0's frames written and read by two channels paced by its DREQs (TX, RX), as
// MicroPython does, MOSI decoded and MISO's 0xff read; UART0's characters sent and received by channels paced by its
// DREQs (#9133: UARTDMACR), decoded on its TX pin, and DMAONERR holding the receive request on a framing error; an
// DMA's pacing timers (#9144): GPIO toggles written by channels paced by TIMER0 (X 1, Y 1500: every 10 µs) and
// TIMER1 (2 / 3001: every 1500.5 cycles), their edges' times on the pins, a timer with X 0 pacing nothing; an
// unmodelled DREQ said and its channel aborted (CHAN_ABORT); a
// read at no memory: READ_ERROR, AHB_ERROR, said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, boot, RP2350_H, drive, decodeUart } from './rp2350-lib.mjs';
import { decodeSpi } from '../core/bench-decode.js';

const US = 1e6;   // ps
const words = (soc, sym, n) => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym(sym) + 4 * i, 4));
const bytes = (soc, sym, n) => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym(sym) + i, 1));

const DMA_H = `${RP2350_H}
#define DMA 0x50000000u
#define CH(n, r) REG(DMA + 0x40 * (n) + (r))
#define SPI0 0x40080000u
#define B_DMA (1u << 2)
#define B_SPI0 (1u << 18)
#define CTRL(size, incr_r, incr_w, treq, chain) (1u | ((size) << 2) | ((incr_r) << 4) | ((incr_w) << 6) | ((chain) << 13) | ((treq) << 17))
`;

test('#9095 the DMA\'s copies with no DREQ: words, then halfwords swapped from a ring by the channel chained to; TRANS_COUNT, BUSY, INTR and DMA_IRQ_0; IRQ_QUIET; a null trigger', async () => {
  const c = `${DMA_H}
uint32_t src[8] = { 1, 2, 3, 4, 5, 6, 7, 8 }, dst[8];
uint16_t half[4] __attribute__((aligned(8))) = { 0x1122, 0x3344, 0x5566, 0x7788 }, out[8];
volatile uint32_t irqs, seen, st[10];
void irq10_h(void) { seen = REG(DMA + 0x40c); REG(DMA + 0x40c) = seen; irqs += __builtin_popcount(seen); }
int main(void) {
  clocks_init();
  unreset(B_DMA);
  REG(NVIC_ISER0) = 1u << 10;
  REG(DMA + 0x404) = 0xffff;                          /* INTE0 */
  /* channel 1: 8 halfwords from a ring of 8 bytes (RING_SIZE 3, RING_SEL read), byte-swapped (BSWAP) */
  CH(1, 0x10) = CTRL(1, 1, 1, 0x3f, 1) | (3u << 8) | (1u << 24);   /* AL1_CTRL: no trigger */
  CH(1, 0x00) = (uint32_t)half; CH(1, 0x04) = (uint32_t)out; CH(1, 0x08) = 8;
  /* channel 0: 8 words, chained to channel 1, by AL3's READ_ADDR_TRIG */
  CH(0, 0x30) = CTRL(2, 1, 1, 0x3f, 1);
  CH(0, 0x34) = (uint32_t)dst; CH(0, 0x38) = 8;
  st[0] = CH(0, 0x0c) & (1u << 26);                   /* not BUSY yet */
  CH(0, 0x3c) = (uint32_t)src;
  while (irqs < 2) {}
  st[1] = CH(0, 0x08); st[2] = CH(0, 0x00) - (uint32_t)src; st[3] = CH(0, 0x04) - (uint32_t)dst; st[4] = CH(1, 0x00) - (uint32_t)half;
  st[5] = REG(DMA + 0x400);                           /* INTR: cleared by the handler */
  /* channel 2: IRQ_QUIET, no interrupt; then a null trigger (0 to AL1_TRANS_COUNT_TRIG) starts nothing */
  CH(2, 0x10) = CTRL(2, 0, 0, 0x3f, 2) | (1u << 23);
  CH(2, 0x14) = (uint32_t)src; CH(2, 0x18) = (uint32_t)&st[9]; CH(2, 0x1c) = 1;
  st[6] = REG(DMA + 0x400);
  CH(2, 0x14) = (uint32_t)&src[7]; CH(2, 0x1c) = 0;
  st[7] = st[9];
  st[8] = REG(DMA + 0x468);                           /* N_CHANNELS */
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.runTo(2000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'dst', 8), [1, 2, 3, 4, 5, 6, 7, 8]);
  // (the ring of 8 bytes read twice, each halfword's bytes swapped)
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => soc.bus.read(soc.sym('out') + 2 * i, 2)), [0x2211, 0x4433, 0x6655, 0x8877, 0x2211, 0x4433, 0x6655, 0x8877]);
  assert.equal(words(soc, 'irqs', 1)[0], 2, 'both channels\' ends, INTS0\'s bits');
  assert.deepEqual(words(soc, 'st', 9), [0, 0, 32, 32, 0, 0, 0, 1, 16]);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9095 SPI0 by DMA as MicroPython does it: 20 bytes written and read by two channels paced by its DREQs, back to back; MISO held high read 0xff', async () => {
  const c = `${DMA_H}
uint8_t tx[20], rx[20];
volatile uint32_t st[4];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_SPI0 | B_DMA);
  for (int i = 0; i < 20; i++) tx[i] = 0x30 + i;
  REG(SPI0 + 0x10) = 2;
  REG(SPI0) = (74u << 8) | 7;                         /* 1 MHz, mode 0, 8 bits */
  REG(SPI0 + 0x24) = 3;                               /* SSPDMACR: RX and TX */
  REG(SPI0 + 4) = 2;
  for (int n = 16; n < 20; n++) pin_function(n, 1, 0x52);
  CH(0, 0x00) = (uint32_t)tx; CH(0, 0x04) = SPI0 + 8; CH(0, 0x08) = 20; CH(0, 0x10) = CTRL(0, 1, 0, 24, 0);
  CH(1, 0x00) = SPI0 + 8; CH(1, 0x04) = (uint32_t)rx; CH(1, 0x08) = 20; CH(1, 0x10) = CTRL(0, 0, 1, 25, 1);
  REG(DMA + 0x450) = 3;                               /* MULTI_CHAN_TRIGGER */
  st[0] = CH(1, 0x0c) >> 26 & 1;
  while (CH(1, 0x0c) & (1u << 26)) {}
  st[1] = CH(0, 0x08); st[2] = CH(1, 0x08); st[3] = REG(SPI0 + 0xc);
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.setInput('GP16', 1);
  // (a pin's changes as a decoder's line; floating, between its pad's write and its function's, left out)
  const line = (pin) => { const out = [0, soc.pinLevel(pin) ?? 1]; soc.onLevel((p, v, t) => { if (p === pin && v != null && v !== out.at(-1)) out.push(t, v); }); return out; };
  const sck = line('GP18'), mosi = line('GP19'), ss = line('GP17');
  soc.runTo(400 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const r = decodeSpi({ sck, mosi, ss });
  assert.deepEqual(r.transfers.map((x) => x.mosi), Array.from({ length: 20 }, (_, i) => 0x30 + i));
  assert.equal(r.hz, 1000000);
  const t = r.transfers.map((x) => x.t / US);
  for (let i = 1; i < 20; i++) assert.ok(Math.abs(t[i] - t[i - 1] - 8) < 0.01, `back to back: ${t[i] - t[i - 1]} µs`);
  assert.deepEqual(bytes(soc, 'rx', 20), Array(20).fill(0xff));
  assert.deepEqual(words(soc, 'st', 4), [1, 0, 0, 3], 'busy, then both counts 0; TFE, TNF');
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9095 an unmodelled DREQ said, its channel waiting until CHAN_ABORT; a read at no memory: READ_ERROR and AHB_ERROR, said', async () => {
  const c = `${DMA_H}
uint32_t dst[2];
volatile uint32_t st[6];
int main(void) {
  clocks_init();
  unreset(B_DMA);
  CH(0, 0x00) = (uint32_t)dst; CH(0, 0x04) = (uint32_t)&dst[1]; CH(0, 0x08) = 1; CH(0, 0x0c) = CTRL(2, 0, 0, 0, 0);    /* PIO0's TX0 */
  st[0] = CH(0, 0x0c) >> 26 & 1;
  REG(DMA + 0x464) = 1;                               /* CHAN_ABORT */
  st[1] = CH(0, 0x0c) >> 26 & 1;
  st[2] = REG(DMA + 0x464);
  CH(1, 0x00) = 0x30000000u; CH(1, 0x04) = (uint32_t)dst; CH(1, 0x08) = 1; CH(1, 0x0c) = CTRL(2, 0, 0, 0x3f, 1);
  st[3] = CH(1, 0x0c) >> 26 & 1;
  st[4] = CH(1, 0x0c) >> 29;                          /* AHB_ERROR, READ_ERROR, WRITE_ERROR */
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.runTo(1000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'st', 5), [1, 0, 0, 0, 0b110]);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), ['DMA: the DREQ 0 (TREQ_SEL) is not modelled: the channel waits',
    'DMA: channel 1\'s read at 0x30000000 failed (no memory or device there): the channel stopped']);
});

test('#9133 UART0 by DMA: 40 characters sent by a channel paced by its TX DREQ, back to back on GP0; 4 received from GP1 by its RX DREQ; DMAONERR holding the RX request while a framing error\'s interrupt is raised', async () => {
  const c = `${DMA_H}
#define B_UART0 (1u << 26)
uint8_t tx[40], rx[4];
volatile uint32_t err, st[6];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_UART0 | B_DMA);
  for (int i = 0; i < 40; i++) tx[i] = 0x40 + i;
  pin_function(0, 2, 0x16);
  pin_function(1, 2, 0x4a);
  REG(UART0 + 0x24) = 9;                              /* 150 MHz / (16 x 9.375): 1 Mbaud */
  REG(UART0 + 0x28) = 24;
  REG(UART0 + 0x2c) = 0x70;                           /* 8N1, the FIFOs */
  REG(UART0 + 0x30) = 0x301;
  REG(UART0 + 0x48) = 3;                              /* UARTDMACR: RXDMAE, TXDMAE */
  st[0] = REG(UART0 + 0x48);
  CH(0, 0x00) = (uint32_t)tx; CH(0, 0x04) = UART0; CH(0, 0x08) = 40; CH(0, 0x10) = CTRL(0, 1, 0, 28, 0);
  CH(1, 0x00) = UART0; CH(1, 0x04) = (uint32_t)rx; CH(1, 0x08) = 4; CH(1, 0x10) = CTRL(0, 0, 1, 29, 1);
  REG(DMA + 0x450) = 3;
  while (CH(0, 0x0c) & (1u << 26)) {}
  while (CH(1, 0x0c) & (1u << 26)) {}
  REG(UART0 + 0x48) = 7;                              /* and DMAONERR */
  REG(UART0 + 0x38) = 1u << 7;                        /* FEIM (the NVIC's IRQ 33 left off) */
  CH(2, 0x00) = UART0; CH(2, 0x04) = (uint32_t)&err; CH(2, 0x08) = 1; CH(2, 0x0c) = CTRL(2, 0, 0, 29, 2);
  while (REG(UART0 + 0x18) & 0x10) {}                 /* a character in the receive FIFO */
  wait_us(50);
  st[1] = CH(2, 0x08); st[2] = REG(UART0 + 0x40);     /* held: its count, MIS's FE */
  REG(UART0 + 0x44) = 1u << 7;                        /* ICR: FE cleared */
  while (CH(2, 0x0c) & (1u << 26)) {}
  st[3] = CH(2, 0x08); st[4] = REG(UART0 + 0x18) & 0x10;
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.setInput('GP1', 1);
  const gp0 = [];
  soc.onLevel((p, v, t) => { if (p === 'GP0' && v != null && v !== (gp0.at(-1)?.value ?? 1)) gp0.push({ t, value: v }); });
  const bit = US;   // (16 x 9.375 cycles of 150 MHz)
  const frame = (byte, t0, stop = 1) => [{ t: t0, value: 0 }, ...Array.from({ length: 8 }, (_, k) => ({ t: t0 + (k + 1) * bit, value: (byte >>> k) & 1 })), { t: t0 + 9 * bit, value: stop }, { t: t0 + 10 * bit, value: 1 }];
  soc.runTo(500 * US);
  drive(soc, 'GP1', [0x31, 0x32, 0x33, 0x34].flatMap((b, i) => frame(b, 500 * US + 12 * i * bit)));
  soc.runTo(700 * US);
  drive(soc, 'GP1', frame(0x55, 700 * US, 0));
  soc.runTo(1500 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const decoded = decodeUart(gp0, bit);
  assert.deepEqual(decoded.map((d) => d.byte), Array.from({ length: 40 }, (_, i) => 0x40 + i));
  assert.ok(decoded.every((d) => d.stop === 1));
  for (let i = 1; i < 40; i++) assert.ok(Math.abs(decoded[i].t - decoded[i - 1].t - 10 * bit) < 1e4, `back to back: ${(decoded[i].t - decoded[i - 1].t) / US} µs`);
  assert.deepEqual(bytes(soc, 'rx', 4), [0x31, 0x32, 0x33, 0x34]);
  assert.deepEqual(words(soc, 'st', 5), [3, 1, 1 << 7, 0, 0x10], 'UARTDMACR read back; held on the error (MIS\'s FE), then moved');
  assert.equal(words(soc, 'err', 1)[0], 0x155, 'the character with its FE bit');
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9144 the DMA\'s pacing timers: GP2 toggled by a channel paced by TIMER0 every 10 µs, GP3 by TIMER1 every 1500.5 cycles; TIMER2 with X 0 pacing nothing', async () => {
  const c = `${DMA_H}
#define SIO 0xd0000000u
uint32_t bit2 = 1u << 2, bit3 = 1u << 3, sink;
volatile uint32_t st[4];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_DMA);
  for (int n = 2; n < 4; n++) pin_function(n, 5, 0x56);
  REG(SIO + 0x38) = 0xc;                              /* GPIO_OE_SET */
  REG(DMA + 0x440) = (1u << 16) | 1500;               /* TIMER0: 150 MHz / 1500 */
  REG(DMA + 0x444) = (2u << 16) | 3001;               /* TIMER1: 150 MHz x 2 / 3001 */
  REG(DMA + 0x448) = 3001;                            /* TIMER2: X 0, off */
  st[0] = REG(DMA + 0x444);
  CH(0, 0x00) = (uint32_t)&bit2; CH(0, 0x04) = SIO + 0x28; CH(0, 0x08) = 20; CH(0, 0x10) = CTRL(2, 0, 0, 0x3b, 0);
  CH(1, 0x00) = (uint32_t)&bit3; CH(1, 0x04) = SIO + 0x28; CH(1, 0x08) = 10; CH(1, 0x10) = CTRL(2, 0, 0, 0x3c, 1);
  CH(2, 0x00) = (uint32_t)&bit2; CH(2, 0x04) = (uint32_t)&sink; CH(2, 0x08) = 1; CH(2, 0x10) = CTRL(2, 0, 0, 0x3d, 2);
  REG(DMA + 0x450) = 7;
  while (CH(0, 0x0c) & (1u << 26)) {}
  while (CH(1, 0x0c) & (1u << 26)) {}
  st[1] = CH(2, 0x0c) >> 26 & 1; st[2] = CH(2, 0x08);
  REG(DMA + 0x464) = 4;
  return 0;
}`;
  const soc = boot(await build({ c }));
  const edges = { GP2: [], GP3: [] };
  soc.onLevel((p, v, t) => { if (edges[p] && v != null) edges[p].push(t); });
  soc.runTo(1000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'st', 3), [(2 << 16) | 3001, 1, 1], 'TIMER1 read back; channel 2 waiting');
  const gp2 = edges.GP2.slice(-20), gp3 = edges.GP3.slice(-10);
  assert.equal(edges.GP2.length >= 20 && edges.GP3.length >= 10, true);
  for (let i = 1; i < 20; i++) assert.ok(Math.abs(gp2[i] - gp2[i - 1] - 10 * US) < 1, `10 µs: ${(gp2[i] - gp2[i - 1]) / US}`);
  const cycles = (t) => Math.round(t / (1e12 / 150e6));
  const d3 = gp3.slice(1).map((t, i) => cycles(t - gp3[i]));
  assert.ok(d3.every((d) => d === 1500 || d === 1501), d3.join(' '));
  assert.equal(cycles(gp3[9] - gp3[1]), Math.round(8 * 1500.5));
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

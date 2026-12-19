// The RP2350 part's SPI and I²C masters (#9095, phase 2a; packages/silinx-cortexm/src/rp2350-spi.js, rp2350-i2c.js):
// bare-metal programs compiled by LLVM (@silinx/clang-arm) for the Cortex-M33, the clocks set up as the Pico SDK does
// (150 MHz, clk_peri = clk_sys), checked on the part's pins with the System's decoders (core/bench-decode.js) as the
// independent reference: SPI0's frames in mode 3 at 1 MHz (CPSDVSR 2, SCR 74), their MOSI and the rate as a decoder
// reads them, MISO held high read 0xff, the transmit FIFO's frames back to back, the receive FIFO's overrun (RORRIS) and
// its clearing; I2C0 at 100 kHz with no peripheral on the bus: its START, address and STOP as a decoder reads them, the
// NACK's abort (IC_TX_ABRT_SOURCE's 7B_ADDR_NOACK, TX_ABRT, STOP_DET), a command written while the FIFO is flushed
// dropped, TX_OVER and RX_UNDER; the SPI and I²C functions on pins that are not modelled said no more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, boot, RP2350_H } from './rp2350-lib.mjs';
import { decodeSpi, decodeI2c } from '../core/bench-decode.js';

const US = 1e6;   // ps
const words = (soc, sym, n) => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym(sym) + 4 * i, 4));
// a pin's changes as a decoder's line: [t, level, …] from its level now (floating: 1)
function line(soc, pin) {
  const out = [0, soc.pinLevel(pin) ?? 1];
  soc.onLevel((p, value, t) => { if (p === pin && (value ?? 1) !== out.at(-1)) out.push(t, value ?? 1); });
  return out;
}

const SPI_H = `${RP2350_H}
#define SPI0 0x40080000u
#define I2C0 0x40090000u
#define B_I2C0 (1u << 4)
#define B_SPI0 (1u << 18)
`;

test('#9095 SPI0 in mode 3 at 1 MHz: its frames on SCK, TX and CSn as a decoder reads them, back to back; MISO held high read 0xff; the receive FIFO\'s overrun', async () => {
  const c = `${SPI_H}
uint32_t got[16], st[8];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_SPI0);
  REG(SPI0 + 0x10) = 2;                           /* CPSDVSR */
  REG(SPI0) = (74u << 8) | 0xc0 | 7;              /* SCR 74, SPH, SPO, 8 bits */
  for (int n = 16; n < 20; n++) pin_function(n, 1, 0x52);
  wait_us(20);
  REG(SPI0 + 4) = 2;                              /* SSE */
  REG(SPI0 + 8) = 0xa5; REG(SPI0 + 8) = 0x3c; REG(SPI0 + 8) = 0x81;
  st[0] = REG(SPI0 + 0xc);                        /* busy, the FIFO not empty */
  while (REG(SPI0 + 0xc) & 0x10) {}
  st[1] = REG(SPI0 + 0xc);                        /* idle: TFE, TNF, RNE */
  for (int i = 0; i < 3; i++) got[i] = REG(SPI0 + 8);
  for (int i = 0; i < 9; i++) { while (!(REG(SPI0 + 0xc) & 2)) {} REG(SPI0 + 8) = i; }
  while (REG(SPI0 + 0xc) & 0x10) {}
  st[2] = REG(SPI0 + 0x18);                       /* RIS: RORRIS, RXRIS, TXRIS */
  st[3] = REG(SPI0 + 0xc);                        /* RFF */
  REG(SPI0 + 0x20) = 1;                           /* SSPICR: RORIC */
  st[4] = REG(SPI0 + 0x18);
  for (int i = 0; i < 9; i++) got[3 + i] = REG(SPI0 + 8);
  st[5] = REG(SPI0 + 0xc);
  st[6] = REG(SPI0 + 0xfe0);                      /* the PL022's id */
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.setInput('GP16', 1);
  const sck = line(soc, 'GP18'), mosi = line(soc, 'GP19'), ss = line(soc, 'GP17');
  soc.runTo(200 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const r = decodeSpi({ sck, mosi, ss }, { mode: 3 });
  assert.deepEqual(r.transfers.map((x) => x.mosi), [0xa5, 0x3c, 0x81, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(r.hz, 1000000);
  // (the first three back to back: 8 µs each, CSn low from the first edge to the third's last)
  const t = r.transfers.map((x) => x.t / US);
  assert.ok(Math.abs(t[1] - t[0] - 8) < 0.01 && Math.abs(t[2] - t[1] - 8) < 0.01, `${t.slice(0, 3)}`);
  const at = (ch, t) => { let v = ch[1]; for (let k = 0; k < ch.length && ch[k] <= t; k += 2) v = ch[k + 1]; return v; };
  assert.deepEqual([at(sck, r.transfers[0].t - 2 * US), at(ss, r.transfers[0].t - 2 * US), at(ss, r.transfers[0].t)], [1, 1, 0], 'SCK at rest high (SPO); CSn low from the first frame');
  // (the receive FIFO: MISO read 0xff; 8 of the 9 kept, the last lost: RORRIS, then cleared)
  const [busy, idle, ris, full, cleared, empty, id] = words(soc, 'st', 7);
  assert.deepEqual([busy & 0x11, idle, ris, full & 8, cleared, empty, id], [0x10, 7, 0xd, 8, 0xc, 3, 0x22]);
  assert.deepEqual(words(soc, 'got', 12), [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0]);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9095 I2C0 at 100 kHz with no peripheral: its START, address and STOP as a decoder reads them; the NACK\'s abort (7B_ADDR_NOACK), the flushed FIFO; TX_OVER, RX_UNDER', async () => {
  const c = `${SPI_H}
uint32_t st[12];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_I2C0);
  REG(I2C0 + 0x6c) = 0;
  REG(I2C0) = 0x163;                              /* master, standard mode, RESTART_EN, TX_EMPTY_CTRL, slave off */
  REG(I2C0 + 0x14) = 600; REG(I2C0 + 0x18) = 900; /* SS_SCL_HCNT, LCNT: 1500 cycles, 100 kHz */
  REG(I2C0 + 0x04) = 0x42;
  pin_function(4, 3, 0x4a); pin_function(5, 3, 0x4a);   /* SDA, SCL; IE, pull-up */
  REG(I2C0 + 0x6c) = 1;
  REG(I2C0 + 0x10) = 0x07;
  REG(I2C0 + 0x10) = 0x200 | 0x08;                /* STOP */
  while (!(REG(I2C0 + 0x34) & 0x40)) {}           /* TX_ABRT */
  st[0] = REG(I2C0 + 0x80);                       /* IC_TX_ABRT_SOURCE */
  REG(I2C0 + 0x10) = 0x09;                        /* flushed: dropped */
  st[1] = REG(I2C0 + 0x74);
  while (!(REG(I2C0 + 0x34) & 0x200)) {}          /* STOP_DET */
  st[2] = REG(I2C0 + 0x34);                       /* START_DET, STOP_DET, ACTIVITY, TX_ABRT, TX_EMPTY */
  st[3] = REG(I2C0 + 0x54);                       /* CLR_TX_ABRT */
  st[4] = REG(I2C0 + 0x80);
  st[5] = REG(I2C0 + 0x40);                       /* CLR_INTR */
  st[6] = REG(I2C0 + 0x34);
  REG(I2C0 + 0x6c) = 0;                           /* (disabled: nothing sent) */
  for (int i = 0; i < 17; i++) REG(I2C0 + 0x10) = i;
  st[7] = REG(I2C0 + 0x74);
  st[8] = REG(I2C0 + 0x34) & 8;                   /* TX_OVER */
  (void)REG(I2C0 + 0x10);
  st[9] = REG(I2C0 + 0x34) & 1;                   /* RX_UNDER */
  st[10] = REG(I2C0 + 0x70);
  st[11] = REG(I2C0 + 0xfc);
  return 0;
}`;
  const soc = boot(await build({ c }));
  const scl = line(soc, 'GP5'), sda = line(soc, 'GP4');
  soc.runTo(400 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const r = decodeI2c({ scl, sda });
  assert.deepEqual(r.transfers.map((x) => [x.addr, x.read, x.ack, x.data]), [[0x42, false, false, []]]);
  assert.equal(Math.round(r.hz / 1000), 100);
  assert.deepEqual([soc.pinLevel('GP4'), soc.pinLevel('GP5')], [1, 1], 'released after the STOP (the pads\' pull-ups)');
  const st = words(soc, 'st', 12);
  // (the abort: 7B_ADDR_NOACK and the two commands flushed (their count, bits 23-31); the bus's last STOP; cleared)
  assert.deepEqual(st.slice(0, 7), [(2 << 23) | 1, 0, 0x750, 1, 0, 1, 0x10]);
  // (disabled: 16 commands kept, the 17th TX_OVER; a read of an empty FIFO RX_UNDER; IC_STATUS: TFE clear, TFNF clear)
  assert.deepEqual(st.slice(7), [16, 8, 1, 0, 0x44570140]);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

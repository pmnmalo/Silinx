// The RP2350 part's PWM and ADC (#9138, #9139; packages/silinx-cortexm/src/rp2350-pwm.js, rp2350-adc.js): bare-metal
// programs compiled by LLVM (@silinx/clang-arm) for the Cortex-M33, the clocks set up as the Pico SDK does, checked
// against the RP2350 datasheet's 12.5 and 12.4: a free-running slice's A and B on GP0 and GP1 (their periods and high
// times, measured on the pins: TOP + 1 steps of DIV cycles, high below CC), a phase-correct slice's on GP2 (2 (TOP + 1)
// steps, centred), A_INV; CC written while running taking effect at the wrap; the wraps' interrupt (PWM_IRQ_WRAP_0)
// counted; B's rising edges counted (DIVMODE 2), its level gating the count (DIVMODE 1), PH_ADV; a DMA channel paced by
// a slice's wrap (DREQ PWM_WRAP0) writing its CC each period. The ADC: GP26 high, GP27 low, GP28 at 1.65 V (setAnalog),
// the temperature sensor at 27 °C; READY while no conversion runs, 96 cycles of clk_adc each; START_MANY with DIV and
// RROBIN filling the FIFO (SHIFT: 8 bits), its level, OVER, UNDER, its interrupt at THRESH; a DMA channel paced by
// DREQ_ADC taking 16 samples of GP26 at 2.2 V, DIV apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, boot, RP2350_H, drive } from './rp2350-lib.mjs';

const US = 1e6;   // ps
const words = (soc, sym, n) => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym(sym) + 4 * i, 4));

const H = `${RP2350_H}
#define PWM 0x400a8000u
#define SL(n, r) REG(PWM + 0x14 * (n) + (r))
#define ADC 0x400a0000u
#define DMA 0x50000000u
#define CH(n, r) REG(DMA + 0x40 * (n) + (r))
#define B_ADC (1u << 0)
#define B_DMA (1u << 2)
#define B_PWM (1u << 16)
#define CTRL(size, incr_r, incr_w, treq, chain) (1u | ((size) << 2) | ((incr_r) << 4) | ((incr_w) << 6) | ((chain) << 13) | ((treq) << 17))
`;

/** A pin's changes: [{ t, value }] (its driven levels, floating left out). */
function changes(soc, pin) {
  const out = [];
  soc.onLevel((p, v, t) => { if (p === pin && v != null && v !== out.at(-1)?.value) out.push({ t, value: v }); });
  return out;
}

/** The high times and periods (µs) of a pin's changes after `from` (ps), each rising edge to the next. */
function pulses(ch, from = 0) {
  const r = [];
  const rises = ch.filter((c) => c.t >= from && c.value === 1);
  for (let i = 0; i + 1 < rises.length; i++) {
    const fall = ch.find((c) => c.t > rises[i].t && c.value === 0);
    r.push({ high: Math.round((fall.t - rises[i].t) / US * 1000) / 1000, period: Math.round((rises[i + 1].t - rises[i].t) / US * 1000) / 1000 });
  }
  return r;
}

test('#9138 the PWM: a free-running slice\'s A and B, a phase-correct one\'s A inverted, CC latched at the wrap, the wraps\' interrupt', async () => {
  const c = `${H}
volatile uint32_t wraps, st[4];
void irq8_h(void) { REG(PWM + 0xf4) = 1; if (++wraps == 20) SL(0, 0x0c) = (50u << 16) | 50u; }
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_PWM);
  for (int n = 0; n < 3; n++) pin_function(n, 4, 0x56);
  SL(0, 0x04) = (1u << 4) | 8;                        /* DIV 1.5 */
  SL(0, 0x10) = 99;                                   /* TOP: 100 steps, 1 µs */
  SL(0, 0x0c) = (75u << 16) | 25u;                    /* B 75, A 25 */
  SL(1, 0x04) = 3u << 4;
  SL(1, 0x10) = 49;
  SL(1, 0x0c) = 10;
  SL(1, 0x00) = 2 | 4;                                /* PH_CORRECT, A_INV */
  REG(PWM + 0xf8) = 1;                                /* IRQ0_INTE: slice 0 */
  REG(NVIC_ISER0) = 1u << 8;
  REG(PWM + 0xf0) = 3;                                /* EN: slices 0 and 1 at once */
  st[0] = REG(PWM + 0xf0); st[1] = SL(1, 0x00);
  while (wraps < 40) __asm volatile ("wfi");
  REG(PWM + 0xf8) = 0;
  st[2] = SL(0, 0x0c); st[3] = SL(1, 0x10);
  return 0;
}`;
  const soc = boot(await build({ c }));
  const a = changes(soc, 'GP0'), b = changes(soc, 'GP1'), p = changes(soc, 'GP2');
  soc.runTo(200 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'st', 4), [3, 1 | 2 | 4, (50 << 16) | 50, 49]);
  assert.equal(words(soc, 'wraps', 1)[0], 40);
  const pa = pulses(a), pb = pulses(b);
  // (the CC written at the 20th wrap: 50 from the 21st period on)
  const at = pa.findIndex((x) => x.high === 0.5);
  assert.ok(at > 15, `the new CC at the wrap: period ${at}`);
  assert.deepEqual(pa.slice(1, at).every((x) => x.high === 0.25 && x.period === 1), true, JSON.stringify(pa.slice(0, at)));
  assert.deepEqual(pb.slice(1, at).every((x) => x.high === 0.75 && x.period === 1), true);
  assert.deepEqual(pa.slice(at, at + 10).every((x) => x.high === 0.5 && x.period === 1), true);
  // (phase-correct: 2 x 50 steps of 3 cycles, 2 µs; A low for 2 x 10 steps, inverted: high 1.6 µs)
  const pp = pulses(p);
  assert.ok(pp.length > 20);
  assert.deepEqual(pp.slice(1, 20).every((x) => x.high === 1.6 && x.period === 2), true, JSON.stringify(pp.slice(0, 4)));
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9138 the PWM\'s B as an input: its rising edges counted (DIVMODE 2), its level gating the count (DIVMODE 1), PH_ADV; B not driven', async () => {
  const c = `${H}
volatile uint32_t st[6];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_PWM);
  pin_function(5, 4, 0x4a);                           /* slice 2's B, an input */
  pin_function(7, 4, 0x4a);                           /* slice 3's B */
  SL(2, 0x00) = 1 | (2u << 4);                        /* rising edges of B */
  SL(3, 0x00) = 1 | (1u << 4);                        /* B high: clk_sys */
  st[0] = SL(2, 0x08);
  wait_us(300);
  st[1] = SL(2, 0x08); st[2] = SL(3, 0x08);
  SL(2, 0x00) = 1 | (2u << 4) | 0x80;                 /* PH_ADV */
  st[3] = SL(2, 0x08); st[4] = SL(2, 0x00);
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.setInput('GP5', 0);
  soc.setInput('GP7', 0);
  soc.runTo(100 * US);
  const ev = [];
  for (let i = 0; i < 10; i++) ev.push({ t: 120 * US + 4 * i * US, value: 1 }, { t: 122 * US + 4 * i * US, value: 0 });
  drive(soc, 'GP5', ev);
  drive(soc, 'GP7', [{ t: 200 * US, value: 1 }, { t: 210 * US, value: 0 }]);
  soc.runTo(1000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'st', 5), [0, 10, 1500, 11, 1 | (2 << 4)], 'ten edges; 10 µs of 150 MHz; PH_ADV one more, cleared');
  assert.equal(soc.pins.get('GP5').driven, null, 'B not driven');
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9138 a DMA channel paced by a PWM slice\'s wrap (DREQ PWM_WRAP0): a CC each period, as an audio player does', async () => {
  const c = `${H}
uint32_t levels[8] = { 10, 20, 30, 40, 50, 60, 70, 80 };
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_PWM | B_DMA);
  pin_function(0, 4, 0x56);
  SL(0, 0x10) = 99;                                   /* 100 cycles: 0.667 µs */
  SL(0, 0x0c) = 0;
  CH(0, 0x00) = (uint32_t)levels; CH(0, 0x04) = PWM + 0x0c; CH(0, 0x08) = 8; CH(0, 0x0c) = CTRL(2, 1, 0, 32, 0);
  SL(0, 0x00) = 1;
  while (CH(0, 0x0c) & (1u << 26)) {}
  wait_us(5);
  SL(0, 0x00) = 0;
  return 0;
}`;
  const soc = boot(await build({ c }));
  const a = changes(soc, 'GP0');
  soc.runTo(200 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  // (each CC written at a wrap, latched at the next: 10 … 80 steps high, period after period)
  const highs = pulses(a).map((x) => Math.round(x.high * 150));
  assert.deepEqual(highs.slice(0, 8), [10, 20, 30, 40, 50, 60, 70, 80]);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

const ADC_CLK = `
  REG(CLOCKS + 0x6c) = (1u << 11) | (3u << 5);        /* clk_adc: XOSC, 12 MHz */
`;

test('#9139 the ADC: GP26 high, GP27 low, GP28 at 1.65 V, the temperature sensor; READY, 96 cycles of clk_adc; START_MANY with RROBIN into the FIFO (SHIFT), OVER, UNDER, its interrupt', async () => {
  const c = `${H}
volatile uint32_t st[16], irq;
void irq35_h(void) { irq = REG(ADC + 0x08) >> 16 & 15; REG(ADC + 0x18) = 0; }
int main(void) {
  clocks_init();${ADC_CLK}
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_ADC);
  REG(ADC) = 1 | 2;                                   /* EN, TS_EN */
  while (!(REG(ADC) & 0x100)) {}
  for (int n = 0; n < 5; n++) {
    REG(ADC) = 1 | 2 | (n << 12) | 4;                 /* AINSEL n, START_ONCE */
    if (n == 0) { st[10] = REG(ADC) & 0x100; uint32_t t = now_us(); while (!(REG(ADC) & 0x100)) {} st[11] = now_us() - t; }
    while (!(REG(ADC) & 0x100)) {}
    st[n] = REG(ADC + 4);
  }
  /* START_MANY: GP26, GP28 by RROBIN, every 1 + 239 cycles (20 µs), 8 bits; the FIFO's interrupt at 4 */
  REG(ADC + 0x10) = 239u << 8;
  REG(ADC + 0x08) = 1 | 2 | (4u << 24);
  REG(ADC + 0x18) = 1;
  REG(NVIC_ISER0 + 4) = 1u << 3;                      /* IRQ 35 */
  REG(ADC) = 1 | (0x5u << 16) | 8;
  wait_us(250);
  REG(ADC) = 1;                                       /* START_MANY off */
  wait_us(20);
  st[5] = REG(ADC + 0x08);                            /* FULL, OVER, LEVEL 8 */
  for (int i = 0; i < 3; i++) st[6 + i] = REG(ADC + 0x0c);
  REG(ADC + 0x08) = 1 | 2 | (4u << 24) | 0xc00;      /* OVER cleared */
  for (int i = 0; i < 6; i++) (void)REG(ADC + 0x0c);
  st[9] = REG(ADC + 0x08);                            /* EMPTY, UNDER */
  st[12] = irq;
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.setInput('GP26', 1);
  soc.setInput('GP27', 0);
  soc.setAnalog('GP28', 1.65);
  soc.runTo(2000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const st = words(soc, 'st', 13);
  assert.deepEqual(st.slice(0, 5), [4095, 0, 2048, 0, Math.round(0.706 / 3.3 * 4095)], 'GP26-29, the sensor');
  assert.deepEqual([st[10], st[11]], [0, 8], 'not READY during its 96 cycles of 12 MHz');
  assert.equal(st[5], 0x04080a03, 'LEVEL 8, FULL, OVER; THRESH 4, DREQ_EN off, SHIFT, EN');
  assert.deepEqual(st.slice(6, 9), [255, 128, 255], 'GP26 and GP28 in turn, 8 bits');
  assert.equal(st[9] & 0x500, 0x500, 'EMPTY, UNDER');
  assert.equal(st[12], 4, 'its interrupt at THRESH');
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

test('#9139 a DMA channel paced by DREQ_ADC: 16 samples of GP26 at 2.2 V, DIV apart, as analogbufio does', async () => {
  const c = `${H}
uint16_t buf[16];
volatile uint32_t st[3];
int main(void) {
  clocks_init();${ADC_CLK}
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_ADC | B_DMA);
  REG(ADC) = 1;
  while (!(REG(ADC) & 0x100)) {}
  REG(ADC + 0x10) = 119u << 8;                        /* 120 cycles: 10 µs */
  REG(ADC + 0x08) = 1 | 8 | (1u << 24);               /* EN, DREQ_EN, THRESH 1 */
  CH(0, 0x00) = ADC + 0x0c; CH(0, 0x04) = (uint32_t)buf; CH(0, 0x08) = 16; CH(0, 0x0c) = CTRL(1, 0, 1, 48, 0);
  uint32_t t = now_us();
  REG(ADC) = 1 | 8;
  while (CH(0, 0x0c) & (1u << 26)) {}
  st[0] = now_us() - t;
  REG(ADC) = 1;
  st[1] = REG(ADC + 0x08) >> 16 & 15;
  return 0;
}`;
  const soc = boot(await build({ c }));
  const samples = [];
  soc.setAnalog('GP26', 2.2);
  soc.runTo(1000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  for (let i = 0; i < 16; i++) samples.push(soc.bus.read(soc.sym('buf') + 2 * i, 2));
  const st = words(soc, 'st', 2);
  assert.ok(st[0] >= 158 && st[0] <= 162, `16 samples 10 µs apart, the last 8 µs after its start: ${st[0]} µs`);
  assert.equal(st[1], 0, 'the FIFO drained');
  assert.deepEqual(samples, Array(16).fill(Math.round(2.2 / 3.3 * 4095)));
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
});

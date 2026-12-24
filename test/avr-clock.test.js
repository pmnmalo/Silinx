// An AVR's clock taken from its board's row (#10430): the same programs on an Uno, at 16 MHz, and on a row of this test's alone, an Uno
// at 8 MHz. What counts the CPU's cycles takes twice the time: its instructions, a timer, a serial bit, a conversion of its ADC. What has an
// oscillator of its own takes the same: its watchdog, its EEPROM. Programs built by Arduino's toolchain for each clock (_delay_ms,
// millis: test/fixtures/avr-8mhz) keep their time at their own clock, and not at the other's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AVR_BOARDS } from '../core/avr-chips.js';
import { avrAssemble, avrMessage } from '../core/avr-asm.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { RESET_CYCLES, resetCycles, watchdogCycles } from '../core/bench-sim-avr-watchdog.js';
import { MCU_BOARDS } from '../core/boards-mcu.js';

const UNO = 'arduino-uno', SLOW = 'test-uno-8mhz', MS = 1e9;
before(async () => {
  await loadAvr8js();
  MCU_BOARDS.push({ ...MCU_BOARDS.find((b) => b.id === UNO), id: SLOW, clockHz: 8e6 });
  AVR_BOARDS[SLOW] = AVR_BOARDS[UNO];
});
after(() => { MCU_BOARDS.splice(MCU_BOARDS.findIndex((b) => b.id === SLOW), 1); delete AVR_BOARDS[SLOW]; });

const node = (board, src) => {
  const a = avrAssemble(src);
  assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]);
  return new AvrNode({ board, firmware: { name: 'p.hex', data: a.hex } });
};
const hex = (name) => fs.readFileSync(new URL(`./fixtures/avr-8mhz/${name}.hex`, import.meta.url), 'utf8');
const texts = (n) => n.messages().map((m) => m.text);
// a pin's changes' times (ps), and the first time it is high for
const edges = (n, pin, ms) => n.advanceTo(ms * MS).filter((c) => c.pin === pin && c.value !== null).map((c) => c.t);
const both = (src, pin, ms) => [UNO, SLOW].map((b) => { const n = node(b, src), e = edges(n, pin, ms); assert.deepEqual(texts(n), []); return e; });
const high = ([a, b]) => b - a;
const OUT = 'ldi r16, 4\n out 0x0A, r16\n ';   // (D2 an output)

test('#10430 a board\'s row gives its clock: a cycle 62.5 ns at 16 MHz, 125 ns at 8 MHz; an instruction, a timer, a serial bit, a conversion take twice the time', () => {
  assert.deepEqual([UNO, SLOW].map((b) => { const n = node(b, 'h: rjmp h'); return [n.hz, n.cyclePs]; }), [[16e6, 62500], [8e6, 125000]]);
  // (D2 high for five nops, an ldi and the out: 7 cycles)
  assert.deepEqual(both(`${OUT}out 0x0B, r16\n nop\n nop\n nop\n nop\n nop\n ldi r17, 0\n out 0x0B, r17\nh: rjmp h`, 'D2', 1).map((e) => high(e.slice(-2))), [7 * 62500, 7 * 125000]);
  // (timer 1 in CTC, no prescaler, toggling OC1A, D9: 1000 cycles a half)
  const t1 = both('ldi r16, 2\n out 0x04, r16\n ldi r16, 0x03\n sts 0x89, r16\n ldi r16, 0xE7\n sts 0x88, r16\n ldi r16, 0x40\n sts 0x80, r16\n ldi r16, 0x09\n sts 0x81, r16\nh: rjmp h', 'D9', 1);
  assert.deepEqual(t1.map((e) => high(e.slice(2))), [1000 * 62500, 1000 * 125000]);
  // (its USART: UBRR 103, 0x55: a bit 1664 cycles, 9600 baud at 16 MHz)
  const tx = both('ldi r16, 103\n sts 0xC4, r16\n ldi r16, 8\n sts 0xC1, r16\n ldi r16, 0x55\n sts 0xC6, r16\nh: rjmp h', 'D1', 4);
  assert.deepEqual(tx.map((e) => high(e.slice(2))), [1664 * 62500, 1664 * 125000]);
  // (its ADC's first conversion at a prescaler of 128: D2 high while it lasts)
  const [a, b] = both(`${OUT}ldi r17, 0xC7\n out 0x0B, r16\n sts 0x7A, r17\nw: lds r18, 0x7A\n sbrc r18, 6\n rjmp w\n out 0x0B, r1\nh: rjmp h`, 'D2', 2).map((e) => high(e.slice(-2)));
  assert.ok(a > 13 * 128 * 62500, String(a));
  assert.equal(b, 2 * a);
});

test('#10430 its watchdog, an oscillator of its own: the same time-outs and the same words at 8 MHz; its reset longer by the crystal\'s start-up alone', () => {
  for (const [k, ms] of [[0, 16], [3, 128], [0x21, 8192]]) assert.deepEqual([watchdogCycles(k) / 16e3, watchdogCycles(k, 8e6) / 8e3], [ms, ms]);
  assert.deepEqual([resetCycles(16e6), resetCycles(8e6)], [RESET_CYCLES, 1 + 14 + 8192 * 62.5 + 16384]);
  // (D2 high, the watchdog on at 16 ms: from its start to the reset, then to the program again: 64 ms, 16K + 15 cycles, Optiboot's)
  const run = (board) => {
    const n = node(board, `${OUT}out 0x0B, r16\n ldi r17, 8\n sts 0x60, r17\nh: rjmp h`), w = n.advanceTo(100 * MS).filter((c) => c.pin === 'D2');
    const off = w.findIndex((c) => c.value === null), again = w.slice(off).find((c) => c.value === 1);
    return [w[off].t / MS, (again.t - w[off].t) / MS, texts(n)];
  };
  const [[on16, back16, said16], [on8, back8, said8]] = [run(UNO), run(SLOW)];
  // (the program's own few cycles before it: less than 1 µs)
  for (const on of [on16, on8]) assert.ok(on >= 16 && on < 16.001, String(on));
  assert.ok(Math.abs(back16 - (64 + 16399 / 16e3)) < 0.01 && Math.abs(back8 - (64 + 16399 / 8e3)) < 0.01, `${back16} ${back8}`);
  assert.equal(said16.length, 1);
  assert.match(said16[0], /^the watchdog reset the program \(no wdr within 16 ms\): it starts again/);
  assert.deepEqual(said8, said16);
});

test('#10430 its EEPROM, timed by its calibrated oscillator (DS40002061B, table 8-1): a byte erased and written in the same time at 8 MHz, erased or written alone in half', () => {
  // (EEPM 00, 01, 10: both, erase only, write only; D2 high until EEPE is 0)
  const time = (mode) => both(`${OUT}ldi r17, 0x5A\n out 0x20, r17\n ldi r17, ${mode << 4}\n out 0x1F, r17\n out 0x0B, r16\n sbi 0x1F, 2\n sbi 0x1F, 1\nw: sbic 0x1F, 1\n rjmp w\n out 0x0B, r1\nh: rjmp h`, 'D2', 10).map((e) => high(e.slice(-2)) / MS);
  for (const [mode, ms] of [[0, 3.6], [1, 1.8], [2, 1.8]]) for (const t of time(mode)) assert.ok(Math.abs(t - ms) < 0.005, `mode ${mode}: ${t} ms`);
});

test('#10430 _delay_ms and millis() built by Arduino\'s toolchain for each clock: on time at their own, twice as slow or as fast at the other\'s', () => {
  // (D2 toggled every 10 ms by _delay_ms, every 20 ms by millis())
  for (const [name, ms] of [['delay', 10], ['millis', 20]]) {
    const half = (built, board) => {
      const n = new AvrNode({ board, firmware: { name: 'p.hex', data: hex(`${name}-${built}`) } }), e = edges(n, 'D2', 12 * ms);
      assert.deepEqual(texts(n), []);
      return (e[5] - e[1]) / 4 / MS;
    };
    for (const [built, board, want] of [[16, UNO, ms], [8, SLOW, ms], [16, SLOW, 2 * ms], [8, UNO, ms / 2]]) {
      const t = half(built, board);
      assert.ok(Math.abs(t - want) < want / 100, `${name} built for ${built} MHz on ${board}: ${t} ms, ${want} expected`);
    }
  }
});

// The ATmega328P as its datasheet has it (#9299; Atmel-7810): the assembler's register names at the datasheet's own
// addresses (its Register Summary, typed here: not avr-libc's header, which the table is made from), and in the emulator
// (core/bench-sim-avr-timer.js, core/bench-sim-avr-sleep.js) the fast PWM's duty, CTC with TOP lowered below the count,
// timer 1's input capture and the sleep modes, each from a program of Silinx's assembler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrAssemble } from '../core/avr-asm.js';
import { REGISTERS } from '../core/avr-m328p.js';
import { AvrNode, CYCLE_PS, loadAvr8js } from '../core/bench-sim-avr.js';

await loadAvr8js();

// the Register Summary: each register's data address; one in the I/O space (to 0x5f) is named 0x20 lower
const SUMMARY = `PINB 23 DDRB 24 PORTB 25 PINC 26 DDRC 27 PORTC 28 PIND 29 DDRD 2A PORTD 2B TIFR0 35 TIFR1 36 TIFR2 37 PCIFR 3B
  EIFR 3C EIMSK 3D GPIOR0 3E EECR 3F EEDR 40 EEARL 41 EEARH 42 GTCCR 43 TCCR0A 44 TCCR0B 45 TCNT0 46 OCR0A 47 OCR0B 48
  GPIOR1 4A GPIOR2 4B SPCR 4C SPSR 4D SPDR 4E ACSR 50 SMCR 53 MCUSR 54 MCUCR 55 SPMCSR 57 SPL 5D SPH 5E SREG 5F
  WDTCSR 60 CLKPR 61 PRR 64 OSCCAL 66 PCICR 68 EICRA 69 PCMSK0 6B PCMSK1 6C PCMSK2 6D TIMSK0 6E TIMSK1 6F TIMSK2 70
  ADCL 78 ADCH 79 ADCSRA 7A ADCSRB 7B ADMUX 7C DIDR0 7E DIDR1 7F TCCR1A 80 TCCR1B 81 TCCR1C 82 TCNT1L 84 TCNT1H 85
  ICR1L 86 ICR1H 87 OCR1AL 88 OCR1AH 89 OCR1BL 8A OCR1BH 8B TCCR2A B0 TCCR2B B1 TCNT2 B2 OCR2A B3 OCR2B B4 ASSR B6
  TWBR B8 TWSR B9 TWAR BA TWDR BB TWCR BC TWAMR BD UCSR0A C0 UCSR0B C1 UCSR0C C2 UBRR0L C4 UBRR0H C5 UDR0 C6`;
// (avr-libc's names of a 16-bit pair: its low byte's address)
const PAIRS = { EEAR: 'EEARL', TCNT1: 'TCNT1L', ICR1: 'ICR1L', OCR1A: 'OCR1AL', OCR1B: 'OCR1BL', UBRR0: 'UBRR0L', ADC: 'ADCL', ADCW: 'ADCL' };

const node = (src) => {
  const a = avrAssemble(src, { file: 'p.asm' });
  assert.deepEqual([a.errors, a.warnings], [[], []]);
  return new AvrNode({ firmware: { name: 'p.hex', data: a.hex } });
};
const reg = (n, name) => n.cpu.data[REGISTERS[name] + (REGISTERS[name] < 0x40 ? 0x20 : 0)];
const cycles = (n) => n * CYCLE_PS;
const edges = (n, pin, until) => n.advanceTo(cycles(until)).filter((c) => c.pin === pin).map((c) => [c.t / CYCLE_PS, c.value]);
// the pin's high time and its period, in cycles, over its last whole period
function pulse(list) {
  const up = list.filter(([, v]) => v === 1).map(([t]) => t), [a, b] = up.slice(-2);
  return [list.find(([t, v]) => t > a && v === 0)[0] - a, b - a];
}

test('#9299 regression: the assembler\'s ATmega328P registers at the datasheet\'s addresses, every one (20 were 0x20 too low, OSCCAL missing)', () => {
  const w = SUMMARY.trim().split(/\s+/), want = {};
  for (let i = 0; i < w.length; i += 2) { const a = parseInt(w[i + 1], 16); want[w[i]] = a < 0x60 ? a - 0x20 : a; }
  for (const [k, of] of Object.entries(PAIRS)) want[k] = want[of];
  assert.equal(w.length / 2, 87);
  assert.deepEqual({ ...REGISTERS }, want);
  // `out TCCR0A, r16`: 0x24's OUT, not DDRB's (0x04)
  assert.deepEqual([...avrAssemble('out TCCR0A, r16').words].slice(0, 1), [0xb800 | (0x24 & 0x30) << 5 | 16 << 4 | 0x24 & 0xf]);
  const n = node('ldi r16, 0x83\n out TCCR0A, r16\ndone: rjmp done');
  n.advanceTo(cycles(20));
  assert.deepEqual([n.cpu.data[0x44], n.cpu.data[0x24]], [0x83, 0], 'TCCR0A written, DDRB not');
});

// timer 0 fast PWM on OC0A (D6), non-inverting, at OCR0A
const pwm = (ocr, cs, com = 0x83) => node(`sbi DDRD, 6
 ldi r16, ${ocr}\n out OCR0A, r16\n ldi r16, ${com}\n out TCCR0A, r16\n ldi r16, ${cs}\n out TCCR0B, r16\ndone: rjmp done`);

test('#9299 regression: fast PWM: OCR0A + 1 timer clocks high in 256 (0: a spike of one, 255: always), inverted the other way', () => {
  for (const [cs, div] of [[1, 1], [2, 8], [3, 64]]) {
    for (const ocr of [0, 1, 127, 254]) {
      const n = pwm(ocr, cs);
      assert.deepEqual(pulse(edges(n, 'D6', 256 * div * 4)), [(ocr + 1) * div, 256 * div], `OCR0A ${ocr}, prescaler ${div}`);
      assert.deepEqual(n.messages(), []);
    }
    const full = pwm(255, cs);
    full.advanceTo(cycles(256 * div * 2));
    assert.deepEqual([full.value('D6'), edges(full, 'D6', 256 * div * 5)], [1, []], `OCR0A 255, prescaler ${div}`);
  }
  assert.deepEqual(pulse(edges(pwm(63, 2, 0xc3), 'D6', 8192)), [(256 - 64) * 8, 2048], 'inverting');
});

test('#9299 timer 1\'s fast PWM with ICR1 as TOP: OCR1A + 1 clocks of ICR1 + 1, ICF1 set at TOP; the phase correct one 2 × OCR0A of 510', () => {
  const n = node(`sbi DDRB, 1
 ldi r16, 0\n sts OCR1AH, r16\n ldi r16, 0x82\n sts TCCR1A, r16\n ldi r16, 0x19\n sts TCCR1B, r16
 ldi r16, 3\n sts ICR1H, r16\n ldi r16, 0xe7\n sts ICR1L, r16\n ldi r16, 0\n sts OCR1AH, r16\n ldi r16, 99\n sts OCR1AL, r16\ndone: rjmp done`);
  const list = edges(n, 'D9', 80000);   // (its first period from ICR1 0)
  assert.deepEqual(pulse(list), [100, 1000]);
  assert.equal(reg(n, 'TIFR1') & 0x20, 0x20);
  assert.deepEqual(pulse(edges(pwm(100, 2, 0x81), 'D6', 510 * 8 * 5)), [200 * 8, 510 * 8]);
});

test('#9299 regression: CTC with OCR0A lowered below the count: the count on to 255 and back to 0, TOV0 set; the period then the new one', () => {
  // D6 toggled at each match; OCR0A 200, then 50 once the count is past 100
  const n = node(`sbi DDRD, 6
 ldi r16, 200\n out OCR0A, r16\n ldi r16, 0x42\n out TCCR0A, r16\n ldi r16, 2\n out TCCR0B, r16
w: in r17, TCNT0\n cpi r17, 100\n brlo w\n ldi r16, 50\n out OCR0A, r16\ndone: rjmp done`);
  const t = edges(n, 'D6', 8 * 600).filter(([, v], i) => i || v).map(([c]) => c);
  const start = t[0] - 8 * (256 + 51);   // (the timer's start: the first match after the wrap)
  assert.ok(start > 0 && start < 20, `the first match at ${t[0]}`);
  assert.deepEqual(t.slice(1, 4).map((c, i) => c - t[i]), [51 * 8, 51 * 8, 51 * 8]);
  assert.equal(reg(n, 'TIFR0') & 1, 1, 'TOV0');
  // (never lowered: no overflow, each period 201 clocks)
  const k = node(`sbi DDRD, 6\n ldi r16, 200\n out OCR0A, r16\n ldi r16, 0x42\n out TCCR0A, r16\n ldi r16, 2\n out TCCR0B, r16\ndone: rjmp done`);
  const u = edges(k, 'D6', 8 * 1000).filter(([, v], i) => i || v).map(([c]) => c);
  assert.deepEqual([u[1] - u[0], reg(k, 'TIFR0') & 1], [201 * 8, 0]);
});

test('#9299 a write to TCNT0 blocks the next clock\'s match; a flag written 1 is cleared alone (sbi, out), the others kept', () => {
  // the count written equal to OCR0A, the timer started: no match until it comes round
  const n = node(`ldi r16, 10\n out OCR0A, r16\n out TCNT0, r16\n ldi r16, 1\n out TCCR0B, r16\ndone: rjmp done`);
  n.advanceTo(cycles(200));
  assert.equal(reg(n, 'TIFR0') & 2, 0);
  n.advanceTo(cycles(300));
  assert.equal(reg(n, 'TIFR0') & 3, 3, 'OCF0A and TOV0');
  const k = node(`ldi r16, 1\n out TCCR0B, r16\n ldi r18, 0\nw: dec r18\n brne w\n in r20, TIFR0\n ldi r16, 0\n out TCCR0B, r16\n sbi TIFR0, 0\n in r21, TIFR0\n ldi r16, 2\n out TIFR0, r16\n in r22, TIFR0\ndone: rjmp done`);
  k.advanceTo(cycles(1000));
  assert.deepEqual([20, 21, 22].map((r) => k.cpu.data[r]), [7, 6, 4]);
});

// timer 1 counting at the prescaler 8, TCCR1B's upper bits `mode`; r24:r25 ICR1 at the first ICF1, then D13 high
const capture = (mode) => node(`sbi DDRB, 5\n ldi r16, ${mode | 2}\n sts TCCR1B, r16
w: sbis TIFR1, ICF1\n rjmp w\n lds r24, ICR1L\n lds r25, ICR1H\n sbi TIFR1, ICF1\n sbi PORTB, 5\ndone: rjmp done`);
const icr = (n) => n.cpu.data[24] | n.cpu.data[25] << 8;

test('#9299 regression: timer 1\'s input capture: ICP1\'s (D8) edge, the one ICES1 selects, copies TCNT1 to ICR1 and sets ICF1', () => {
  for (const [mode, first, second] of [[0x40, 1, 0], [0, 0, 1]]) {   // (rising, falling)
    const n = capture(mode);
    n.setPin('D8', second);
    n.advanceTo(cycles(1000));
    assert.equal(n.value('D13'), 0, 'no edge, no capture');
    n.setPin('D8', first);
    n.advanceTo(cycles(8000));
    assert.equal(n.value('D13'), 1);
    assert.ok(Math.abs(icr(n) - 1000 / 8) <= 1, `ICR1 ${icr(n)}`);
    // (the other edge: none)
    n.setPin('D8', second);
    n.advanceTo(cycles(9000));
    assert.equal(reg(n, 'TIFR1') & 0x20, 0);
    assert.deepEqual(n.messages(), []);
  }
});

test('#9299 the input capture\'s noise canceler (a glitch under four cycles unseen), its interrupt, its edge made by the program, ICR1 as TOP', () => {
  const n = capture(0xc0);
  n.setPin('D8', 0);
  n.advanceTo(cycles(100)); n.setPin('D8', 1); n.advanceTo(cycles(102)); n.setPin('D8', 0);
  n.advanceTo(cycles(400));
  assert.equal(n.value('D13'), 0, 'the glitch');
  n.setPin('D8', 1); n.advanceTo(cycles(500));
  assert.equal(n.value('D13'), 1, 'the edge');
  // its interrupt (vector TIMER1_CAPTaddr), the edge on D8 an output's; ICF1 cleared by it
  const k = node(`rjmp main\n.org TIMER1_CAPTaddr\n inc r20\n reti\n.org 0x40
main: ldi r16, 0x20\n sts TIMSK1, r16\n ldi r16, 0x41\n sts TCCR1B, r16\n sei\n sbi DDRB, 0\n sbi PORTB, 0\n cbi PORTB, 0\n sbi PORTB, 0\ndone: rjmp done`);
  k.advanceTo(cycles(200));
  assert.deepEqual([k.cpu.data[20], reg(k, 'TIFR1') & 0x20], [2, 0]);
  // CTC with ICR1 (1000) as TOP: the pin disconnected, ICR1 kept, ICF1 set at TOP only
  const top = node(`ldi r16, 3\n sts ICR1H, r16\n ldi r16, 0xe8\n sts ICR1L, r16\n ldi r16, 0x59\n sts TCCR1B, r16
 sbi DDRB, 0\n sbi PORTB, 0\n in r20, TIFR1\ndone: rjmp done`);
  top.advanceTo(cycles(900));
  assert.deepEqual([top.cpu.data[20] & 0x20, top.cpu.readData(0x86) | top.cpu.readData(0x87) << 8], [0, 1000]);
  top.advanceTo(cycles(1100));
  assert.equal(reg(top, 'TIFR1') & 0x20, 0x20);
});

// asleep in the mode `sm` (SMCR's bits 3..1), D13 high once awake; `setup` before, the vectors' jumps in `vectors`
const sleeper = (sm, setup, { vectors = '', sei = 'sei', se = 1 } = {}) => node(`rjmp main\n${vectors}\n.org 0x40
isr: inc r20\n reti
main: sbi DDRB, 5\n ${setup}\n ldi r16, ${sm << 1 | se}\n out SMCR, r16\n ${sei}\n sleep\n sbi PORTB, 5\ndone: rjmp done`);
const awakeAt = (n, until) => edges(n, 'D13', until).filter(([, v]) => v === 1)[0]?.[0] ?? null;
const PCINT = { setup: 'ldi r16, 4\n sts PCMSK2, r16\n sts PCICR, r16', vectors: '.org PCINT2addr\n rjmp isr' };   // (PCINT18: D2)
const TOV = (t) => ({ setup: `ldi r16, 1\n sts TIMSK${t}, r16\n ldi r16, 2\n ${t ? `sts TCCR${t}B` : 'out TCCR0B'}, r16`, vectors: `.org TIMER${t}_OVFaddr\n rjmp isr` });

test('#9299 regression: sleep stops the program: for ever with the interrupts off; not with SMCR\'s SE clear', () => {
  for (const sm of [0, 1, 2, 3, 6, 7]) {
    const n = sleeper(sm, PCINT.setup, { ...PCINT, sei: 'cli' });
    n.setPin('D2', 1);
    n.advanceTo(cycles(1000)); n.setPin('D2', 0);
    n.advanceTo(cycles(1e5));
    assert.equal(n.value('D13'), 0, `mode ${sm}`);
    assert.deepEqual(n.messages(), []);
  }
  assert.ok(awakeAt(sleeper(2, 'nop', { sei: 'cli', se: 0 }), 100) < 30);
});

test('#9299 sleep: an enabled interrupt wakes it: its routine, then the instruction after SLEEP; the crystal\'s 16K cycles from power-down and power-save', () => {
  for (const [sm, start] of [[0, 0], [1, 0], [2, 16384], [3, 16384], [6, 6], [7, 6]]) {
    const n = sleeper(sm, PCINT.setup, PCINT);
    n.setPin('D2', 1);
    n.advanceTo(cycles(1000)); n.setPin('D2', 0);
    const at = awakeAt(n, 40000);
    assert.ok(at >= 1004 + start && at < 1004 + start + 30, `mode ${sm}: awake at ${at}`);
    assert.equal(n.cpu.data[20], 1, 'its routine once');
    assert.deepEqual(n.messages(), []);
  }
});

test('#9299 sleep: the timers wake it from idle; in power-down they stand still, timer 2 alone runs in power-save', () => {
  const run = (sm, t) => awakeAt(sleeper(sm, TOV(t).setup, TOV(t)), 40000);
  for (const t of [0, 2]) { const at = run(0, t); assert.ok(at > 2048 && at < 2100, `idle, timer ${t}: ${at}`); }
  assert.deepEqual([run(2, 0), run(2, 2), run(3, 0), run(6, 2)], [null, null, null, null]);
  const save = run(3, 2), ext = run(7, 2);
  assert.ok(save > 2048 + 16384 && save < 2100 + 16384 && ext > 2054 && ext < 2110, `${save}, ${ext}`);
  // the count kept through a power-down: timer 0 goes on from where it was
  const n = sleeper(2, `${PCINT.setup}\n ldi r16, 2\n out TCCR0B, r16`, PCINT);
  n.setPin('D2', 1); n.advanceTo(cycles(1000)); n.setPin('D2', 0); n.advanceTo(cycles(1000 + 16384 + 4 + 80));
  n.cpu.readData(0x46);
  assert.ok(n.timers[0].debugTCNT < 20, `TCNT0 ${n.timers[0].debugTCNT}`);
});

test('#9299 sleep: INT0 by its low level only from power-down (an edge said once); by an edge from idle', () => {
  const int0 = (sm, isc) => sleeper(sm, `ldi r16, ${isc}\n sts EICRA, r16\n sbi EIMSK, 0`, { vectors: '.org INT0addr\n rjmp once\n.org 0x30\nonce: cbi EIMSK, 0\n reti' });
  const press = (n) => { n.setPin('D2', 1); n.advanceTo(cycles(1000)); n.setPin('D2', 0); const a = awakeAt(n, 30000); n.setPin('D2', 1); n.advanceTo(cycles(31000)); n.setPin('D2', 0); return a ?? awakeAt(n, 60000); };
  const level = int0(2, 0), edge = int0(2, 2), idle = int0(0, 2);
  assert.ok(press(level) >= 1004 + 16384);
  assert.equal(press(edge), null);
  const at = press(idle); assert.ok(at >= 1004 && at < 1040, `idle: ${at}`);
  assert.deepEqual([level.messages(), idle.messages()], [[], []]);
  assert.deepEqual(edge.messages().map((m) => [m.kind, m.text]), [['warning', 'D2 (INT0): an edge does not wake the ATmega328P from power-down (its datasheet: only a low level, or a pin change interrupt)']]);
});

test('#9299 sleep: a conversion started and its end waking it in ADC noise reduction and idle; an interrupt pending before `sei`, `sleep` wakes it at once', () => {
  for (const sm of [0, 1]) {
    // (A0, prescaler 16, the first conversion's 25 ADC clocks; ADIE)
    const n = sleeper(sm, 'ldi r16, 0x40\n sts ADMUX, r16\n ldi r16, 0x8c\n sts ADCSRA, r16', { vectors: '.org ADCaddr\n rjmp isr' });
    n.setPin('A0', 1);
    const at = awakeAt(n, 5000);
    assert.ok(at > 400 && at < 460, `mode ${sm}: ${at}`);
    assert.equal(reg(n, 'ADCL') | reg(n, 'ADCH') << 8, 1023);
  }
  // timer 0 overflowed before `sei`: taken after `sleep` starts, not before it (it would sleep to the next overflow)
  const n = sleeper(0, `${TOV(0).setup}\n ldi r18, 0\nw: dec r18\n brne w\nv: dec r18\n brne v\nx: dec r18\n brne x\n ldi r16, 0\n out TCCR0B, r16`, TOV(0));
  const at = awakeAt(n, 20000);
  assert.ok(at !== null && at < 2400, `awake at ${at}`);
});

test('#9299 the debugger with the CPU asleep: a breakpoint after SLEEP hit once awake, Pause stops it asleep, the routine that woke it called from the SLEEP', () => {
  const src = `rjmp main\n.org PCINT2addr\n rjmp isr\n.org 0x40\nisr: inc r20\n reti
main: ldi r16, 4\n sts PCMSK2, r16\n sts PCICR, r16\n ldi r16, 1\n out SMCR, r16\n sei\n sleep\n inc r21\ndone: rjmp done`;
  const a = avrAssemble(src, { file: 'p.asm' }), after = a.labels.done - 1;
  assert.deepEqual(a.errors, []);
  const n = new AvrNode({ firmware: { name: 'p.hex', data: a.hex, breaks: [{ addr: after, file: 'p.asm', line: 1 }, { addr: a.labels.isr, file: 'p.asm', line: 2 }] } });
  n.setPin('D2', 1);
  n.advanceTo(cycles(1000));
  assert.equal(n.takeBreak(), null, 'asleep before it: not hit');
  n.pause();
  n.advanceTo(cycles(1100));
  assert.equal(n.takeBreak()?.pc, after, 'paused asleep');
  n.resume();
  n.advanceTo(cycles(2000));
  assert.equal(n.takeBreak(), null);
  n.setPin('D2', 0);
  n.advanceTo(cycles(3000));
  assert.equal(n.takeBreak()?.pc, a.labels.isr, 'its routine\'s breakpoint, the first after the wake-up');
  assert.equal(n.dbg.frames.at(-1).from, after - 1, 'called from the SLEEP');
  n.resume();
  n.advanceTo(cycles(4000));
  assert.deepEqual([n.takeBreak()?.pc, n.cpu.data[20]], [after, 1]);
});

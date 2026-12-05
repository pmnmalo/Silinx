// The MSP430 emulator's Timer_A (#6648, packages/silinx-msp430/src/timer-a.js), against SLAU144 chapter 12 and SLAU445
// chapter 13: up mode's period (TAxCCR0 + 1 counts) and its CCR0 interrupt; PWM with OUTMOD 7 on a pin (set at EQU0,
// reset at EQU1: CCR1 + 1 counts high of CCR0 + 1); continuous mode's TAIFG through TAxIV (the G2553's 0x0A, the
// FR2433's 0x0E) every 65536 counts; up/down mode's 2 × TAxCCR0; a capture of a pin's rising edges, COV when one is not
// read; a capture by CCIS; the FR2433's dividers (ID and TAxEX0's IDEX); a timer on ACLK counting in LPM3, one on SMCLK
// stopped there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, cpuWith } from './msp430-lib.mjs';

// the G2553 at 1 MHz (its calibration), as a program sets it
const MHZ1 = '\tmov.b &0x10FF, &0x0057\n\tmov.b &0x10FE, &0x0056\n';
const G = { ctl: '&0x0160', cctl0: '&0x0162', cctl1: '&0x0164', r: '&0x0170', ccr0: '&0x0172', ccr1: '&0x0174', iv: '&0x012E', v0: '0xFFF2', v1: '0xFFF0' };
const F = { ctl: '&0x0380', cctl0: '&0x0382', ccr0: '&0x0392', iv: '&0x03AE', v0: '0xFFF8', v1: '0xFFF6', t1ctl: '&0x03C0', t1cctl1: '&0x03C4', t1ccr0: '&0x03D2', t1ccr1: '&0x03D4', t1ex0: '&0x03E0' };
const until = (cpu, at, limit = 1e6) => { const s = cpu.cycles; while (cpu.pc !== at && cpu.cycles - s < limit) cpu.step(); assert.equal(cpu.pc, at); };

test('#6648 the G2553\'s Timer0_A3 in up mode from SMCLK at 1 MHz: its CCR0 interrupt every TA0CCR0 + 1 = 1000 µs', () => {
  const { cpu, symbols } = cpuWith(G2553, `${MHZ1}
      mov #999, ${G.ccr0}
      mov #0x0010, ${G.cctl0}     ; CCIE
      mov #0x0210, ${G.ctl}       ; TASSEL_2 (SMCLK), MC_1 (up)
      bis #0x18, SR               ; LPM0 with GIE
      jmp $
isr:  inc R10
      reti`, { vectors: `\t.org ${G.v0}\n\t.word isr`, init: true });
  const times = [];
  for (let i = 0; i < 4; i++) { until(cpu, symbols.get('isr')); times.push(cpu.clocks.seconds()); cpu.step(); }
  for (let i = 1; i < 4; i++) assert.ok(Math.abs(times[i] - times[i - 1] - 0.001) < 1e-9, `${times[i] - times[i - 1]} s`);
  assert.equal(cpu.timers[0].name, 'Timer0_A3');
  assert.equal(cpu.bus.read16(0x0162) & 1, 0, 'CCIFG0 cleared by the interrupt\'s acceptance');
});

test('#6648 the G2553\'s PWM on P1.6 (TA0.1, OUTMOD 7): high CCR1 + 1 counts of every CCR0 + 1; OUTMOD 0 drives the OUT bit', () => {
  const { cpu } = cpuWith(G2553, `${MHZ1}
      bis.b #0x40, &0x0022        ; P1.6 an output
      bis.b #0x40, &0x0026        ; P1SEL: TA0.1
      mov #999, ${G.ccr0}
      mov #0x00E0, ${G.cctl1}     ; OUTMOD_7, reset/set
      mov #250, ${G.ccr1}
      mov #0x0210, ${G.ctl}
      bis #0x10, SR               ; LPM0
      jmp $`, { init: true });
  const edges = [];
  cpu.ports.onChange((pin, v) => { if (pin === 'P1.6') edges.push([v, Math.round(cpu.clocks.seconds() * 1e6)]); });
  cpu.run(5000);
  const rises = edges.filter(([v]) => v === 1).map(([, t]) => t), falls = edges.filter(([v]) => v === 0).map(([, t]) => t);
  assert.ok(rises.length >= 4);
  for (let i = 1; i < rises.length; i++) assert.equal(rises[i] - rises[i - 1], 1000, 'the period: CCR0 + 1 counts');
  const high = falls.find((t) => t > rises[0]) - rises[0];
  assert.equal(high, 251, 'set at TAR = CCR0, reset at TAR = CCR1: CCR1 + 1 counts');
  assert.deepEqual(cpu.timers[0].outputs.length, 3);
  // OUTMOD 0: the OUT bit
  cpu.bus.write16(0x0164, 0x0004);
  assert.equal(cpu.ports.driven('P1.6'), 1);
  cpu.bus.write16(0x0164, 0x0000);
  assert.equal(cpu.ports.driven('P1.6'), 0);
});

test('#6648 the G2553\'s continuous mode: TAIFG every 65536 counts, through TA0IV (0x0A, the flag cleared by its read); up/down mode: every 2 × TA0CCR0', () => {
  for (const [mc, ccr0, period] of [['0x0222', 0, 65536], ['0x0232', 100, 200]]) {
    const { cpu, symbols } = cpuWith(G2553, `${MHZ1}
      mov #${ccr0}, ${G.ccr0}
      mov #${mc}, ${G.ctl}        ; SMCLK, MC_2 or MC_3, TAIE
      bis #0x18, SR
      jmp $
isr:  mov ${G.iv}, R11
      inc R10
      reti`, { vectors: `\t.org ${G.v1}\n\t.word isr`, init: true });
    const times = [];
    for (let i = 0; i < 3; i++) { until(cpu, symbols.get('isr')); times.push(cpu.clocks.seconds()); cpu.step(); cpu.step(); }
    assert.equal(cpu.r[11], 0x0a, 'TA0IV: TAIFG');
    for (let i = 1; i < 3; i++) assert.ok(Math.abs(times[i] - times[i - 1] - period / 1e6) < 1e-9, `${mc}: ${times[i] - times[i - 1]} s`);
    assert.equal(cpu.bus.read16(0x0160) & 1, 0, 'TAIFG cleared by TA0IV\'s read');
  }
});

test('#6648 the G2553\'s capture: P1.1\'s rising edges (TA0.CCI0A) copy TA0R into TA0CCR0, COV when one was not read; a capture by CCIS', () => {
  const { cpu } = cpuWith(G2553, `${MHZ1}
      bis.b #0x02, &0x0026        ; P1SEL: P1.1 TA0.CCI0A (an input)
      mov #0x4100, ${G.cctl0}     ; CM_1 (rising), CCIS_0 (CCI0A), CAP
      mov #0x0220, ${G.ctl}       ; SMCLK, continuous
      jmp $                       ; (awake: run() steps it, not to the timer's next event)
`, { init: true });
  cpu.run(500);
  cpu.ports.setInput('P1.1', 0);
  cpu.run(300);
  cpu.ports.setInput('P1.1', 1);
  const first = cpu.bus.read16(0x0172), count = cpu.timers[0].count;
  assert.ok(count - first <= 1 && first > 300, `${first} ${count}`);
  assert.equal(cpu.bus.read16(0x0162) & 0x0003, 0x0001, 'CCIFG, no COV');
  assert.equal(cpu.bus.read16(0x0162) & 0x0008, 0x0008, 'CCI: the input\'s level');
  cpu.ports.setInput('P1.1', 0);
  cpu.run(200);
  cpu.ports.setInput('P1.1', 1);
  assert.ok(cpu.bus.read16(0x0172) - first >= 200);
  assert.equal(cpu.bus.read16(0x0162) & 0x0003, 0x0003, 'COV: the first capture not read');
  // CCIS from GND to VCC: the program's own capture
  cpu.bus.write16(0x0162, 0x6100);
  const before = cpu.bus.read16(0x0172);
  cpu.run(100);
  cpu.bus.write16(0x0162, 0x7100);
  assert.ok(cpu.bus.read16(0x0172) > before);
});

test('#6648 the FR2433\'s Timer1_A3 PWM on P1.5 (TA1.1, P1SEL1) divided by ID /2 and TA1EX0 /2; Timer0_A3\'s TAIFG through TA0IV, 0x0E', () => {
  const { cpu } = cpuWith(FR2433, `
      bis.b #0x20, &0x0204        ; P1.5 an output
      bis.b #0x20, &0x020C        ; P1SEL1: TA1.1
      bic #1, &0x0130             ; LOCKLPM5 cleared
      mov #1, ${F.t1ex0}          ; IDEX /2
      mov #99, ${F.t1ccr0}
      mov #0x00E0, ${F.t1cctl1}
      mov #24, ${F.t1ccr1}
      mov #0x0250, ${F.t1ctl}     ; SMCLK, ID /2, up
      bis #0x10, SR
      jmp $`, { init: true });
  const edges = [];
  cpu.ports.onChange((pin, v) => { if (pin === 'P1.5') edges.push([v, cpu.cycles]); });
  cpu.run(3000);
  const rises = edges.filter(([v]) => v === 1).map(([, t]) => t);
  assert.ok(rises.length >= 3);
  for (let i = 1; i < rises.length; i++) assert.equal(rises[i] - rises[i - 1], 400, 'period: (CCR0 + 1) × 4 SMCLK cycles (SMCLK is MCLK)');
  const fall = edges.find(([v, t]) => v === 0 && t > rises[0])[1];
  assert.equal(fall - rises[0], 100, '(CCR1 + 1) × 4');
  assert.equal(cpu.timers.map((t) => t.name).join(' '), 'Timer0_A3 Timer1_A3 Timer2_A2 Timer3_A2');
  // Timer0_A3, continuous with TAIE: TA0IV's 0x0E
  const { cpu: t0, symbols } = cpuWith(FR2433, `
      mov #0x0222, ${F.ctl}
      bis #0x18, SR
      jmp $
isr:  mov ${F.iv}, R11
      reti`, { vectors: `\t.org ${F.v1}\n\t.word isr`, init: true });
  until(t0, symbols.get('isr'));
  t0.step();
  assert.equal(t0.r[11], 0x0e);
});

test('#6648 a timer on ACLK counts on in LPM3 (its interrupt wakes the CPU); one on SMCLK stops there', () => {
  for (const [tassel, wakes] of [['0x0110', true], ['0x0210', false]]) {
    const { cpu } = cpuWith(G2553, `
      mov #327, ${G.ccr0}
      mov #0x0010, ${G.cctl0}
      mov #${tassel}, ${G.ctl}    ; ACLK or SMCLK, up
      bis #0xD8, SR               ; LPM3 with GIE
      jmp $
isr:  inc R10
      reti`, { vectors: `\t.org ${G.v0}\n\t.word isr`, init: true });
    cpu.run(200000);
    if (wakes) assert.ok(cpu.r[10] >= 10 && Math.abs(cpu.clocks.seconds() / cpu.r[10] - 0.01) < 0.002, `${cpu.r[10]} interrupts`);
    else assert.deepEqual([cpu.r[10], cpu.step(), cpu.sleeping], [0, 0, true]);
  }
});

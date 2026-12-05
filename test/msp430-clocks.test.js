// The MSP430 emulator's clocks and watchdog (#6648, packages/silinx-msp430/src/clocks.js, wdt.js): the G2553's Basic
// Clock Module+ (its reset DCO, the calibration constants in segment A, the dividers, ACLK from the crystal or the VLO)
// and the FR2433's Clock System (the FLL's DCOCLKDIV, 1 MHz from reset, 16 MHz as TI's examples set it); the low-power
// modes' clocks stopped; the watchdog: its reset when not held, WDTCNTCL keeping it off, WDTHOLD, its interval mode's
// interrupt at ACLK's 250 ms; each against the user's guides' formulas, the reset said in the log, exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, DEVICES, WDTCTL, cpuWith, runToSleep } from './msp430-lib.mjs';
import { G2553_CALIBRATION, g2553Dco } from '../packages/silinx-msp430/src/clocks.js';

const hex = (v) => `0x${v.toString(16)}`;
const WDTIFG = 0x01;

test('#6648 the G2553\'s clocks: reset DCO about 1.1 MHz, its calibration constants in segment A, 1 MHz and 16 MHz from them, the dividers, ACLK', () => {
  const { cpu } = cpuWith(G2553, `
    mov.b &0x10FF, &0x0057      ; BCSCTL1 = CALBC1_1MHZ
    mov.b &0x10FE, &0x0056      ; DCOCTL = CALDCO_1MHZ
    mov.b #0x8F, &0x0057        ; CALBC1_16MHZ, CALDCO_16MHZ
    mov.b #0x95, &0x0056
    mov.b #0x36, &0x0058        ; BCSCTL2: DIVM /8, DIVS /8 (SELS 0)
    mov.b #0x20, &0x0053        ; BCSCTL3: LFXT1S 2, the VLO
    jmp $`);
  const f = (n) => cpu.clocks.freq(n);
  assert.equal(Math.round(f('MCLK') / 1e3), 1098, 'the reset DCO: RSEL 7, DCO 3, about 1.1 MHz');
  assert.deepEqual([f('SMCLK'), f('ACLK')], [f('MCLK'), 32768]);
  assert.deepEqual(G2553_CALIBRATION.map((c) => [cpu.bus.read8(c.at), cpu.bus.read8(c.at + 1)]), [[0x95, 0x8f], [0x9a, 0x8e], [0x93, 0x8d], [0xb6, 0x86]]);
  cpu.step(); cpu.step();
  assert.equal(f('MCLK'), 1e6);
  cpu.step(); cpu.step();
  assert.equal(f('MCLK'), 16e6);
  cpu.step();
  assert.deepEqual([f('MCLK'), f('SMCLK')], [2e6, 2e6]);
  cpu.step();
  assert.equal(f('ACLK'), 12000);
  // (between the calibrations, the data sheet's steps: RSEL ×1.35, DCO ×1.08)
  assert.equal(Math.round(g2553Dco(0x87, 0xb6) / g2553Dco(0x86, 0xb6) * 100), 135);
  assert.equal(Math.round(g2553Dco(0x86, 0xd6) / g2553Dco(0x86, 0xb6) * 100), 108);
});

test('#6648 the FR2433\'s clocks: DCOCLKDIV 1.048576 MHz from reset; 16 MHz with DCORSEL 5 and FLLN 487; ACLK REFO or the VLO', () => {
  const { cpu } = cpuWith(FR2433, `
    bis #0x40, SR               ; SCG0: the FLL off while it is set
    mov #0x000A, &0x0182        ; CSCTL1 = DCORSEL_5
    mov #0x01E7, &0x0184        ; CSCTL2 = FLLD_0 + 487
    bic #0x40, SR
    mov #0x0200, &0x0188        ; CSCTL4: SELA 2, the VLO
    mov #0x0012, &0x018A        ; CSCTL5: DIVS /2, DIVM /4
    jmp $`);
  const f = (n) => cpu.clocks.freq(n);
  assert.deepEqual([f('MCLK'), f('SMCLK'), f('ACLK'), f('DCO')], [1048576, 1048576, 32768, 2097152]);
  cpu.step(); cpu.step(); cpu.step(); cpu.step();
  assert.deepEqual([f('MCLK'), f('DCO')], [488 * 32768, 488 * 32768]);
  cpu.step();
  assert.equal(f('ACLK'), 12000);
  cpu.step();
  assert.deepEqual([f('MCLK'), f('SMCLK')], [488 * 32768 / 4, 488 * 32768 / 8]);
});

for (const device of DEVICES) {
  test(`#6648 ${device}: the time in seconds at MCLK's frequencies; LPM3 stops SMCLK (its tickers), LPM4 ACLK too`, () => {
    const { cpu } = cpuWith(device, '\tjmp $', { init: true });
    const smclk = cpu.clocks.ticker(() => 'SMCLK'), aclk = cpu.clocks.ticker(() => 'ACLK');
    cpu.run(10000);
    const s = cpu.clocks.seconds();
    assert.ok(Math.abs(s - cpu.cycles / cpu.clocks.freq('MCLK')) < 1e-9);
    assert.equal(smclk.ticks(), cpu.cycles, 'SMCLK is MCLK from reset');
    assert.equal(aclk.ticks(), Math.floor((cpu.cycles * 32768) / cpu.clocks.freq('MCLK')));
    for (const [sr, stopped] of [[0xd0, ['SMCLK']], [0xf0, ['SMCLK', 'ACLK']]]) {
      cpu.r[2] = sr;
      cpu.clocks.checkStops();
      assert.deepEqual(['SMCLK', 'ACLK'].filter((n) => cpu.clocks.freq(n) === 0), stopped, hex(sr));
      assert.equal(smclk.cyclesFor(1), Infinity);
    }
  });

  test(`#6648 ${device}: the watchdog not held resets the device after 32768 SMCLK cycles; WDTIFG says so; WDTCNTCL keeps it off`, () => {
    const { cpu, symbols } = cpuWith(device, `
      mov #0x0400, R4
loop: dec R4
      jnz loop
      jmp $`);
    const start = cpu.cycles;
    while (cpu.resetCause === 'power-on' && cpu.cycles - start < 100000) cpu.step();
    assert.equal(cpu.resetCause, 'the watchdog timer expired (WDTCTL: neither held, WDTHOLD, nor cleared, WDTCNTCL, in time)');
    assert.deepEqual(cpu.log, ['reset: the watchdog timer expired (WDTCTL: neither held, WDTHOLD, nor cleared, WDTCNTCL, in time)']);
    // (it expired at its 32768th tick, the instruction then ending: the PUC after it)
    assert.ok(cpu.cycles - start >= 32768 && cpu.cycles - start < 32768 + 4 + 5, `${cpu.cycles - start} cycles`);
    assert.equal(cpu.sfr.get('WDTIFG'), true);
    assert.equal(cpu.pc, symbols.get('__start'));
    // the program that clears it in time runs on
    const { cpu: kept } = cpuWith(device, `
loop: mov #0x5A08, &${WDTCTL[device]}
      mov #2000, R4
wait: dec R4
      jnz wait
      jmp loop`);
    kept.run(200000);
    assert.deepEqual([kept.resetCause, kept.log], ['power-on', []]);
  });

  test(`#6648 ${device}: the watchdog's interval mode on ACLK (WDT_ADLY_250): its interrupt every 250 ms, WDTIFG cleared by it; held: none`, () => {
    const interval = device === FR2433 ? '0x5A3D' : '0x5A1D';   // (TI's WDT_ADLY_250: WDTPW + WDTTMSEL + WDTCNTCL + ACLK + ÷8192)
    const ie = device === FR2433 ? '&0x0100' : '&0x0000';
    const { cpu, symbols } = cpuWith(device, `
      mov #${interval}, &${WDTCTL[device]}
      bis.b #1, ${ie}             ; WDTIE
      bis #0xD8, SR               ; LPM3 with GIE
      jmp $
isr:  inc R10
      reti`, { vectors: `\t.org ${device === FR2433 ? '0xFFE6' : '0xFFF4'}\n\t.word isr`, init: true });
    const times = [];
    for (let i = 0; i < 4; i++) {
      while (cpu.pc !== symbols.get('isr')) cpu.step();
      times.push(cpu.clocks.seconds());
      cpu.step();
    }
    assert.equal(cpu.r[10], 4);
    for (let i = 1; i < 4; i++) assert.ok(Math.abs(times[i] - times[i - 1] - 0.25) < 1e-4, `${times[i] - times[i - 1]} s`);
    assert.equal(cpu.sfr.get('WDTIFG'), false, 'cleared by the interrupt\'s acceptance');
    cpu.step();   // (RETI: LPM3 again)
    assert.equal(cpu.sleeping, true);
    // held, the watchdog wakes nothing (the CPU off with nothing to wake it)
    cpu.bus.write16(WDTCTL[device], 0x5a80);
    assert.equal(cpu.step(), 0);
    assert.equal(cpu.sfr.get('WDTIFG') ? WDTIFG : 0, 0);
    assert.equal(runToSleep(cpu), 0);
  });
}

// The MSP430 emulator's ADC and RTC counter (#6648, packages/silinx-msp430/src/adc.js, rtc.js): a conversion of a pin's
// voltage against VCC (round(1023 × V / 3.3)) and against the internal 1.5 V reference, left justified (DF), the 8-bit
// result (the FR2433's ADCRES 0), the temperature sensor's line, its interrupt and ADCIV; repeated conversions (CONSEQ 2
// with MSC); the FR2433's RTC counter on XT1 interrupting each second (RTCMOD 32767), RTCIV clearing its flag, RTCSR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, cpuWith } from './msp430-lib.mjs';

test('#6648 the G2553\'s ADC10: P1.4 (A4) against VCC and the 1.5 V reference, left justified; the temperature sensor; its interrupt', () => {
  const { cpu } = cpuWith(G2553, `
      mov #0x4000, &0x01B2        ; ADC10CTL1: INCH_4
      bis.b #0x10, &0x004A        ; ADC10AE0: A4
      mov #0x0018, &0x01B0        ; ADC10ON, ADC10IE
      bis #0x0003, &0x01B0        ; ENC, ADC10SC
      bis #0x18, SR
      jmp $
isr:  mov &0x01B4, R10
      reti`, { vectors: '\t.org 0xFFEA\n\t.word isr', init: true });
  cpu.adc.setInput('P1.4', 1.65);
  cpu.run(2000);
  assert.equal(cpu.r[10], Math.round((1023 * 1.65) / 3.3));
  assert.equal(cpu.bus.read16(0x01b0) & 0x04, 0, 'ADC10IFG cleared by the interrupt\'s acceptance');
  // the internal 1.5 V reference (SREF_1, REFON), left justified (ADC10DF)
  const conv = (ctl0, ctl1) => {
    cpu.bus.write16(0x01b0, 0);
    cpu.bus.write16(0x01b2, ctl1);
    cpu.bus.write16(0x01b0, ctl0);
    cpu.bus.write16(0x01b0, ctl0 | 3);
    assert.equal(cpu.bus.read16(0x01b2) & 1, 1, 'ADC10BUSY');
    cpu.run(2000);
    return cpu.bus.read16(0x01b4);
  };
  cpu.adc.setInput('P1.4', 0.75);
  assert.equal(conv(0x2030, 0x4000), 512);
  assert.equal(conv(0x2030, 0x4200), 512 << 6);
  cpu.adc.temperature = 30;
  assert.equal(conv(0x2030, 0xa000), Math.round((1023 * (0.986 + 0.00355 * 30)) / 1.5), 'INCH_10: VTEMP = 0.986 V + 3.55 mV/°C');
  assert.equal(conv(0x0010, 0xb000), Math.round(1023 / 2), 'INCH_11: (VCC - VSS) / 2');
  assert.throws(() => cpu.adc.setInput('P2.0', 1), /^Error: ADC10's inputs are P1\.0 to P1\.7 \(A0 to A7\), not P2\.0$/);
});

test('#6648 the FR2433\'s ADC: A1 at 10 and 8 bits, ADCIV 0x0C; repeated conversions with CONSEQ 2 and MSC', () => {
  const { cpu } = cpuWith(FR2433, `
      mov #0x0010, &0x0700        ; ADCON
      mov #0x0001, &0x070A        ; ADCINCH_1
      mov #0x0001, &0x071A        ; ADCIE0
      bis #0x0003, &0x0700        ; ADCENC, ADCSC
      bis #0x18, SR
      jmp $
isr:  mov &0x071E, R11            ; ADCIV
      mov &0x0712, R10
      reti`, { vectors: '\t.org 0xFFDE\n\t.word isr', init: true });
  cpu.adc.setInput('P1.1', 2.2);
  cpu.run(2000);
  assert.deepEqual([cpu.r[11], cpu.r[10]], [0x0c, Math.round((1023 * 2.2) / 3.3)]);
  // 8 bits (ADCRES 0)
  cpu.bus.write16(0x0704, 0);
  cpu.bus.write16(0x0700, 0x0013);
  cpu.run(2000);
  assert.equal(cpu.r[10], Math.round((255 * 2.2) / 3.3));
  // CONSEQ 2 with MSC: converting again while ENC stays set
  cpu.bus.write16(0x071a, 0);
  cpu.bus.write16(0x0704, 0x0010);
  cpu.bus.write16(0x0702, 0x0004);
  cpu.bus.write16(0x0700, 0x0093);
  const results = [];
  for (const v of [0.5, 1.0, 1.5]) { cpu.adc.setInput('P1.1', v); cpu.run(500); results.push(cpu.bus.read16(0x0712)); }
  assert.deepEqual(results, [0.5, 1.0, 1.5].map((v) => Math.round((1023 * v) / 3.3)));
});

test('#6648 the FR2433\'s RTC counter on XT1: its interrupt each second (RTCMOD 32767), RTCIV 2 clearing RTCIFG; RTCSR', () => {
  const { cpu, symbols } = cpuWith(FR2433, `
      mov #32767, &0x0308         ; RTCMOD
      mov #0x2042, &0x0300        ; RTCSS_XT1CLK, RTCSR, RTCIE
      bis #0xD8, SR               ; LPM3 with GIE
      jmp $
isr:  mov &0x0304, R11
      inc R10
      reti`, { vectors: '\t.org 0xFFE8\n\t.word isr', init: true });
  const times = [];
  for (let i = 0; i < 3; i++) { while (cpu.pc !== symbols.get('isr')) cpu.step(); times.push(cpu.clocks.seconds()); cpu.step(); cpu.step(); }
  assert.equal(cpu.r[11], 2);
  for (let i = 1; i < 3; i++) assert.ok(Math.abs(times[i] - times[i - 1] - 1) < 1e-6, `${times[i] - times[i - 1]} s`);
  assert.equal(cpu.bus.read16(0x0300) & 1, 0, 'RTCIFG cleared by RTCIV\'s read');
  cpu.bus.write16(0x0300, 0x2042);
  assert.equal(cpu.rtc.count, 0, 'RTCSR: the counter cleared');
});

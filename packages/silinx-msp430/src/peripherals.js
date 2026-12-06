// silinx-msp430 - a device's peripherals (#6648), attached to its CPU in the order they need one another: the clocks
// (clocks.js), the special function registers' flags (sfr.js), the watchdog (wdt.js), the ports (ports.js), the timers
// (timer-a.js), the UARTs (uart.js, their SPI mode too), the USCI_B0's or eUSCI_B0's SPI and I²C (usci-b.js), the ADC
// (adc.js), the G2553's Comparator_A+ (comparator.js), the FR2433's RTC counter (rtc.js) and multiplier (mpy32.js), the
// G2553's flash controller (flash.js); and their resets, in the order a reset needs them.

import { attachClocks } from './clocks.js';
import { attachSfr } from './sfr.js';
import { attachWdt } from './wdt.js';
import { attachPorts } from './ports.js';
import { attachTimers } from './timer-a.js';
import { attachUarts } from './uart.js';
import { attachUsciB } from './usci-b.js';
import { attachAdc } from './adc.js';
import { attachComparator } from './comparator.js';
import { attachRtc } from './rtc.js';
import { attachMpy32 } from './mpy32.js';
import { attachFlash } from './flash.js';

export function attachPeripherals(cpu) {
  attachClocks(cpu);
  attachSfr(cpu);
  attachWdt(cpu);
  attachPorts(cpu);
  attachTimers(cpu);
  attachUarts(cpu);
  attachUsciB(cpu);
  attachAdc(cpu);
  if (!cpu.device.x) attachComparator(cpu);
  if (cpu.device.x) { attachRtc(cpu); attachMpy32(cpu); } else attachFlash(cpu);
  // (the G2553's LFXT1 with no crystal: OFIFG set again whenever the program clears it)
  if (!cpu.device.x) cpu.sfr.onWrite('OFIFG', () => { if (cpu.clocks.lfxt1Fault()) cpu.sfr.set('OFIFG'); });
}

/** A reset's (a power-on's or a PUC's): the peripherals' events dropped, their flags, registers and pins to their reset
 *  values (the watchdog counting again). */
export function resetPeripherals(cpu, powerOn) {
  cpu.clockEvents.length = 0;
  cpu.clocks.restart(powerOn);
  cpu.sfr.reset(powerOn);
  cpu.bus.resetRegisters();
  for (const t of cpu.timers) t.reset();
  cpu.adc.reset();
  cpu.rtc?.reset();
  cpu.mpy32?.reset();
  cpu.flash?.reset(powerOn);
  cpu.ports.reset(powerOn);
}

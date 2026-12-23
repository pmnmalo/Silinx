// The console's line of what a run's devices do not simulate (#5499), as each engine a usability test runs says it: written
// out here, not read from the engines, so that a changed note is seen. Said once a project, at its first run on that
// engine: after "compiling…" and before the FPGAs' clocks; `ids`: the devices of the engine, in the bench's order.
const line = (omits) => (...ids) => `${ids.join(', ')}: not simulated: ${omits}.`;

export const NOT_SIMULATED = {
  compiled: line('the gates\' and wires\' delays; clocks other than the main one'),
  event: line('the board\'s clocks other than the main one; the speed of the board: it is for short windows'),
  circuit: line('a digital net\'s voltages, currents, rise and fall times: its levels only'),
  avr: line('SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal'),
  esp32: line('interrupts (Pin.irq), analog voltages, SPI and I²C peripheral modes, Wi-Fi but through the bench\'s network cables, the real firmware'),
  microbit: line('audio frames (audio.play of an AudioFrame), speech, interrupts, the real firmware'),
  pico: line('the second core (_thread), SPI\'s and I²C\'s peripheral modes (rp2040js: masters only), I²C\'s clock stretching, the flash\'s file system kept between runs'),
  stm32: line('SPI1\'s and I2C1\'s slave modes, their CRC and PEC, SMBus, the other SPIs and I²Cs, DMA, the RTC, the watchdogs, the low-power modes\' clocks: each said (the peripherals\' registers read 0)'),
  msp430: line('SPI\'s and I²C\'s slave modes, the FR2433\'s CRC, the LPMx.5 modes'),
  pic24: line('the PMP\'s pin waveforms; SPI\'s and I²C\'s slave modes'),
};

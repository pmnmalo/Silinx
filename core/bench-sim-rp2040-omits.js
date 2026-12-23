// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What an RP2040 node's program uses that rp2040js leaves out, said once a run (#5499; the node: core/bench-sim-rp2040.js,
// its notes RP2040_FIDELITY…): the second core, the SPI and the I²C as a peripheral, a C program's USB port. The
// registers' writes watched, each then rp2040js's own.
//
// Isomorphic ES module, no DOM.

const PSM = 0x40010, FRCE_OFF = 0x004;
const SIO_FIFO_WR = 0x054, SIO_FIFO_RD = 0x058, FIFO_WORDS = 8;
const SSPCR1 = 0x004, MS = 1 << 2;
const IC_CON = 0x000, MASTER_MODE = 1, SLAVE_DISABLE = 1 << 6;
const USB_MAIN_CTRL = 0x040;

/** The registers of `node` (an Rp2040Node, its `mcu` made) watched: a use of what its engine leaves out a warning of its
 *  log, once. */
export function watchOmitted(node) {
  const { mcu } = node, said = new Set();
  const say = (key, text) => { if (said.has(key)) return; said.add(key); node.log.push({ kind: 'warning', time: node.time, text }); };
  const onWrite = (periph, seen) => {
    const own = periph.writeUint32.bind(periph);
    periph.writeUint32 = (offset, value) => { seen(offset, value); own(offset, value); };
  };
  // (core 1's start is sent through the SIO's FIFO, emptied first: rp2040js's never reads empty, so the program reads it for
  // ever, more than its 8 words since core 1's reset; a REPL's soft reset resets core 1 alone and reads one)
  const core1 = () => say('core1', 'the second core is not simulated: a program that starts it (_thread, multicore_launch_core1) waits for it for ever');
  let reads = 0;
  onWrite(mcu.peripherals[PSM], o => { if (o === FRCE_OFF) reads = 0; });
  onWrite(mcu.sio, o => { if (o === SIO_FIFO_WR) core1(); });
  const read = mcu.sio.readUint32.bind(mcu.sio);
  mcu.sio.readUint32 = offset => { if (offset === SIO_FIFO_RD && ++reads > FIFO_WORDS) core1(); return read(offset); };
  mcu.spi.forEach((p, k) => onWrite(p, (o, v) => { if (o === SSPCR1 && v & MS) say(`spi${k}`, `SPI${k} as a peripheral (SSPCR1's MS) is not simulated: it answers no master`); }));
  mcu.i2c.forEach((p, k) => onWrite(p, (o, v) => { if (o === IC_CON && !(v & MASTER_MODE && v & SLAVE_DISABLE)) say(`i2c${k}`, `I2C${k} as a peripheral (IC_CON's MASTER_MODE and IC_SLAVE_DISABLE) is not simulated: it answers no master`); }));
  // (MicroPython's and CircuitPython's own USB is their console's)
  if (node.runtime === 'c') onWrite(mcu.usbCtrl, (o, v) => { if (o === USB_MAIN_CTRL && v & 1) say('usb', 'the USB port of a C program is not simulated: no computer is connected to it'); });
}

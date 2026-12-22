// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The device classes (#7899, docs/SPECIFICATION.md "The device classes"): what kinds of device a bench holds, in one
// registry that the other modules ask. A class holds its sub-classes: an FPGA's and a co-design device's are families
// (core/devices.js FAMILIES), a microcontroller's its architectures (core/bench-doc.js MCU_BOARDS' `arch`). A board or a
// chip names its sub-class, and so its class. A new family or architecture is a row here (test/device-classes.test.js:
// every family, every board's architecture has one). Data alone, nothing imported, so that any module may read it.
// Isomorphic module.
//
//   name   the class, or the sub-class, as said to a user
//   node   the kind of node its devices are on a bench (core/bench-doc.js NODE_KINDS)
//   langs  the base languages its devices' folders take, the first the default; a sub-class's own (`langs` of its row)
//          those its boards take of them, the first their default
//   subs   its sub-classes, by their ids
// (the co-design devices a class of their own, not an FPGA with a field, the maintainer's, 2026-12-08: on the bench an FPGA
// node, its fabric, with its processing system beside it, core/zynq-ps.js; the DE1-SoC's and the DE10-Nano's Cyclone V an
// FPGA: Silinx offers nothing for its processor)

/** The device classes, by their ids. */
export const DEVICE_CLASSES = {
  fpga: {
    name: 'FPGA', node: 'fpga', langs: ['vhdl', 'verilog'],
    subs: { spartan3: {}, spartan3e: {}, spartan3a: {}, spartan3adsp: {}, spartan6: {}, virtex4: {}, virtex5: {}, virtex6: {}, artix7: {}, spartan7: {}, kintex7: {},
      ice40: {}, ecp5: {}, gowin: {}, gatemate: {}, machxo2: {}, machxo3: {}, crosslinknx: {}, certusnx: {}, max10: {}, cyclone4e: {}, cyclone5: {} },
  },
  mcu: {
    name: 'Microcontroller', node: 'mcu', langs: ['c', 'cpp', 'micropython'],
    subs: {
      avr: { langs: ['c', 'cpp'] },   // (#9619)
      pic24: { langs: ['c'] },
      rp2040: { langs: ['micropython', 'c'] },   // (its C too, #9231)
      rp2350: { langs: ['micropython'] },
      esp32: { langs: ['micropython'] },
      nrf52: { langs: ['micropython'] },
      stm32: { langs: ['c'] },
      msp430: { langs: ['c'] },
    },
  },
  // (its processing system's program is C, its fabric's sources the base language: core/zynq-ps.js)
  codesign: { name: 'Co-design device', node: 'fpga', langs: ['vhdl', 'verilog'], subs: { zynq: {} } },
};

/** The class of the sub-class `sub` (a family's id, an architecture's): 'fpga', 'mcu', 'codesign', or null for none. */
export const classOf = (sub) => Object.keys(DEVICE_CLASSES).find((c) => Object.hasOwn(DEVICE_CLASSES[c].subs, sub ?? '')) ?? null;

/** The base languages the boards of the architecture `arch` take, the first their default; undefined: no
 *  microcontroller's. */
export const archLangs = (arch) => (classOf(arch) === 'mcu' ? DEVICE_CLASSES.mcu.subs[arch].langs : undefined);
/** Whether the boards of the architecture `arch` run MicroPython. */
export const runsPython = (arch) => !!archLangs(arch)?.includes('micropython');

/** The places of a project that hold sources and are no device: the bench (its own modules), the Library (the devices'
 *  shared ones). A node that is one says so by a field of the place's name. */
export const PLACES = ['bench', 'library'];

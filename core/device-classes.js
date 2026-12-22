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
//   sources  the types New Source makes in its folder, as new_source names them, in New Source's order (no constraints
//          file: I/O Pin Planning makes it, #5642); a microcontroller's in its architecture's row, as the four below
//   imports  the files Import Source takes, by their names' ends (one with a capital letter, its case too: a sketch's .S is
//          gcc's preprocessed assembly, a .s not compiled); 'constraints': its family's constraints file (core/source-types.js)
//   exts   a source type's file's end of its own ({ assembly: '.s' })
//   views  the views a drawing shows beside it: { gates (its gate-level schematic), hdl }; none: its program only
//   text   the kind of device in a sentence
//   subs   its sub-classes, by their ids
// (the co-design devices a class of their own, not an FPGA with a field, the maintainer's, 2026-12-08: on the bench an FPGA
// node, its fabric, with its processing system beside it, core/zynq-ps.js; the DE1-SoC's and the DE10-Nano's Cyclone V an
// FPGA: Silinx offers nothing for its processor)

// the drawings a microcontroller's program is generated from (#5486: core/reactive-from.js REACTIVE_KINDS)
const CPU_DRAWINGS = ['fsm', 'asm', 'petri', 'boolean'];
const DRAWING = '.json';
const HDL = ['.v', '.sv', '.vh', '.vhd', '.vhdl'];
// (Silinx HLS's C and C++ and their headers, #6097, with the memory files)
const HLS = ['.mem', '.hex', '.c', '.cpp', '.h', '.hpp'];
// a C program's, its GNU assembly (.S preprocessed), a firmware made elsewhere (#6647, #6648: core/bench-plan.js nodeStm32, nodeMsp430)
const GCC = ['.c', '.h', '.s', '.S', '.hex'], GNU_ASM = { assembly: '.s' };
// MicroPython's file system's files: its modules and data files (core/micropython-files.js, #6098, #6112)
const PY = ['.py', '.toml', '.txt', '.csv'];
// its drawings beside their gate-level schematic and their HDL (#6157): hardware's; a microcontroller's its program alone
const HARDWARE = { gates: true, hdl: true };

const FPGA = {
  // (no circuit, #8042, the maintainer's: a circuit is the bench's, the Library's or a project's with no device, never
  // inside an FPGA's design; ps: a Zynq board's PS program, #4686)
  sources: ['boolean', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'clock_manager', 'block_memory', 'xadc', 'test_bench', 'mem', 'lab', 'c', 'cpp', 'ps', 'package'],
  imports: [...HDL, 'constraints', ...HLS, DRAWING],
  views: HARDWARE, text: 'an FPGA',
};

/** The device classes, by their ids. */
export const DEVICE_CLASSES = {
  fpga: {
    name: 'FPGA', node: 'fpga', langs: ['vhdl', 'verilog'], ...FPGA,
    subs: { spartan3: {}, spartan3e: {}, spartan3a: {}, spartan3adsp: {}, spartan6: {}, virtex4: {}, virtex5: {}, virtex6: {}, artix7: {}, spartan7: {}, kintex7: {},
      ice40: {}, ecp5: {}, gowin: {}, gatemate: {}, machxo2: {}, machxo3: {}, crosslinknx: {}, certusnx: {}, max10: {}, cyclone4e: {}, cyclone5: {} },
  },
  mcu: {
    name: 'Microcontroller', node: 'mcu', langs: ['c', 'cpp', 'micropython'],
    subs: {
      // (imports: what arduino-cli compiles of a sketch's folder, core/avr-compile.js firmwareSources, #6094)
      avr: { text: 'an AVR (Arduino)', langs: ['c', 'cpp'], sources: ['sketch', 'c_source', 'cpp_source', 'assembly', ...CPU_DRAWINGS],
        imports: ['.ino', '.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.S', '.asm', '.hex', DRAWING] },
      // (its C too, #9231: a node whose language is C, its Build's; CircuitPython's drive's files too, core/bench-run.js: its
      // settings.toml, #6095)
      rp2040: { text: 'an RP2040 (Pico)', langs: ['micropython', 'c'], sources: ['python', 'c_source', 'c_header', 'assembly', ...CPU_DRAWINGS],
        imports: [...PY, ...GCC, DRAWING], exts: GNU_ASM },
      esp32: { text: 'an ESP32', langs: ['micropython'], sources: ['python', ...CPU_DRAWINGS], imports: [...PY, DRAWING] },
      rp2350: { text: 'an RP2350 (Pico 2)', langs: ['micropython'], sources: ['python', ...CPU_DRAWINGS], imports: [...PY, DRAWING] },
      // (its program alone, #6646: a drawing's generated MicroPython is the ESP32's or the Pico's machine, not microbit's)
      nrf52: { text: 'an nRF52 (micro:bit)', langs: ['micropython'], sources: ['python'], imports: ['.py', '.txt', '.csv'] },
      // (XC16's C and headers, xc16-as's assembly, .s: Compile Firmware builds them, #5482; its drawings' C, #5552; #6093)
      pic24: { text: 'a PIC24', langs: ['c'], sources: ['c_source', 'assembly', 'c_header', ...CPU_DRAWINGS],
        imports: ['.c', '.h', '.s', '.asm', '.hex', DRAWING], exts: GNU_ASM },
      // (an STM32 board's C, its headers and its GNU assembly, #6647, an MSP430 LaunchPad's, #6648: their Build's; their drawings' C, #7842)
      stm32: { text: 'an STM32', langs: ['c'], sources: ['c_source', 'c_header', 'assembly', ...CPU_DRAWINGS], imports: [...GCC, DRAWING], exts: GNU_ASM },
      msp430: { text: 'an MSP430 (LaunchPad)', langs: ['c'], sources: ['c_source', 'c_header', 'assembly', ...CPU_DRAWINGS], imports: [...GCC, DRAWING], exts: GNU_ASM },
    },
  },
  // (its processing system's program is C, its fabric's sources the base language: core/zynq-ps.js)
  codesign: { name: 'Co-design device', node: 'fpga', langs: ['vhdl', 'verilog'], ...FPGA, subs: { zynq: {} } },
};

/** The class of the sub-class `sub` (a family's id, an architecture's): 'fpga', 'mcu', 'codesign', or null for none. */
export const classOf = (sub) => Object.keys(DEVICE_CLASSES).find((c) => Object.hasOwn(DEVICE_CLASSES[c].subs, sub ?? '')) ?? null;

/** The base languages the boards of the architecture `arch` take, the first their default; undefined: no
 *  microcontroller's. */
export const archLangs = (arch) => (classOf(arch) === 'mcu' ? DEVICE_CLASSES.mcu.subs[arch].langs : undefined);
/** Whether the boards of the architecture `arch` run MicroPython. */
export const runsPython = (arch) => !!archLangs(arch)?.includes('micropython');

/** The places of a project that hold sources and are no device, by their ids: the bench (its own modules), the Library (the
 *  devices' shared ones). A node that is one says so by a field of the place's name. */
export const PLACES = {
  // (the bench's own modules, #7427: a virtual chip's, HDL or drawn; their test benches; Silinx HLS's C and C++, register
  // maps and memory files too, simulated there, #8132, the maintainer's; no constraints nor IP, a device's; a project with
  // no device's sources too: a drawing's HDL made in memory, no file, #8219)
  bench: { text: 'the bench', sources: ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'test_bench', 'mem', 'package', 'lab', 'c', 'cpp'],
    imports: [...HDL, ...HLS, DRAWING], views: HARDWARE },
  // (the Library's modules, #7428: shared by the devices and the bench, HDL or drawn; their test benches; its circuits, the
  // benches' sub-circuits, #7716)
  library: { text: 'the Library', sources: ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'test_bench', 'package'],
    imports: [...HDL, DRAWING], views: HARDWARE },
};

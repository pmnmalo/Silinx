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
//   builds  what makes its devices' image (BUILDS' ids), a microcontroller's in its architecture's row, as the next
//   programmers  what programs them (PROGRAMMERS' ids), the first its default
//   tool   a family's: the Silinx toolchain's back end that implements its parts, or some of them (core/tool-descriptors.js, by
//          its id); none: the Silinx toolchain implements none of them
//   type   an architecture's Board Type in New Project, its label the family a student knows its boards by, in the rows'
//          order; none: its boards are another's type (core/bench-doc.js MCU_BOARDS' `type`: a Pico 2's the Pico's)
//   buses  the buses an interface of its boards can be added for, as their master (core/bench-node.js interfaceAdds)
//   usbUart  the UART behind its boards' USB serial port (a board's own `usbUart` first); none: no such port, or a REPL's
//   firmware  what its node with none lacks, as the bench's check says it (core/bench-build.js)
//   subs   its sub-classes, by their ids
//   chips  in an architecture's row: its chips whose programs are not all its others', by their ids (a board's `chip`), each
//          with what it has of its own, the rest its architecture's. A device's kind (mcuKind) is such a chip's id, else its architecture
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

// the buses' masters (an STM32's SPI1 and I2C1, #9039; a Pico's, #9095; an MSP430 LaunchPad's, #7360, #10565)
const BUSES = ['spi', 'i2c'];
const PY_PROGRAM = 'program: a .py of the project (MicroPython)', ANY_FIRMWARE = 'firmware: a .hex or an .elf of the project',
  BUILT_FIRMWARE = 'firmware: a .hex of the project (its Build\'s) or an .elf';

const FPGA = {
  // (no circuit, #8042, the maintainer's: a circuit is the bench's, the Library's or a project's with no device, never
  // inside an FPGA's design; ps: a Zynq board's PS program, #4686)
  sources: ['boolean', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'clock_manager', 'block_memory', 'xadc', 'test_bench', 'mem', 'lab', 'c', 'cpp', 'ps', 'package'],
  imports: [...HDL, 'constraints', ...HLS, DRAWING],
  views: HARDWARE, text: 'an FPGA', builds: ['silinx'], programmers: ['jtag'],
};

/** The device classes, by their ids. */
export const DEVICE_CLASSES = {
  fpga: {
    name: 'FPGA', node: 'fpga', langs: ['vhdl', 'verilog'], ...FPGA,
    subs: { spartan3: {}, spartan3e: { tool: 'silinx' }, spartan3a: {}, spartan3adsp: {}, spartan6: { tool: 'silinx' }, virtex4: {}, virtex5: {}, virtex6: {}, artix7: { tool: 'silinx-xc7' }, spartan7: { tool: 'silinx-xc7' }, kintex7: {},
      ice40: { tool: 'silinx-ice40' }, ecp5: { tool: 'silinx-ecp5' }, gowin: { tool: 'silinx-gowin' }, gatemate: { tool: 'silinx-gatemate' },
      machxo2: { tool: 'silinx-machxo2' }, machxo3: { tool: 'silinx-machxo2' }, crosslinknx: { tool: 'silinx-nexus' }, certusnx: { tool: 'silinx-nexus' },
      max10: {}, cyclone4e: {}, cyclone5: { tool: 'silinx-mistral' } },
  },
  mcu: {
    name: 'Microcontroller', node: 'mcu', langs: ['c', 'cpp', 'micropython'],
    subs: {
      // (imports: what arduino-cli compiles of a sketch's folder, core/avr-compile.js firmwareSources, #6094)
      avr: { text: 'an AVR (Arduino)', type: 'Arduino', buses: BUSES, usbUart: 'Serial', firmware: ANY_FIRMWARE,
        langs: ['c', 'cpp'], builds: ['avr-gcc', 'arduino-cli', 'avr-asm'], programmers: ['avrdude'], sources: ['sketch', 'c_source', 'cpp_source', 'assembly', ...CPU_DRAWINGS],
        imports: ['.ino', '.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.S', '.asm', '.hex', DRAWING] },
      // (XC16's C and headers, xc16-as's assembly, .s: Compile Firmware builds them, #5482; its drawings' C, #5552; #6093)
      pic24: { text: 'a PIC24', type: 'PIC24', buses: BUSES, usbUart: 'UART', firmware: 'firmware: a .hex of the project (XC16\'s)',
        builds: ['pic24-asm', 'xc16'], programmers: ['pickit'], langs: ['c'], sources: ['c_source', 'assembly', 'c_header', ...CPU_DRAWINGS],
        imports: ['.c', '.h', '.s', '.asm', '.hex', DRAWING], exts: GNU_ASM },
      // (its C by Silinx's XC16, #11044; its drawings' C, #11169; no I²C bus of its board's)
      dspic33: { text: 'a dsPIC33', type: 'dsPIC33', buses: ['spi'], usbUart: 'UART', firmware: 'firmware: a .hex of the project (XC16\'s)',
        builds: ['xc16'], programmers: ['ipe'], langs: ['c'], sources: ['c_source', 'c_header', ...CPU_DRAWINGS], imports: ['.c', '.h', '.hex', DRAWING] },
      // (its C by GNU GCC in WebAssembly, #11103, or a .hex made elsewhere, XC32's, #5506; its drawings' C not made yet; its I²C modules not
      // in its engine yet)
      pic32: { text: 'a PIC32', type: 'PIC32', buses: ['spi'], usbUart: 'UART', firmware: 'firmware: a .hex of the project (its Build\'s or XC32\'s)',
        builds: ['pic32'], programmers: ['ipe'], langs: ['c'], sources: ['c_source', 'c_header'], imports: ['.c', '.h', '.hex'] },
      // (its C by Silinx's own compiler, #10325, or a .hex made elsewhere, XC8's, #5506; no SPI in its engine yet)
      pic16: { text: 'a PIC16', type: 'PIC16', buses: ['i2c'], firmware: 'firmware: a .hex of the project (its Build\'s or XC8\'s)',
        builds: ['pic16'], programmers: ['ipe'], langs: ['c'], sources: ['c_source', 'c_header'], imports: ['.c', '.h', '.hex'] },
      // (its C too, #9231: a node whose language is C, its Build's; CircuitPython's drive's files too, core/bench-run.js: its
      // settings.toml, #6095)
      rp2040: { text: 'an RP2040 (Pico)', type: 'Raspberry Pi Pico', buses: BUSES, firmware: 'program: a .py of the project (MicroPython or CircuitPython)',
        builds: ['rp2040'], programmers: ['repl', 'circuitpy', 'uf2'], langs: ['micropython', 'c'], sources: ['python', 'c_source', 'c_header', 'assembly', ...CPU_DRAWINGS],
        imports: [...PY, ...GCC, DRAWING], exts: GNU_ASM },
      esp32: { text: 'an ESP32', type: 'ESP32', buses: BUSES, firmware: PY_PROGRAM,
        builds: [], programmers: ['repl'], langs: ['micropython'], sources: ['python', ...CPU_DRAWINGS], imports: [...PY, DRAWING],
        // (the ESP32-C3's C, #9232: a RISC-V, by clang; the ESP32 and the ESP32-S3, Xtensa, have no compiler here. Its C's
        // programming is not made yet)
        chips: { esp32c3: { text: 'an ESP32-C3', builds: ['esp32c3'], langs: ['micropython', 'c'], sources: ['python', 'c_source', 'c_header', 'assembly', ...CPU_DRAWINGS],
          imports: [...PY, ...GCC, DRAWING], exts: GNU_ASM } } },
      rp2350: { text: 'an RP2350 (Pico 2)', buses: BUSES, firmware: PY_PROGRAM,
        builds: [], programmers: ['repl', 'circuitpy'], langs: ['micropython'], sources: ['python', ...CPU_DRAWINGS], imports: [...PY, DRAWING] },
      // (its program alone, #6646: a drawing's generated MicroPython is the ESP32's or the Pico's machine, not microbit's)
      nrf52: { text: 'an nRF52 (micro:bit)', type: 'micro:bit', buses: BUSES, firmware: PY_PROGRAM,
        builds: ['microbit-hex'], programmers: ['microbit'], langs: ['micropython'], sources: ['python'], imports: ['.py', '.txt', '.csv'] },
      // (a Nano 33 BLE's, #10124: an Arduino by its Board Type (its board's `type`), its program alone too, by its USB's REPL)
      nrf52840: { text: 'an nRF52840 (Nano 33 BLE)', buses: BUSES, firmware: PY_PROGRAM,
        builds: [], programmers: ['repl'], langs: ['micropython'], sources: ['python'], imports: ['.py', '.txt', '.csv'] },
      // (an STM32 board's C, its headers and its GNU assembly, #6647, an MSP430 LaunchPad's, #6648: their Build's; their drawings' C, #7842)
      stm32: { text: 'an STM32', type: 'STM32', buses: BUSES, firmware: BUILT_FIRMWARE,
        builds: ['stm32'], programmers: ['stlink'], langs: ['c'], sources: ['c_source', 'c_header', 'assembly', ...CPU_DRAWINGS], imports: [...GCC, DRAWING], exts: GNU_ASM },
      // (an Arduino Uno R4's, #10124: its C, its headers and its GNU assembly, by Silinx's clang; an Arduino in New Project, its
      // boards' `type`. No drawing's C yet, nor its programming: its bootloader takes a program over its USB)
      ra4m1: { text: 'an RA4M1 (Arduino Uno R4)', buses: BUSES, firmware: BUILT_FIRMWARE,
        builds: ['ra4m1'], programmers: [], langs: ['c'], sources: ['c_source', 'c_header', 'assembly'], imports: [...GCC], exts: GNU_ASM },
      msp430: { text: 'an MSP430 (LaunchPad)', type: 'MSP430 LaunchPad', buses: BUSES, firmware: BUILT_FIRMWARE,
        builds: ['msp430'], programmers: ['mspdebug'], langs: ['c'], sources: ['c_source', 'c_header', 'assembly', ...CPU_DRAWINGS], imports: [...GCC, DRAWING], exts: GNU_ASM },
    },
  },
  // (its processing system's program is C, its fabric's sources the base language: core/zynq-ps.js)
  codesign: { name: 'Co-design device', node: 'fpga', langs: ['vhdl', 'verilog'], ...FPGA, subs: { zynq: { tool: 'silinx-xc7' } } },
};

/** The microcontrollers' kinds, by their ids: every architecture's row, and every chip's that has one of its own (its
 *  architecture's with the chip's over it). */
export const MCU_KINDS = Object.fromEntries(Object.entries(DEVICE_CLASSES.mcu.subs).flatMap(([arch, { chips = {}, ...row }]) =>
  [[arch, row], ...Object.entries(chips).map(([chip, own]) => [chip, { ...row, ...own }])]));
/** The kind of a microcontroller's board, by its architecture and its chip: the chip's id when it has a row of its own, else
 *  the architecture. */
export const mcuKind = (arch, chip) => (Object.hasOwn(DEVICE_CLASSES.mcu.subs, arch ?? '') && Object.hasOwn(DEVICE_CLASSES.mcu.subs[arch].chips ?? {}, chip ?? '') ? chip : arch);

// the row of a sub-class or of a microcontroller's kind, or null
const rowOf = (id) => (Object.hasOwn(MCU_KINDS, id ?? '') ? MCU_KINDS[id] : DEVICE_CLASSES[classOf(id)]?.subs[id] ?? null);

/** The class of `sub` (a family's id, a microcontroller's kind: an architecture's id or a chip's): 'fpga', 'mcu',
 *  'codesign', or null for none. */
export const classOf = (sub) => (Object.hasOwn(MCU_KINDS, sub ?? '') ? 'mcu'
  : Object.keys(DEVICE_CLASSES).find((c) => Object.hasOwn(DEVICE_CLASSES[c].subs, sub ?? '')) ?? null);

/** The id of the Silinx toolchain's back end of the family `family` (core/tool-descriptors.js), or null. */
export const familyTool = (family) => rowOf(family)?.tool ?? null;

// (these four of a microcontroller's kind, mcuKind's: an architecture's id its own answer)
/** The base languages the boards of the kind `kind` take, the first their default; undefined: no microcontroller's. */
export const archLangs = (kind) => (classOf(kind) === 'mcu' ? rowOf(kind).langs : undefined);
/** Whether the boards of the kind `kind` run MicroPython. */
export const runsPython = (kind) => !!archLangs(kind)?.includes('micropython');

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

/** What makes a device's image, by its id (a build plan's `build`, core/bench-plan.js): `said`, as the console says it;
 *  `firmware`: a microcontroller's firmware, made before it runs when it is out of date (#7787);
 *  `noLines`: its C's lines and variables not shown by the debugger yet (#10325, #11103);
 *  `ungraded`: its programs not graded yet, so no exercise is offered its boards. */
export const BUILDS = {
  silinx: { said: 'built by the Silinx toolchain' },
  'avr-gcc': { said: 'compiled by Silinx\'s avr-gcc', firmware: true },
  'arduino-cli': { said: 'compiled by arduino-cli', firmware: true },
  'avr-asm': { said: 'assembled by Silinx\'s AVR assembler', firmware: true },
  xc16: { said: 'compiled by XC16', firmware: true },
  'pic24-asm': { said: 'assembled by silinx-pic24\'s assembler', firmware: true },
  stm32: { said: 'compiled by arm-none-eabi-gcc (in the browser, clang)', firmware: true },
  msp430: { said: 'compiled by Silinx\'s msp430-elf-gcc', firmware: true },
  rp2040: { said: 'compiled by Silinx\'s clang', firmware: true },
  esp32c3: { said: 'compiled by Silinx\'s clang', firmware: true },
  pic16: { said: 'compiled by Silinx\'s PIC16 C compiler', firmware: true, noLines: true },
  pic32: { said: 'compiled by Silinx\'s mipsel-elf-gcc', firmware: true, noLines: true, ungraded: true },
  ra4m1: { said: 'compiled by Silinx\'s clang', firmware: true },
  'microbit-hex': { said: 'made of its program and MicroPython\'s firmware' },
};

/** Whether a program in `lang` of the boards of the kind `kind` is compiled into a firmware: not a MicroPython board's
 *  (a Pico's in C, #9231). */
export const compiles = (kind, lang) => classOf(kind) === 'mcu' && rowOf(kind).builds.some((b) => BUILDS[b].firmware)
  && (!runsPython(kind) || lang === 'c');

/** What programs a device, by its id (a build plan's `programmer`): `said`, as the console says it;
 *  `own`, of a board with its own debugger (its row's `pickit`, #5506); `tool`, what does it, as a failed step names it; `port`: it reaches its board by its serial port, not by its serial
 *  number (avrdude, a MicroPython board's raw REPL, #8945). */
export const PROGRAMMERS = {
  jtag: { said: 'over JTAG', tool: 'the board\'s JTAG programmer' },
  avrdude: { said: 'by avrdude (arduino-cli upload)', tool: 'arduino-cli upload', port: true },
  pickit: { said: 'by its PKOB4 (MPLAB IPE)', tool: 'MPLAB IPE (ipecmd)' },
  repl: { said: 'over its raw REPL', tool: 'its raw REPL (arduino-cli monitor)', port: true },
  circuitpy: { said: 'onto its CIRCUITPY drive', tool: 'a copy to CIRCUITPY' },
  microbit: { said: 'onto its MICROBIT drive', tool: 'a copy to MICROBIT' },
  stlink: { said: 'by an ST-Link (SWD)', tool: 'OpenOCD (ST-Link)' },
  mspdebug: { said: 'by its eZ-FET (Spy-Bi-Wire)', tool: 'mspdebug or MSP430Flasher (eZ-FET)' },
  ipe: { said: 'by hand, with MPLAB IPE and a PICkit', own: 'by hand, with MPLAB IPE and its PKOB4', tool: 'MPLAB IPE' },
  uf2: { said: 'by its .uf2, copied by hand to its RPI-RP2 drive', tool: 'its .uf2' },
};

/** An FPGA board's own way when it is not JTAG, by what its USB reaches (its programmer's `webusb`, core/usb-program.js
 *  usbOf, #9909): the iCE40 boards' SPI flash, the OrangeCrab's DFU bootloader. */
export const USB_WAYS = { spi: 'into its SPI flash, over its USB', dfu: 'by its DFU bootloader, over its USB' };
/** How a build plan's entry, or a step of Program, says its device is programmed (`usb`: an FPGA board's own way, or none;
 *  `pickit`: a microcontroller board's own debugger, or none). */
export const programmedSaid = ({ programmer, usb, pickit }) => USB_WAYS[usb] ?? ((pickit && PROGRAMMERS[programmer].own) || PROGRAMMERS[programmer].said);

/** The programmer of the boards of the kind `kind`, its default; null: none. */
export const archProgrammer = (kind) => (classOf(kind) === 'mcu' ? rowOf(kind).programmers[0] ?? null : null);

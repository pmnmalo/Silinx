// The example projects (examples/<name>), in the order the interface lists them: from the first
// steps (gates: combinational logic drawn as a schematic; traffic: a state diagram and a truth table)
// to the larger designs; uart, serial communication with a terminal (#2537); lock, every kind of source in one design
// (#5111); selftest, the board's own switches, LEDs, display and buttons checked (#7983). The FPGA boards' named with
// the suffix -fpga, as the processor boards' with theirs (#6180). Isomorphic.
import { MCU_BOARDS } from './boards-mcu.js';

export const EXAMPLE_ORDER = ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga'];

/** The System examples, in their order after the FPGA ones (core/project-start.js SYSTEM_EXAMPLES, #5214). */
export const SYSTEM_ORDER = ['uart-avr', 'spi-avr', 'i2c-avr', 'regs-avr', 'uart-fpga-pic24', 'adc-pmod', 'adc-xadc', 'uart-fpga-pico', 'uart-fpga-esp32', 'uart-fpga-microbit', 'uart-zynq', 'gpio-zynq', 'regs-zynq', 'irq-zynq', 'crc-zynq', 'uart-two-fpga'];

/** The processor boards' examples (#5874), single device projects of one board alone (core/processor-board.js: a System of its
 *  one microcontroller node, its board named), by Board Type (core/processor-board.js BOARD_TYPES' ids): the FPGA
 *  examples' designs (blinky, traffic, stopwatch, clock, lock), the same behaviour on the board's own LEDs, buttons
 *  and display, named with the board's suffix, so that the hardware and the software solutions of a problem compare.
 *  The Explorer 16/32's in C (XC16's); the Pico's in MicroPython on its shield (#5898: LEDs, buttons, switches,
 *  an LCD), uart on its console; the ESP32's the same (its uart reads its console a line at a time, #6171); the Arduino's
 *  sketches (C++) on its shield, its LEDs on a 74HC595, uart on its USB serial port (#6171). */
export const PROCESSOR_EXAMPLES = {
  avr: ['blinky-arduino', 'traffic-arduino', 'stopwatch-arduino', 'clock-arduino', 'lock-arduino', 'uart-arduino',
    // (the Nano 33 BLE Rev2's, #10124, in MicroPython on the ESP32-C3's shield)
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-nano33ble`),
    // (the Uno R4 Minima's and the WiFi's, #10124: the STM32 boards' programs in C on the LaunchPads' shield; scripts/uno-r4-examples.mjs)
    ...['unor4', 'unor4wifi'].flatMap(b => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-${b}`))],
  pic24: ['blinky-pic24', 'traffic-pic24', 'stopwatch-pic24', 'clock-pic24', 'lock-pic24'],
  // (the same board's with its dsPIC33 module, #11044: the PIC24's programs, its LCD on this chip's parallel port)
  dspic33: ['blinky', 'traffic', 'stopwatch', 'clock', 'lock'].map(n => `${n}-dspic33`),
  pic32: ['blinky', 'traffic', 'stopwatch', 'clock', 'lock'].map(n => `${n}-pic32`),   // (#11103)
  // (the PICDEMs', #10325: in C, built by Silinx's own compiler; the PICDEM 4 has no display here, so no stopwatch nor clock)
  pic16: [...['blinky', 'traffic', 'stopwatch', 'clock', 'lock'].map(n => `${n}-picdem2plus`), ...['blinky', 'traffic', 'lock'].map(n => `${n}-picdem4`)],
  rp2040: ['blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico'],
  esp32: ['blinky-esp32', 'traffic-esp32', 'stopwatch-esp32', 'clock-esp32', 'lock-esp32', 'uart-esp32',
    // (the ESP32-S3-DevKitC-1's and the ESP32-C3-DevKitM-1's, #6645: the DevKitC's on their shields,
    // scripts/esp32-examples.mjs)
    ...['s3', 'c3'].flatMap(c => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-esp32${c}`)),
    // (the ESP32 DevKit V1's, #10123, on the C3's shield wired to its pins)
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-devkitv1`),
    // (the XIAO ESP32C3's and ESP32S3's, #10123, on the C3's shield wired to their pads)
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-xiaoc3`),
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-xiaos3`),
    // (the ESP32-C3 SuperMini's, #10123, likewise)
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-supermini`),
    // (the Arduino Nano ESP32's, #10123, on the Nano 33 BLE's)
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-nanoesp32`),
    // (the D1 mini's and the NodeMCU's, #10123, their buttons and switches on a 74HC165)
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-d1mini`),
    ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-nodemcu`)],
  // (the BBC micro:bit's, #6646: in MicroPython on its shield, LD0..LD7 and SW0..SW3, with its own buttons A and B, its
  // touch logo and its display; uart on its console; scripts/microbit-examples.mjs)
  nrf52: ['blinky-microbit', 'traffic-microbit', 'stopwatch-microbit', 'clock-microbit', 'lock-microbit', 'uart-microbit'],
  // (the STM32 boards', #6647: in C on the Pico's shield, each board's its own; scripts/stm32-examples.mjs)
  stm32: ['nucleo', 'nucleof446', 'bluepill', 'blackpill'].flatMap(b => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-${b}`)),
  // (the MSP430 LaunchPads', #6648: the STM32 boards' programs in C on the ESP32-C3's shield, its LEDs and LCD on two
  // 74HC595s, each LaunchPad's its own; scripts/msp430-examples.mjs)
  msp430: ['g2et', 'fr2433'].flatMap(b => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-${b}`)),
};
/** The boards whose examples are their own (#6645), each its examples' suffix (its row's `examples`, core/boards-mcu.js): an
 *  example of another board of their type is not theirs (its bench wired to its board's headers). */
export const BOARD_SUFFIX = Object.fromEntries(MCU_BOARDS.filter(b => b.examples).map(b => [b.id, b.examples]));
/** The board a processor board's example is of, by its suffix (BOARD_SUFFIX), or null (its type's first board's). */
export const exampleBoardOf = name => Object.keys(BOARD_SUFFIX).find(b => String(name).endsWith(`-${BOARD_SUFFIX[b]}`)) ?? null;
/** The processor boards' examples in their order: after the Circuit versions, before the System examples. */
export const PROCESSOR_ORDER = Object.values(PROCESSOR_EXAMPLES).flat();
/** The Board Type of a Board example (#5874: New Project's Board Type, the MCP's list_examples): a processor's (its
 *  arch: avr, pic24, pic16, rp2040, esp32), else 'fpga'; null for an example that makes no single device project (a System example, a
 *  Circuit version). */
export function exampleBoardType(name) {
  const t = Object.keys(PROCESSOR_EXAMPLES).find(k => PROCESSOR_EXAMPLES[k].includes(name));
  return t ?? (exampleStarts(name).includes('single') ? 'fpga' : null);
}

/** The digital Circuit examples (New Project's Circuit Type Digital, #12125), and those of the analog parts (#10947): their
 *  bench alone, an oscilloscope or a voltmeter on it, solved in volts and in time. */
const DIGITAL_ORDER = ['gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit'];
export const ANALOG_ORDER = ['rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit'];
/** The Circuit examples (#5757's 4a, roadmap #5753; #7044, Pedro: most a circuit only), Circuit projects of their own,
 *  no board: gates, breadboard, the knight rider and the stopwatch their bench alone, 74xx ICs on a breadboard with their
 *  switches, buttons, clocks, LEDs and displays (scripts/circuit-example-benches.mjs); the crossing a showcase of the
 *  project's modules, its state diagram and schematic a chip on its bench; the combination lock every kind of source (a
 *  schematic, state diagrams, a truth table, an ASM chart, a Petri net, a circuit), its top a chip on its bench
 *  (core/circuit-module-bench.js); then the analog ones (ANALOG_ORDER). */
export const CIRCUIT_ORDER = [...DIGITAL_ORDER, ...ANALOG_ORDER];
/** The simulation-only examples (#9116), named with the suffix -sim, or -chip for one made to be a chip (#11130): no device on their bench, their modules and test
 *  benches the bench's own (the root's src/ and sim/), simulated, never built; isqrt's C function (Silinx HLS) with a
 *  class-based test bench and its covergroup, and a UVM one; a reaction timer with a reset on every register. Made with no device, as the Circuit examples. */
export const SIM_ORDER = ['isqrt-sim', 'reaction-chip'];
/** Whether `name` is a simulation-only example (#9116). */
export const simulationExample = name => SIM_ORDER.includes(name);
/** The Circuit examples a Circuit project can start from (#5757, roadmap #5753; #7044: the FPGA example gates-fpga a
 *  single device project's only since). */
export const CIRCUIT_EXAMPLES = [...CIRCUIT_ORDER];
/** Every example a circuit (no device on its bench) starts from: the Circuit ones and the simulation-only ones (#9116). */
export const NO_DEVICE_EXAMPLES = [...CIRCUIT_EXAMPLES, ...SIM_ORDER];

/** What an example starts a project with (#5757; core/project-start.js): a System example multi-device; a Circuit one a
 *  circuit, a simulation-only one too (#9116: no device); every other a single device (a processor board's too, #5874).
 *  New Project's Start from by its card, the MCP's list_examples. */
export const exampleStarts = name => (SYSTEM_ORDER.includes(name) ? ['multi'] : NO_DEVICE_EXAMPLES.includes(name) ? ['circuit'] : ['single']);

/** The Circuit Type of an example a circuit starts from (#12125: New Project's Circuit Type, the MCP's circuit_type):
 *  'digital' (a simulation-only one too) or 'analog'; null for any other example. */
export const exampleCircuitType = name => (ANALOG_ORDER.includes(name) ? 'analog' : DIGITAL_ORDER.includes(name) || SIM_ORDER.includes(name) ? 'digital' : null);

/** Example names in the listing order: the known ones first (EXAMPLE_ORDER, the Circuit versions, the simulation-only
 *  ones (#9116), the processor boards' (#5874), then the System ones'), then any other, by name. */
export function orderExamples(names) {
  const known = [...EXAMPLE_ORDER, ...CIRCUIT_ORDER, ...SIM_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_ORDER];
  const rank = n => { const i = known.indexOf(n); return i < 0 ? known.length : i; };
  return [...names].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The examples renamed: the System examples of the uart example's FPGA with a microcontroller, now uart-fpga-<board>,
 *  their short names the processor boards' own uart examples' (#5894); the FPGA boards' examples, now <name>-fpga
 *  (#6180). */
export const EXAMPLE_ALIASES = { 'uart-pic24': 'uart-fpga-pic24', 'uart-pico': 'uart-fpga-pico', 'uart-esp32': 'uart-fpga-esp32',
  ...Object.fromEntries(EXAMPLE_ORDER.filter(n => n !== 'selftest-fpga').map(n => [n.replace(/-fpga$/, ''), n])) };   // (selftest so named from the start, #7983)
/** An example's name as given (a link's, a short link's, the MCP's, New Project's): its new name if it is an old one
 *  that no example has now (#5894, #6180), else as it is. */
export const exampleName = name => ([...EXAMPLE_ORDER, ...CIRCUIT_ORDER, ...SIM_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_ORDER].includes(name) ? name : EXAMPLE_ALIASES[name] ?? name);

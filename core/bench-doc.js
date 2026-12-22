// A multi-device project's System document (`<name>.sys.json`, roadmap #4695, #4697, docs/SPECIFICATION.md): the project's one
// System, its top, a canvas of nodes and the typed links between their interfaces. Its format read and written here; its
// check is core/bench-check.js. Isomorphic module (browser + Node).
//
//   { format: 'silinx-system', version: 2, name,
//     nodes: [ { id, kind: 'fpga', module, board, variant?, constraints?: <its constraints file, in its folder>, ps?: <a Zynq
//                board's PS's program, a .c of its folder's ps/, #4686>, psClocks?: { cpu, fclk0 } <its PS's clocks, Hz, #5896>, psFn?: <its program's function in the PL, its HLS source, #9246>, psMap?: <its PS–PL register map,
//                an AXI4-Lite .regs.json of its folder, #4688>, psEmio?: { <line>: <a board's pin, 'led[0]'> } <its PS's GPIO over EMIO, #9245>, lang, interfaces, x, y }
//              { id, kind: 'mcu', board: 'arduino-uno' | 'arduino-nano' | 'arduino-mega' | 'arduino-leonardo' | 'explorer-1632' | 'pico' | 'pico-w' | 'pico2' | 'pico2-w' | 'esp32-devkitc' | 'esp32-c3-devkitm' | 'esp32-s3-devkitc' | 'microbit-v2' | 'nucleo-f401re' | 'bluepill' | 'msp-exp430g2et' | 'msp-exp430fr2433', firmware: <a .hex / .elf of the project; a Pico's .py>, runtime?: 'circuitpython', lang, usb, interfaces, x, y }
//              { id, kind: 'terminal', interfaces, x, y }
//              { id, kind: 'circuit', circuit: <a .circ.json of the project>, spiHz?: <its SPI parts' SCK (Hz), #5384>, interfaces: [], x, y } ],
//     links: [ { id, kind: 'uart' | 'gpio' | 'spi' | 'i2c', a: '<node>.<interface>', b: '<node>.<interface>' } ] }
//
// Each node's files live in its folder, `<id>/` (#5488, core/bench-layout.js): its firmware, its circuit, an FPGA node's
// module's sources; the edits refuse a file outside it. A node's `lang` is its base language (#5488, core/bench-layout.js: VHDL or Verilog for an FPGA or a design node; C,
// C++ or MicroPython for a microcontroller), written for the kinds that have one, its kind's default when not given. A
// Pico's `runtime` is its Python firmware (#5697): 'circuitpython', or none for MicroPython (its board's first).
// An interface is declared once, on its node: a UART { name, kind: 'uart', tx, rx, baud, frame } (an FPGA node's tx and
// rx its module's ports; a microcontroller's its board's UART, named as the board's, its pins the board's), GPIO wires
// { name, kind: 'gpio', pins: [...], dir: 'in' | 'out' } (an FPGA node's pins its module's ports, `led<0>` a bus's bit;
// a microcontroller's its board's pins), an SPI bus { name, kind: 'spi', sck, mosi, miso, ss, hz, mode } (#5214: an FPGA
// node's four its module's ports, the peripheral; a microcontroller's its board's SPI, named as the board's, its pins
// the board's, the master; hz its SCK's rate, mode 0 to 3), an I²C bus { name, kind: 'i2c', scl, sda, hz } (#5214: an
// FPGA node's two its module's ports, the peripheral, its SDA an inout port, driven low or released; a microcontroller's
// its board's Wire, the master; hz its SCL's rate). A UART link joins a's TX to b's RX and b's TX to a's RX; a
// GPIO link its ends' pins in order; an SPI link the master's SCK, MOSI and SS to the peripheral's, its MISO back; an I²C link the master's SCL
// to the peripheral's, and their SDA, each end pulling it low or releasing it (pulled up). An FPGA node is a module of the multi-device project itself (HDL or a drawing), on a board of its own: a
// multi-device project has no `board`. A circuit node (#5215) is what lies between the boards, a circuit of the project:
// its boards (an Arduino, an FPGA board, core/circuit-boards.js) are the System's nodes their labels name, its wires to
// their pins the links (core/bench-circuit.js); it has no interfaces.

import { isName } from './ident.js';
import { LANG_NAMES, nodeLangs, baseLang, langError } from './bench-layout.js';
import { archLangs, mcuKind } from './device-classes.js';
import { normalUsb } from './usb-id.js';
import { RP2040_RUNTIMES } from './rp2040-firmware.js';
import { MCU_CHIP_BOARDS } from './mcu-chip-index.js';
import { flattenBench } from './bench-flatten.js';

export const SYSTEM_FORMAT = 'silinx-system';
// (version 2, #5488: a node a folder of the project, its files in `<id>/`; version 1's projects, their files in src/ and
// firmware/, are not read: no backward compatibility, roadmap #5479)
export const SYSTEM_VERSION = 2;
/** Why a System document of version 1 is not read (#5488), the interface's and the MCP's words. */
export const OLD_SYSTEM = 'a System document of version 1, made before each node was a folder of its project (#5488): this Silinx does not read it; make the System again on a new project\'s bench (start multi), each device\'s files in its folder';
// (a design node: a design and simulation project's drawings, no board: the Digital Logic profile's, #5440)
export const NODE_KINDS = ['fpga', 'mcu', 'terminal', 'circuit', 'design', 'broker'];
/** The kinds of node that are ticked to run; a terminal runs with the nodes it is linked to. */
export const RUN_KINDS = ['fpga', 'mcu', 'circuit', 'design'];
/** The kinds of node the plan builds or programs, the devices, each its folder; the others (a terminal, a circuit, a
 *  peripheral) are the simulation's. */
export const PLAN_KINDS = ['fpga', 'mcu'];
/** The nodes that can be ticked to run, in the document's order: their ids. */
export const runnableNodes = sys => (sys?.nodes || []).filter(n => RUN_KINDS.includes(n.kind) && !n.bench).map(n => n.id);   // (a bench runs with its boards, #6328)
export const LINK_KINDS = ['uart', 'gpio', 'spi', 'i2c', 'mqtt'];
export const INTERFACE_KINDS = ['uart', 'gpio', 'spi', 'i2c', 'mqtt'];
/** An SPI bus's default SCK rate (Hz): the Arduino's SPI_CLOCK_DIV128, 125 kHz. */
export const SPI_HZ = 125000;
/** An I²C bus's default SCL rate (Hz): the Arduino's Wire, 100 kHz. */
export const I2C_HZ = 100000;
/** A UART's frame: data bits, parity (None, Even, Odd), stop bits. */
export const FRAME_RE = /^[5-8][NEO][12]$/;

const digital = n => Array.from({ length: n }, (_, i) => `D${i}`);
const analog = n => Array.from({ length: n }, (_, i) => `A${i}`);
// the PIC24FJ1024GB610's port pins (100 pins: PORTA to PORTG, those its package has)
const PIC24_PINS = { A: [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 14, 15], B: [...Array(16).keys()], C: [1, 2, 3, 4, 12, 13, 14, 15],
  D: [...Array(16).keys()], E: [...Array(10).keys()], F: [0, 1, 2, 3, 4, 5, 7, 8, 12, 13], G: [0, 1, 2, 3, 6, 7, 8, 9, 12, 13, 14, 15] };
const esp32Pins = () => [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].map(n => `GPIO${n}`);
// (an ESP32-C3-DevKitM-1's header pins, #6645: GPIO0…GPIO10, GPIO20, GPIO21; its GPIO18 and GPIO19 its USB's, MicroPython's
// USB Serial/JTAG, not its program's; an ESP32-S3-DevKitC-1's: GPIO0…GPIO21, GPIO35…GPIO48)
const esp32c3Pins = () => [...Array(11).keys(), 20, 21].map(n => `GPIO${n}`);
const esp32s3Pins = () => [...Array(22).keys(), ...Array.from({ length: 14 }, (_, i) => 35 + i)].map(n => `GPIO${n}`);
// (a Pico's LED on GP25; a W board's GPIO25 is its wireless chip's chip select, its LED that chip's: no pin of its, #9711)
const picoPins = ({ w = false } = {}) => [...[...Array(23).keys()], ...(w ? [] : [25]), 26, 27, 28].map(n => `GP${n}`);
// (the Picos' SPI and I²C buses, MicroPython's SPI(0), SPI(1), I2C(0) and I2C(1) on their default pins, the Pico SDK's
// pico.h's and pico2.h's: the RP2040's, #9095, and the RP2350's, #6644)
const picoBuses = () => ({ spis: { SPI0: { sck: 'GP18', mosi: 'GP19', miso: 'GP16', ss: 'GP17' }, SPI1: { sck: 'GP10', mosi: 'GP11', miso: 'GP8', ss: 'GP9' } },
  i2cs: { I2C0: { scl: 'GP5', sda: 'GP4' }, I2C1: { scl: 'GP7', sda: 'GP6' } } });
// (a micro:bit's edge connector's GPIOs: 17 and 18 are its 3V, #6646)
const microbitPins = () => [...[...Array(17).keys()], 19, 20].map(n => `P${n}`);
// (the STM32 boards', #6647: their headers' port pins. A Nucleo-64's morpho connectors hold every pin of its STM32F401RE
// (its LQFP64 has no PB11) but its SWD's (PA13, PA14), its LSE crystal's (PC14, PC15) and its HSE's (PH0, PH1: the
// ST-Link's 8 MHz); a Blue Pill's two rows hold its STM32F103C8's but its SWD's (on its own header) and PB2 (its BOOT1
// jumper's))
const port = (p, bits) => bits.map(b => `P${p}${b}`);
const range16 = (...skip) => [...Array(16).keys()].filter(b => !skip.includes(b));
const nucleoPins = () => [...port('A', range16(13, 14)), ...port('B', range16(11)), ...port('C', range16(14, 15)), 'PD2'];
const bluePillPins = () => [...port('A', range16(13, 14)), ...port('B', range16(2)), ...port('C', [13, 14, 15])];
// (the MSP430 LaunchPads', #6648: their BoosterPack headers J1 and J2's port pins, J1's top to bottom, then J2's from its
// pin 20 down, each named as Energia names it (P1_0: a System's pin, no dot in its name; the device's P1.0). The
// MSP-EXP430G2ET's J1 holds P1.0-P1.5 and P2.0-P2.2, its J2 P2.6, P2.7, P1.7, P1.6, P2.5-P2.3 (XIN and
// XOUT its crystal's when its resistors are moved; TEST and RST not port pins); the MSP-EXP430FR2433's J1 P1.0, P1.5,
// P1.4, P1.6, P1.7, P2.4, P2.7, P1.3, P1.2, its J2 P1.1, P2.2, P3.2, P2.6, P2.5, P3.1, P2.1, P2.0 (its S1 on P2.3 and P3.0
// on no header))
const G2ET_J1 = ['P1_0', 'P1_1', 'P1_2', 'P1_3', 'P1_4', 'P1_5', 'P2_0', 'P2_1', 'P2_2'];
const G2ET_J2 = ['P2_6', 'P2_7', 'P1_7', 'P1_6', 'P2_5', 'P2_4', 'P2_3'];
const FR2433_J1 = ['P1_0', 'P1_5', 'P1_4', 'P1_6', 'P1_7', 'P2_4', 'P2_7', 'P1_3', 'P1_2'];
const FR2433_J2 = ['P1_1', 'P2_2', 'P3_2', 'P2_6', 'P2_5', 'P3_1', 'P2_1', 'P2_0'];
const pic24Pins = () => Object.entries(PIC24_PINS).flatMap(([p, bits]) => bits.map(b => `R${p}${b}`));
/** The microcontrollers' boards: their engine (`arch`: avr, avr8js's; pic24, silinx-pic24's; rp2040, rp2040js's; esp32 and nrf52 (the micro:bit), MicroPython in WebAssembly; stm32, silinx-cortexm's; msp430, silinx-msp430's), their pins, their I/O
 *  voltage, their network (`network`: an MQTT interface it may have), their firmware's kinds (`firmwares`: its files' extensions; a MicroPython board's its program's), the languages it
 *  takes (`langs`, its kind's, the first its default), its Python firmwares (`runtimes`: a node's `runtime`, the first its default, #5697), their UARTs ({ name: { tx, rx } }), their SPI buses ({ name: { sck, mosi, miso, ss } }), their I²C buses
 *  ({ name: { scl, sda } }). The Explorer 16/32's UART is its USB-UART's pins (the MCP2221A's: the device's TX RF5, its
 *  RX RF4), any UART module its program maps there through PPS; its clock the 8 MHz crystal (Fcy its configuration
 *  words'); its SPI buses its mikroBUS sockets' (silinx-pic24's EXPLORER_1632.mikrobus: any SPI module its program maps
 *  there through PPS, SS the program's pin, #6074), its I²C bus I2C1's pins (RA14, RA15: both sockets'). */
const BOARD_ROWS = [
  // (portResets: opening its USB serial port restarts it, its bootloader first: a real one waited for, #9248)
  { id: 'arduino-uno', name: 'Arduino Uno', arch: 'avr', portResets: true, mcu: 'ATmega328P', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(6)], firmwares: ['hex', 'elf'], uarts: { Serial: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { Wire: { scl: 'A5', sda: 'A4' } } },
  { id: 'arduino-nano', name: 'Arduino Nano', arch: 'avr', portResets: true, mcu: 'ATmega328P', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(8)], firmwares: ['hex', 'elf'], inputOnly: ['A6', 'A7'], uarts: { Serial: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { Wire: { scl: 'A5', sda: 'A4' } } },
  // (the Arduino Mega 2560 R3, #10121: its headers' D0..D53 and A0..A15; its Serial on D0 and D1, through its ATmega16U2 the
  // USB's, Serial1 to Serial3 on D14..D19; its SPI on D50..D53, its Wire on D20 and D21)
  { id: 'arduino-mega', name: 'Arduino Mega 2560', arch: 'avr', portResets: true, mcu: 'ATmega2560', clockHz: 16e6, vio: 5, pins: [...digital(54), ...analog(16)], firmwares: ['hex', 'elf'],
    uarts: { Serial: { tx: 'D1', rx: 'D0' }, Serial1: { tx: 'D18', rx: 'D19' }, Serial2: { tx: 'D16', rx: 'D17' }, Serial3: { tx: 'D14', rx: 'D15' } },
    spis: { SPI: { sck: 'D52', mosi: 'D51', miso: 'D50', ss: 'D53' } }, i2cs: { Wire: { scl: 'D21', sda: 'D20' } } },
  // (the Arduino Leonardo, #10121: its Serial its ATmega32U4's own USB, no pins of its own (`usbCdc`), Serial1 on D0 and D1; its SPI on
  // its ICSP header alone, its Wire on D2 and D3; opening its serial port does not restart it)
  { id: 'arduino-leonardo', name: 'Arduino Leonardo', arch: 'avr', mcu: 'ATmega32U4', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(6), 'MISO', 'SCK', 'MOSI'], firmwares: ['hex', 'elf'], usbCdc: 'Serial',
    uarts: { Serial1: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'SCK', mosi: 'MOSI', miso: 'MISO', ss: 'D10' } }, i2cs: { Wire: { scl: 'D3', sda: 'D2' } } },
  { id: 'explorer-1632', name: 'Explorer 16/32', arch: 'pic24', mcu: 'PIC24FJ1024GB610', clockHz: 8e6, vio: 3.3, pins: pic24Pins(), firmwares: ['hex'], uarts: { UART: { tx: 'RF5', rx: 'RF4' } },
    spis: { mikroBUS_A: { sck: 'RG6', mosi: 'RG8', miso: 'RG7', ss: 'RG9' }, mikroBUS_B: { sck: 'RB0', mosi: 'RF8', miso: 'RD2', ss: 'RB2' } }, i2cs: { I2C1: { scl: 'RA14', sda: 'RA15' } } },
  // (a Raspberry Pi Pico, #5494: its RP2040 under MicroPython's own firmware, its program a .py; its pins GP0..GP22, the LED's
  // GP25, GP26..GP28; MicroPython's UART(0) and UART(1), SPI(0) and SPI(1), I2C(0) and I2C(1) on their default pins, #9095;
  // or CircuitPython's firmware, #5697)
  { id: 'pico', name: 'Raspberry Pi Pico', arch: 'rp2040', mcu: 'RP2040', clockHz: 125e6, vio: 3.3, pins: picoPins(), firmwares: ['py', 'hex'], build: 'rp2040', runtimes: RP2040_RUNTIMES, uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses() },
  // (a Pico W, #5500: the same, and a network, Silinx's behavioural `network` and `umqtt.simple` over its USB)
  { id: 'pico-w', name: 'Raspberry Pi Pico W', arch: 'rp2040', mcu: 'RP2040', clockHz: 125e6, vio: 3.3, pins: picoPins({ w: true }), firmwares: ['py', 'hex'], build: 'rp2040', network: true, uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses() },
  // (a Raspberry Pi Pico 2, #6644: its RP2350 in MicroPython, emulated on its own firmware since #7038, behavioural as an
  // ESP32's where the firmware cannot be read: the RP2 port's machine, its pins the Pico's (GP0..GP22, the LED's GP25,
  // GP26..GP28); MicroPython's UART(0) and UART(1), SPI(0) and SPI(1), I2C(0) and I2C(1) on their default pins (the Pico
  // SDK's pico2.h); `type` its Board Type's, the Pico's; its Python firmwares the Pico's, MicroPython and CircuitPython, #7038)
  { id: 'pico2', name: 'Raspberry Pi Pico 2', arch: 'rp2350', type: 'rp2040', chip: 'rp2350', mcu: 'RP2350', clockHz: 150e6, vio: 3.3, pins: picoPins(), firmwares: ['py'], runtimes: RP2040_RUNTIMES, pinPrefix: 'GP', port: 'rp2', led: 'GP25',
    uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses() },
  // (a Raspberry Pi Pico 2 W, #7038: the Pico 2 and a network, as the Pico W's (#5500: Silinx's `network` and
  // `umqtt.simple` over its USB, no CYW43439); MicroPython alone; its LED its wireless chip's, none of its pins)
  { id: 'pico2-w', name: 'Raspberry Pi Pico 2 W', arch: 'rp2350', type: 'rp2040', chip: 'rp2350', mcu: 'RP2350', clockHz: 150e6, vio: 3.3, pins: picoPins({ w: true }), firmwares: ['py'], network: true, pinPrefix: 'GP', port: 'rp2',
    uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses() },
  // (an ESP32 DevKitC, #5495: MicroPython behavioural, its program a .py; its GPIOs, 34 to 39 inputs only; MicroPython's
  // UART(2) on GPIO17 and GPIO16, SPI(1) and SPI(2) (HSPI, VSPI) and I2C(0) and I2C(1) on their default pins, SS the
  // program's pin, CS0's; its Wi-Fi Silinx's network, the Pico W's, #9038, as the C3's and the S3's)
  { id: 'esp32-devkitc', name: 'ESP32 DevKitC', arch: 'esp32', mcu: 'ESP32-WROOM-32', clockHz: 240e6, vio: 3.3, pins: esp32Pins(), firmwares: ['py'], network: true, inputOnly: ['GPIO34', 'GPIO35', 'GPIO36', 'GPIO39'], uarts: { UART2: { tx: 'GPIO17', rx: 'GPIO16' } },
    spis: { SPI1: { sck: 'GPIO14', mosi: 'GPIO13', miso: 'GPIO12', ss: 'GPIO15' }, SPI2: { sck: 'GPIO18', mosi: 'GPIO23', miso: 'GPIO19', ss: 'GPIO5' } }, i2cs: { I2C0: { scl: 'GPIO18', sda: 'GPIO19' }, I2C1: { scl: 'GPIO25', sda: 'GPIO26' } } },
  // (Espressif's ESP32-C3-DevKitM-1 and ESP32-S3-DevKitC-1, #6645: the same node, its chip's MicroPython (`chip`,
  // core/esp32-chips.js: its GPIOs, its buses' default pins); no input-only pins; their UART, SPI and I²C on MicroPython's
  // default pins for the chip, SS the program's pin)
  // (the C3's UART(1) on GPIO10 and GPIO9; the S3's UART(2) on GPIO17 and GPIO16, as the DevKitC's; SS FSPICS0, GPIO10, and
  // SPI(2)'s GPIO39; the S3's module a WROOM-1 of quad PSRAM or none, N8 or N8R2, its GPIO35…GPIO37 free)
  { id: 'esp32-c3-devkitm', name: 'ESP32-C3-DevKitM-1', arch: 'esp32', chip: 'esp32c3', mcu: 'ESP32-C3-MINI-1', clockHz: 160e6, vio: 3.3, pins: esp32c3Pins(), firmwares: ['py', 'hex'], build: 'esp32c3', network: true, cConsole: { uart: 'UART0', tx: 'GPIO21', rx: 'GPIO20', baud: 115200 }, uarts: { UART1: { tx: 'GPIO10', rx: 'GPIO9' } },
    spis: { SPI1: { sck: 'GPIO6', mosi: 'GPIO7', miso: 'GPIO2', ss: 'GPIO10' } }, i2cs: { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } } },
  { id: 'esp32-s3-devkitc', name: 'ESP32-S3-DevKitC-1', arch: 'esp32', chip: 'esp32s3', mcu: 'ESP32-S3-WROOM-1', clockHz: 160e6, vio: 3.3, pins: esp32s3Pins(), firmwares: ['py'], network: true, uarts: { UART2: { tx: 'GPIO17', rx: 'GPIO16' } },
    spis: { SPI1: { sck: 'GPIO12', mosi: 'GPIO11', miso: 'GPIO13', ss: 'GPIO10' }, SPI2: { sck: 'GPIO36', mosi: 'GPIO35', miso: 'GPIO37', ss: 'GPIO39' } }, i2cs: { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } } },
  // (a BBC micro:bit v2, #6646: its nRF52833 in MicroPython, behavioural as the ESP32's, its program a .py; its edge
  // connector's pins P0…P20, button A on P5 and B on P11, its display's columns on P3, P4, P6, P7 and P10)
  // (its UART, SPI and I²C on the pins its program gives them, #6646's phase 3: these the System's interfaces' — its UART on
  // P1 and P2, P0 its music's, its RX floating when no link drives it (`rxFloats`: nothing on the board drives P2, a ring a
  // program reads); SPI on its default P13, P15, P14, SS the program's pin, P16; I²C on its default P19, P20)
  { id: 'microbit-v2', name: 'BBC micro:bit v2', arch: 'nrf52', mcu: 'nRF52833', clockHz: 64e6, vio: 3.3, pins: microbitPins(), firmwares: ['py'], pinPrefix: 'P', port: 'microbit', uarts: { UART: { tx: 'P1', rx: 'P2' } }, rxFloats: true,
    spis: { SPI: { sck: 'P13', mosi: 'P15', miso: 'P14', ss: 'P16' } }, i2cs: { I2C: { scl: 'P19', sda: 'P20' } } },
  // (the STM32 boards, #6647: silinx-cortexm's parts, their programs in C (the project's main.c and Silinx's stm32.h),
  // built by arm-none-eabi-gcc or, in the browser, clang (`build`: core/bench-plan.js nodeStm32), programmed by an ST-Link
  // (`programmer`); `chip` the part, `hse` the board's external clock (the
  // Nucleo's 8 MHz from its ST-Link, bypassed; the Blue Pill's 8 MHz crystal), `led` the board's LED, `buttons` its
  // buttons' pins (0 while pressed), `bootloader` the USART of the system bootloader a USB-serial adapter reaches (the
  // Blue Pill's; a Nucleo's ST-Link programs it), `usbUart` the USART its USB serial port is (the Nucleo's ST-Link's virtual
  // COM port; a USB-serial adapter on the Blue Pill's PA9 and PA10: core/bench-usb-serial.js). The
  // Nucleo-F401RE: its LD2 on PA5 (Arduino's D13), B1 on PC13 (0 pressed), USART2 on PA2 and PA3 its ST-Link's virtual
  // COM port, SPI1 and I2C1 on its Arduino header's D13-D10 and D15-D14. The Blue Pill: its LED on PC13 (on at 0), no
  // button but its reset, USART1 on PA9 and PA10 (its bootloader's), SPI1 on PA5-PA7 and PA4, I2C1 on PB6 and PB7)
  { id: 'nucleo-f401re', name: 'Nucleo-F401RE', arch: 'stm32', chip: 'stm32f401re', mcu: 'STM32F401RE', clockHz: 84e6, vio: 3.3, pins: nucleoPins(), firmwares: ['elf', 'hex'], build: 'stm32', programmer: 'stlink',
    hse: { hz: 8e6, bypassOnly: true }, led: 'PA5', buttons: { B1: 'PC13' }, usbUart: 'USART2', uarts: { USART2: { tx: 'PA2', rx: 'PA3' } },
    spis: { SPI1: { sck: 'PA5', mosi: 'PA7', miso: 'PA6', ss: 'PB6' } }, i2cs: { I2C1: { scl: 'PB8', sda: 'PB9' } } },
  { id: 'bluepill', name: 'Blue Pill', arch: 'stm32', chip: 'stm32f103c8', mcu: 'STM32F103C8', clockHz: 72e6, vio: 3.3, pins: bluePillPins(), firmwares: ['elf', 'hex'], build: 'stm32', programmer: 'stlink',
    hse: { hz: 8e6 }, led: 'PC13', ledOn: 0, bootloader: 'USART1', usbUart: 'USART1', uarts: { USART1: { tx: 'PA9', rx: 'PA10' } },
    spis: { SPI1: { sck: 'PA5', mosi: 'PA7', miso: 'PA6', ss: 'PA4' } }, i2cs: { I2C1: { scl: 'PB6', sda: 'PB7' } } },
  // (the MSP430 LaunchPads, #6648: silinx-msp430's devices, their programs in C (the project's main.c and TI's msp430.h),
  // built by TI's msp430-elf-gcc in WebAssembly, @silinx/msp430-gcc, on the local server and in the browser (`build`:
  // core/bench-plan.js nodeMsp430); `chip` the device (the build's -mmcu), `leds` its LEDs ({ name: [pin, colour] },
  // through their jumpers), `buttons` its buttons ({ name: pin }, 0 while pressed), `pullups` the buttons the board pulls
  // up (the G2ET's S1, R6), `crystal` whether its 32768 Hz crystal reaches the device (both boards' are fitted but not
  // connected: their resistors are moved to connect them), `usbUart` the UART its eZ-FET's backchannel is (its
  // "MSP Application UART1"). The MSP-EXP430G2ET (SLAU772): its MSP430G2553 in its DIP-20 socket, D1 green on P1.0, D2
  // red on P1.6, the RGB D3 on P2.1 (red), P2.3 (green), P2.5 (blue), S1 on P1.3. The MSP-EXP430FR2433 (SLAU739): LED1
  // red on P1.0, LED2 green on P1.1, S1 on P2.3 and S2 on P2.7 (no pull-up of the board's: the program's), its backchannel
  // eUSCI_A0 on P1.4 and P1.5. Their SPI and I²C (#7360) the BoosterPack headers': the G2ET's USCI_B0 (SPI's UCB0CLK P1.5,
  // UCB0SIMO P1.7, UCB0SOMI P1.6, its chip select J2.13's P2.5, the program's; I²C's SCL P1.6, SDA P1.7), the FR2433's
  // eUSCI_A1 for SPI (UCA1CLK P2.4, UCA1SIMO P2.6, UCA1SOMI P2.5, its chip select J2.13's P3.1) and eUSCI_B0 for I²C (SCL
  // P1.3, SDA P1.2))
  { id: 'msp-exp430g2et', name: 'MSP-EXP430G2ET', arch: 'msp430', chip: 'msp430g2553', mcu: 'MSP430G2553', clockHz: 16e6, vio: 3.3, pins: [...G2ET_J1, ...G2ET_J2], firmwares: ['elf', 'hex'], build: 'msp430', programmer: 'mspdebug',
    leds: { D1: ['P1_0', 'green'], D2: ['P1_6', 'red'], 'D3 red': ['P2_1', 'red'], 'D3 green': ['P2_3', 'green'], 'D3 blue': ['P2_5', 'blue'] }, led: 'P1_0', buttons: { S1: 'P1_3' }, pullups: ['S1'], crystal: false,
    usbUart: 'UCA0', uarts: { UCA0: { tx: 'P1_2', rx: 'P1_1' } }, spis: { UCB0: { sck: 'P1_5', mosi: 'P1_7', miso: 'P1_6', ss: 'P2_5' } }, i2cs: { UCB0: { scl: 'P1_6', sda: 'P1_7' } } },
  { id: 'msp-exp430fr2433', name: 'MSP-EXP430FR2433', arch: 'msp430', chip: 'msp430fr2433', mcu: 'MSP430FR2433', clockHz: 16e6, vio: 3.3, pins: [...FR2433_J1, ...FR2433_J2], firmwares: ['elf', 'hex'], build: 'msp430', programmer: 'mspdebug',
    leds: { LED1: ['P1_0', 'red'], LED2: ['P1_1', 'green'] }, led: 'P1_0', buttons: { S1: 'P2_3', S2: 'P2_7' }, pullups: [], crystal: false,
    usbUart: 'UCA0', uarts: { UCA0: { tx: 'P1_4', rx: 'P1_5' }, UCA1: { tx: 'P2_6', rx: 'P2_5' } }, spis: { UCA1: { sck: 'P2_4', mosi: 'P2_6', miso: 'P2_5', ss: 'P3_1' } }, i2cs: { UCB0: { scl: 'P1_3', sda: 'P1_2' } } },
];
/** The microcontrollers' boards (BOARD_ROWS), each with the languages its kind takes (`langs`: core/device-classes.js). */
export const MCU_BOARDS = BOARD_ROWS.map(b => ({ ...b, langs: archLangs(mcuKind(b.arch, b.chip)) }));
/** A microcontroller's board by its id, or null. */
export const mcuBoard = id => MCU_BOARDS.find(b => b.id === id) || null;
/** Why the microcontroller's board `b` (mcuBoard's) runs no program in `lang`, or null: `the Arduino Uno runs C or C++, not MicroPython`. */
export const boardLangError = (b, lang) => (b?.langs && lang && !b.langs.includes(lang)
  ? `the ${b.name} runs ${b.langs.map(l => LANG_NAMES[l] ?? l).join(' or ')}, not ${LANG_NAMES[lang] ?? lang}` : null);
/** The architecture of a node's board (its sub-class, core/device-classes.js: 'avr', 'stm32'…), or null: no microcontroller's. */
export const nodeArch = node => mcuBoard(node?.board)?.arch ?? null;
/** The kind of a microcontroller's board, whose row its sources, languages and builds are (core/device-classes.js mcuKind: its
 *  architecture, or its chip's when it has a row of its own), or null. What runs it and what draws it go by nodeArch. */
export const boardKind = b => (b ? mcuKind(b.arch, b.chip) : null);
/** A microcontroller's board's Board Type (core/processor-board.js BOARD_TYPES' id): its `type`, else its `arch` (a Pico 2's
 *  the Pico's, #6644). */
export const mcuType = b => b?.type ?? b?.arch ?? null;

/** Whether `path` is a System document. */
export const isSystemFile = path => /\.sys\.json$/i.test(String(path || ''));

/** A new, empty System named `name`. */
export const newSystem = name => ({ format: SYSTEM_FORMAT, version: SYSTEM_VERSION, name: String(name || 'system'), nodes: [], links: [] });

// an interface as written: its kind's fields only, in their order
function normalInterface(f) {
  const out = { name: String(f?.name ?? ''), kind: String(f?.kind ?? '') };
  if (out.kind === 'uart') {
    if (f.ps === true) out.ps = true;   // (a Zynq's PS UART: its board's MIO pins and USB serial port, #4687)
    for (const k of ['tx', 'rx']) if (f[k] != null) out[k] = String(f[k]);
    out.baud = f.baud; out.frame = f.frame;
  } else if (out.kind === 'gpio') {
    out.pins = Array.isArray(f.pins) ? f.pins.map(String) : [];
    out.dir = f.dir;
  } else if (out.kind === 'spi') {
    for (const k of ['sck', 'mosi', 'miso', 'ss']) if (f[k] != null) out[k] = String(f[k]);
    out.hz = f.hz ?? SPI_HZ; out.mode = f.mode ?? 0;
  } else if (out.kind === 'i2c') {
    for (const k of ['scl', 'sda']) if (f[k] != null) out[k] = String(f[k]);
    out.hz = f.hz ?? I2C_HZ;
  } else if (out.kind !== 'mqtt') Object.assign(out, f, out);   // (an MQTT interface, #5500: its name and kind only)
  return out;
}

/** A node's list of the modules placed in it (#7197, the maintainer's choice: a module used by several devices, each listing
 *  it): its names, each a name, once each whatever its case, in their order; a comma-separated text taken too. */
export function nodeModules(list) {
  const seen = new Set(), out = [];
  for (const x of Array.isArray(list) ? list : typeof list === 'string' ? list.split(',') : []) {
    const name = String(x ?? '').trim();
    if (!isName(name) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

// a node as written: its kind's fields, its interfaces, its place
function normalNode(n) {
  const out = { id: String(n?.id ?? ''), kind: String(n?.kind ?? '') };
  if (out.kind === 'fpga') {
    out.module = n.module ?? null; out.board = n.board ?? null;
    // (a device's own chip, #7189: its part, chip:<part>-<package>, a node with no board)
    if (!out.board && n.chip) out.chip = String(n.chip);
    if (n.variant != null) out.variant = String(n.variant);
    // (its device's speed grade, #7892: a single device's on its part, format 5)
    if (n.speed) out.speed = String(n.speed);
    // (its pins in its constraints file, #5581: `constraints` its path, else <id>/<module><ext>; a document's `pins`, one
    // of before or an edit's, kept until it is saved: core/bench-constraints.js pinsToConstraints)
    if (n.constraints) out.constraints = String(n.constraints);
    if (n.pins && typeof n.pins === 'object' && Object.keys(n.pins).length) out.pins = { ...n.pins };
    // (a Zynq board's processing system's program, #4686: core/zynq-ps.js)
    if (n.ps) out.ps = String(n.ps);
    // (its PS's clocks of its own, #5896: core/zynq-ps-clocks.js)
    if (n.psClocks && typeof n.psClocks === 'object') out.psClocks = Object.fromEntries(['cpu', 'fclk0'].filter((k) => n.psClocks[k] != null).map((k) => [k, Number(n.psClocks[k])]));
    if (n.psMap) out.psMap = String(n.psMap);   // (its PS–PL register map, #4688: core/zynq-ps-map.js)
    if (n.psFn) out.psFn = String(n.psFn);   // (a function of its program in the PL, its HLS source, #9246: core/zynq-ps-map.js)
    // (its PS's GPIO lines over EMIO, each on a pin of its board, #9245: core/zynq-ps-map.js)
    if (n.psEmio && typeof n.psEmio === 'object' && Object.keys(n.psEmio).length) out.psEmio = Object.fromEntries(Object.entries(n.psEmio).map(([k, v]) => [k, String(v)]));
    // (its VHDL standard, #7191: VHDL-2008, else VHDL-93, the project's of before, #6147)
    if (String(n.vhdlStandard ?? '') === '2008') out.vhdlStandard = '2008';
    if (n.verilogStandard === 'sv') out.verilogStandard = 'sv';   // (its Verilog's: SystemVerilog, #8034)
    // (the modules placed in it from outside its folder, #7197: its build takes them with its folder's; by name, once each)
    const mods = nodeModules(n.modules);
    if (mods.length) out.modules = mods;
  } else if (out.kind === 'mcu') {
    out.board = n.board ?? null; out.firmware = n.firmware ?? null;
    if (n.chip) out.chip = String(n.chip);   // (its bare chip on the bench, its board's, #7662: core/mcu-chips.js)
    if (n.runtime) out.runtime = String(n.runtime);
    // (the modules placed in it from outside its folder, #7193: their drawings' code in its language, with its own)
    const mods = nodeModules(n.modules);
    if (mods.length) out.modules = mods;
  } else if (out.kind === 'circuit') {
    out.circuit = n.circuit ?? null;
    // (the System's bench, #6328: its boards' circuit, run with them, not a node to tick in the runs' properties)
    if (n.bench === true) out.bench = true;
    // (its SPI parts' clock, #5384: its wires' latency a sixteenth of its period; none: core/bench-circuit.js's default)
    if (Number(n.spiHz) > 0) out.spiHz = Number(n.spiHz);
  }
  else if (out.kind === 'design') out.module = n.module ?? null;
  // (none said on a board of two languages, a Pico's: the board's first, MicroPython, never C, #9231)
  if (nodeLangs(out.kind).length) out.lang = baseLang(n?.lang == null && mcuBoard(out.board)?.langs?.length > 1 ? { ...n, lang: mcuBoard(out.board).langs[0] } : n);
  // (its board told apart by its USB id, #5489: an FPGA's or a microcontroller's)
  const usb = (out.kind === 'fpga' || out.kind === 'mcu') && normalUsb(n.usb);
  if (usb) out.usb = usb;
  out.interfaces = Array.isArray(n?.interfaces) ? n.interfaces.map(normalInterface) : [];
  out.x = Number.isFinite(n?.x) ? n.x : 0; out.y = Number.isFinite(n?.y) ? n.y : 0;
  return out;
}

// a link's end as its node and interface spell themselves (#6252: the check finds them in any case, as the run must)
function endAsNamed(nodes, end) {
  const e = linkEnd(end), lc = x => String(x).toLowerCase();
  const n = e && nodes.find(x => lc(x.id) === lc(e.node)), f = n?.interfaces.find(x => lc(x.name) === lc(e.iface));
  return f ? `${n.id}.${f.name}` : end;
}
const normalLink = (l, nodes) => ({ id: String(l?.id ?? ''), kind: String(l?.kind ?? ''), a: endAsNamed(nodes, String(l?.a ?? '')), b: endAsNamed(nodes, String(l?.b ?? '')) });

/** A System's model with every field in its place and order (the fields a kind has not dropped), its links' ends as their
 *  nodes and interfaces are named. */
export function normalizeSystem(m) {
  const nodes = Array.isArray(m?.nodes) ? m.nodes.map(normalNode) : [];
  return { format: SYSTEM_FORMAT, version: SYSTEM_VERSION, name: String(m?.name ?? 'system'),
    nodes, links: Array.isArray(m?.links) ? m.links.map(l => normalLink(l, nodes)) : [] };
}

/** Why `id` is no node's id (#5446: a letter, then letters, digits and _), the System editor's and the MCP's words. */
export const nodeIdError = id => `'${id}' is not a node's id: a letter, then letters, digits and _`;

/** A System document's text read: { system } or { error } (not JSON, not a System, a newer version, a node's id that is
 *  no identifier). A bench's: `circuits` the project's circuits ({ path: text }), its sub-circuits' devices among its
 *  nodes (#7716, core/bench-flatten.js), each with its placement on the bench (`within`: U1, U1/U3). */
export function readBenchModel(text, { path = BENCH_PATH, project = null, circuits = null } = {}) {
  let m;
  try { m = JSON.parse(text); } catch (e) { return { error: `not a System document: ${e.message}` }; }
  // (a bench-only project's System: its bench's, #6433)
  // (its sub-circuits' devices its own, #7716: `circuits` the project's circuits, { path: text })
  if (m?.format === 'silinx-circuit' && Array.isArray(m.parts)) {
    const f = circuits ? flattenBench(m, circuits) : null, r = readBench(f?.model ?? m, path, project);
    // (a sub-circuit's device: its placement on the bench, `within`, U1 or U1/U3, its row's meta, #7716)
    return f && r.system ? { system: { ...r.system, nodes: r.system.nodes.map((n) => (f.within[lc(n.id)] ? { ...n, within: f.within[lc(n.id)] } : n)) } } : r;
  }
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.format !== SYSTEM_FORMAT) return { error: `not a System document (its format is not '${SYSTEM_FORMAT}')` };
  if (!Number.isInteger(m.version) || m.version < 1) return { error: 'not a System document (no version)' };
  if (m.version < SYSTEM_VERSION) return { error: OLD_SYSTEM };
  if (m.version > SYSTEM_VERSION) return { error: `a System document of version ${m.version}: this Silinx reads version ${SYSTEM_VERSION}` };
  const system = normalizeSystem(m);
  // (a node's id an identifier, #5446: it names its build folder, build/nodes/<id>/; the editor and the MCP make no other)
  const bad = system.nodes.find(n => !isName(n.id));
  if (bad) return { error: nodeIdError(bad.id) };
  // (a node's base language one of its kind's, #5488: never replaced by the default unsaid)
  const wrong = (Array.isArray(m.nodes) ? m.nodes : []).find(n => n?.lang != null && nodeLangs(n.kind).length && langError(n.kind, n.lang));
  if (wrong) return { error: `node ${wrong.id}: ${langError(wrong.kind, wrong.lang)}` };
  return { system };
}

/** A System's text, as saved: its normalized model, two spaces, a last newline. */
export const writeSystem = m => `${JSON.stringify(normalizeSystem(m), null, 2)}\n`;

/** A link's end ('node.interface') split: { node, iface }, or null (no dot). */
export function linkEnd(end) {
  const s = String(end || ''), i = s.indexOf('.');
  return i > 0 && i < s.length - 1 ? { node: s.slice(0, i), iface: s.slice(i + 1) } : null;
}

/** A project's bench's circuit (#6328's third step, the assembly model), its node's id `bench`, at the project's root (#7426). */
export const BENCH_PATH = 'bench.circ.json';
/** A project's bench of format 3 (#6477 to #7426), in its folder bench/: moved to the root (BENCH_PATH) as the project
 *  opens (core/project-open.js); read as its bench till then. */
export const FOLDER_BENCH_PATH = 'bench/bench.circ.json';
const BENCH_ID = 'bench';
/** A new multi-device project's files (#6328, #6477): its bench, `bench.circ.json`, empty, its System its bench's (no
 *  System document), its boards placed on it by the user (each a node of the System); a processor board's single device
 *  project's too, its board's part placed then (core/processor-board.js processorProject: no System document, #7735). */
export function newSystemFiles(name, lang = 'vhdl') {
  // (its bench alone, #6477: a bench-only project, its System its bench's)
  const bench = { format: 'silinx-circuit', version: 1, name: BENCH_ID, lang: lang === 'verilog' ? 'verilog' : 'vhdl', parts: [], wires: [] };
  return [{ path: BENCH_PATH, text: `${JSON.stringify(bench, null, 2)}\n` }];
}

// ------------------------------------------------------------------ a bench's part as a node (#6431)
// (a UART's settings by default, core/bench-edit.js's: not imported, the page's start-up loading this module)
const UART_DEFAULTS = { baud: 9600, frame: '8N1' };

/** The node kinds a part of a bench is (#6431, #6433), each described (#6051: no node kind tested
 *  by its name): its settings as its part's properties (`props`, in their order), whether a board part is it (`board`: a
 *  microcontroller's board or an FPGA's), an instrument's part type and id prefix (`part`, `prefix`), its interfaces when
 *  its part says none (core/bench-edit.js addNode's: a microcontroller's its board's UARTs and its network's MQTT, a
 *  terminal's one UART, a broker's MQTT, an FPGA's none), its language when its part says none (a microcontroller of one
 *  language: the Pico's MicroPython). Here, as the circuit's normal form keeps a part's node settings on the page's
 *  start-up (#6440). */
const PART_KINDS = {
  fpga: { props: ['module', 'variant', 'speed', 'constraints', 'pins', 'ps', 'psClocks', 'psMap', 'psFn', 'psEmio', 'lang', 'vhdlStandard', 'verilogStandard', 'modules', 'usb', 'interfaces'], board: true, interfaces: () => [] },
  mcu: { props: ['firmware', 'runtime', 'lang', 'modules', 'usb', 'interfaces'], board: true, mcu: true,
    interfaces: (board) => { const b = mcuBoard(board); return [...Object.keys(b?.uarts ?? {}).map((name) => ({ name, kind: 'uart', ...UART_DEFAULTS })), ...(b?.network ? [{ name: 'mqtt', kind: 'mqtt' }] : [])]; },
    lang: (board) => mcuBoard(board)?.langs?.[0] ?? null },
  terminal: { props: ['interfaces'], part: 'terminal', prefix: 'T', interfaces: () => [{ name: 'serial', kind: 'uart', ...UART_DEFAULTS }] },
  broker: { props: ['interfaces', 'links'], part: 'mqtt-broker', prefix: 'MB', network: true, interfaces: () => [{ name: 'mqtt', kind: 'mqtt' }] },
};
/** The node settings a part of each node kind keeps as its properties, in their order. */
export const NODE_PROPS = Object.fromEntries(Object.entries(PART_KINDS).map(([k, x]) => [k, x.props]));
/** The parts that are a System's nodes but not boards: a Terminal, an MQTT broker (their types by node kind, core/circuit-boards.js). */
export const INSTRUMENT_PARTS = Object.fromEntries(Object.entries(PART_KINDS).filter(([, x]) => x.part).map(([k, x]) => [k, x.part]));

/** The node kind a part of the bench is (`d` its definition, core/circuit-parts.js partDef's): 'fpga', 'mcu', 'terminal',
 *  'broker', or null (a part that is no node). A device's own chip (#6840, chip:<part>-<package>, no board) is an FPGA's
 *  node too (#7189: every device on the bench a node, its settings on its part), its board none; a microcontroller's chip
 *  (#7662, core/mcu-chips.js) its board's node, a microcontroller's. */
export function partNodeKind(p, d) {
  if (d?.kind === 'node') return d.node;   // (a Terminal, an MQTT broker: core/circuit-boards.js INSTRUMENTS)
  if (d?.kind === 'chip' && !mcuBoard(d.board)) return 'fpga';
  if (d?.kind !== 'board' && d?.kind !== 'chip') return null;
  return Object.keys(PART_KINDS).find((k) => PART_KINDS[k].board && !PART_KINDS[k].mcu === !mcuBoard(d.board));
}

// a broker part's MQTT links as written: [{ id, a, b }], an entry with no id or ends left out
const normalLinks = (list) => (Array.isArray(list) ? list : []).filter((l) => l?.id && linkEnd(l.a) && linkEnd(l.b)).map((l) => ({ id: String(l.id), a: String(l.a), b: String(l.b) }));

/**
 * A part's node settings in their normal form (the circuit's normal form keeps them, core/circuit.js normalizeCircuit):
 * those the part has of its node kind's (NODE_PROPS), each as the System document writes it; {} for a part that is no
 * node. `d` its definition.
 */
export function partNodeProps(p, d) {
  const kind = partNodeKind(p, d);
  if (!kind) return {};
  const given = NODE_PROPS[kind].filter((k) => p[k] != null);
  if (!given.length) return {};
  const node = normalizeSystem({ nodes: [{ id: 'n', kind, board: d?.board ?? null, ...Object.fromEntries(given.map((k) => [k, p[k]])) }] }).nodes[0];
  return Object.fromEntries(given.map((k) => [k, k === 'links' ? normalLinks(p.links) : node[k]]).filter(([, v]) => v != null));
}

// ------------------------------------------------------------------ the System made from its bench (#6431)
const lc = (s) => String(s ?? '').toLowerCase();
// the diagram's place of a node: its part's on the bench, in the System diagram's pixels
const SCALE = 20;
/** Whether a part (`d` its definition) is a System's node: a board, a device's own chip (#7189), or an instrument (a
 *  Terminal, an MQTT broker). */
export const isNodePart = (d) => d?.kind === 'board' || d?.kind === 'node' || d?.kind === 'chip';

/** The node id of a bench at `path`: its folder's name (`bench/bench.circ.json` of format 3: bench; a single device
 *  project's `shield/shield.circ.json`: shield), or `bench` (the project's at its root, `bench.circ.json`, #7426). */
export const benchNodeId = (path) => /^([^/]+)\//.exec(String(path ?? ''))?.[1] ?? 'bench';

/**
 * The System of a bench `m` (a circuit, normalized) at `path`, named `name`: core/bench-doc.js's model (normalized),
 * made from the bench alone. Its nodes: each board part's and instrument part's, in the bench's order, then the bench's
 * own (a circuit node, `bench: true` at `bench.circ.json`); its links: its brokers' MQTT links. Its cables stay
 * the bench's, the System's links as the run and the check take a bench's (core/circuit-cables.js withCableLinks,
 * core/bench-check-circuit.js withBenchCables). `defOf(type)`: a part's definition.
 */
export function benchModelOf(m, { path = BENCH_PATH, name = 'system', defOf }) {
  const nodes = [], mqtt = [];
  for (const p of m?.parts ?? []) {
    const d = defOf(p.type), kind = partNodeKind(p, d);
    if (!kind) continue;
    const props = partNodeProps(p, d), id = String(p.label || p.id);
    const { links, ...settings } = props;
    const k = PART_KINDS[kind], lang = !settings.lang ? k.lang?.(d.board) : null;
    nodes.push({ id, kind, ...(k.board ? { board: d.board ?? null } : {}), ...(d.kind === 'chip' ? { chip: String(p.type).replace(/^chip:/, '') } : {}), ...(lang ? { lang } : {}), ...settings,
      interfaces: settings.interfaces ?? k.interfaces(d?.board), x: (p.x ?? 0) * SCALE, y: (p.y ?? 0) * SCALE });
    if (links) mqtt.push(...links.map((l) => ({ id: l.id, kind: 'mqtt', a: l.a, b: l.b })));
  }
  // (a System's bench, `bench.circ.json`, marked so, #6328: run with its boards; a single device project's assembly not)
  nodes.push({ id: benchNodeId(path), kind: 'circuit', circuit: path, ...(path === BENCH_PATH ? { bench: true } : {}), ...(m?.spiHz ? { spiHz: m.spiHz } : {}), interfaces: [],
    // (in the block view below its parts' nodes)
    x: 0, y: nodes.length ? Math.max(...nodes.map((n) => n.y)) + 200 : 0 });
  return normalizeSystem({ name, nodes, links: mqtt });
}

// the circuit node of a System that is its bench: the one at BENCH_PATH, else the first whose circuit holds a board part
// naming one of its nodes on that board, else none
function benchNodeOf(sys, circuits, defOf) {
  const cs = sys.nodes.filter((n) => n.circuit);
  const holds = (n) => (circuits[n.id]?.parts ?? []).some((p) => { const d = defOf(p.type); return d?.kind === 'board' && sys.nodes.some((q) => lc(q.id) === lc(p.label || p.id) && q.board === d.board); });
  return cs.find((n) => n.circuit === BENCH_PATH) ?? cs.find(holds) ?? null;
}

/**
 * A System document `sys` (normalized) migrated onto its bench (#6431): { path (the bench's), model (the bench, its parts
 * carrying their nodes' settings), warnings } or { error }. `circuits`: { node id: its circuit, normalized } (its circuit
 * nodes'). The bench is the circuit node at `bench.circ.json`, else the one whose circuit holds the System's boards,
 * else a new one at `bench.circ.json`. Each FPGA and microcontroller node's settings go onto its board part (the
 * part labelled with its id on its board), a board not on the bench placed to the right of its parts; a terminal or a
 * broker node becomes its part; each link a cable (an MQTT link its broker's). `defOf(type)`: a part's definition;
 * `boardType(board)`: the part type of a board, or null when it has none; `lang`: a new bench's language.
 */
export function benchFromSystem(sys, circuits = {}, { defOf, boardType, lang = 'vhdl' }) {
  const at = benchNodeOf(sys, circuits, defOf), path = at?.circuit ?? BENCH_PATH, warnings = [];
  const m0 = at ? circuits[at.id] : null;
  const m = { format: 'silinx-circuit', version: 1, name: m0?.name ?? benchNodeId(path), lang: m0?.lang ?? (lang === 'verilog' ? 'verilog' : 'vhdl'),
    ...(m0 ?? {}), parts: [...(m0?.parts ?? [])].map((p) => ({ ...p })), wires: [...(m0?.wires ?? [])], cables: [...(m0?.cables ?? [])] };
  if (at?.spiHz) m.spiHz = at.spiHz;
  for (const n of sys.nodes.filter((x) => x.circuit && x !== at)) warnings.push(`${n.id}: a circuit of no board, not on the bench (${n.circuit})`);
  const used = new Set([...m.parts, ...m.wires, ...m.cables].map((x) => lc(x.id)));
  const freeId = (pfx) => { let k = 1; while (used.has(lc(`${pfx}${k}`))) k++; used.add(lc(`${pfx}${k}`)); return `${pfx}${k}`; };
  // (a new part to the right of the bench's parts, its top on the bench's first row)
  const right = () => Math.ceil(Math.max(0, ...m.parts.map((p) => (p.x ?? 0) + (defOf(p.type)?.size?.x1 ?? 6) + 4)));
  const settings = (n, kind) => Object.fromEntries(NODE_PROPS[kind].filter((k) => k !== 'links' && n[k] != null).map((k) => [k, n[k]]));
  for (const n of sys.nodes.filter((x) => PART_KINDS[x.kind]?.board)) {
    const i = m.parts.findIndex((p) => lc(p.label || p.id) === lc(n.id) && defOf(p.type)?.board === n.board);
    if (i >= 0) { m.parts[i] = { ...m.parts[i], label: n.id, ...settings(n, n.kind) }; continue; }
    const type = n.board && boardType(n.board);
    if (!type) return { error: `${n.id}: its board ${n.board ?? '(none)'} has no part to place on the bench` };
    const d = defOf(type);
    m.parts.push({ id: freeId(d?.prefix ?? 'X'), type, x: Math.ceil(right() - (d?.size?.x0 ?? 0)), y: Math.round(-(d?.size?.y0 ?? 0)), label: n.id, ...settings(n, n.kind) });
  }
  const mqtt = sys.links.filter((l) => l.kind === 'mqtt');
  for (const n of sys.nodes.filter((x) => PART_KINDS[x.kind]?.part)) {
    const k = PART_KINDS[n.kind], type = k.part, i = m.parts.findIndex((p) => p.type === type && lc(p.label || p.id) === lc(n.id));
    const links = k.network ? mqtt.filter((l) => [l.a, l.b].some((e) => lc(linkEnd(e)?.node) === lc(n.id))).map(({ id, a, b }) => ({ id, a, b })) : null;
    const props = { label: n.id, ...settings(n, n.kind), ...(links?.length ? { links } : {}) };
    if (i >= 0) m.parts[i] = { ...m.parts[i], ...props };
    else m.parts.push({ id: freeId(k.prefix), type, x: right(), y: 0, ...props });
  }
  for (const l of sys.links.filter((x) => x.kind !== 'mqtt')) if (!m.cables.some((c) => lc(c.id) === lc(l.id))) m.cables.push({ id: l.id, a: l.a, b: l.b });
  if (!m.cables.length) delete m.cables;
  return { path, model: m, warnings };
}

// ------------------------------------------------------------------ a bench-only project's System (#6433)
/** A bench part's definition as a System reads it, without the parts' library (core/circuit-parts.js, out of the page's
 *  start-up): a microcontroller's board part (its type its board's id), an FPGA board's (`fpga-<board>`), a device's own
 *  chip (`chip:<part>-<package>`, #6840, #7657: an FPGA node, not dropped), an instrument's (a Terminal, an MQTT broker);
 *  null for any other part. */
export function benchPartDef(type) {
  const t = String(type ?? '');
  if (mcuBoard(t)) return { kind: 'board', board: t };
  // (a microcontroller's chip, #7662: its board's)
  if (/^chip:[a-z0-9][a-z0-9-]*-[a-z]+\d+[a-z]*$/i.test(t)) return { kind: 'chip', ...(MCU_CHIP_BOARDS[t.toLowerCase()] ? { board: MCU_CHIP_BOARDS[t.toLowerCase()] } : {}) };
  const f = /^fpga-(.+)$/.exec(t);
  if (f) return { kind: 'board', board: f[1] };
  const node = Object.keys(INSTRUMENT_PARTS).find((k) => INSTRUMENT_PARTS[k] === t);
  return node ? { kind: 'node', node, prefix: PART_KINDS[node].prefix } : null;
}

// a bench's System, read as a System document's (its node ids identifiers)
function readBench(m, path, project) {
  // (its System's name its own, `system`, a migrated document's; else after its project when it is known, as a new System
  // project's document was)
  const system = benchModelOf(m, { path, name: m.system ? String(m.system) : project ? String(project).replace(/\W/g, '_') : String(m.name ?? benchNodeId(path)), defOf: benchPartDef });
  const bad = system.nodes.find((n) => !isName(n.id));
  return bad ? { error: nodeIdError(bad.id) } : { system };
}

/** Whether `path` is a project's bench (#6433; a System document of before is read only by its migration, #7925). */
export const isSystemSource = (path) => path === BENCH_PATH || path === FOLDER_BENCH_PATH || path === OLD_BENCH_PATH;
/** A processor board's single device project's bench of before (#5898, #6477): renamed bench.circ.json when the project
 *  opens (#6788, core/bench-migrate.js renameOldBench); read as its bench till then. */
export const OLD_BENCH_PATH = 'shield/shield.circ.json';

/** A project's bench (`files` its paths): `bench.circ.json` (#6431, #6433), a processor board's bench of before
 *  (`shield/shield.circ.json`, #6477, till it opens, #6788); null when it has none. A System document of before
 *  (`.sys.json`) is never it: only the migration reads one (core/bench-migrate.js, #7925), and one it refused is shown as
 *  a file, nothing run from it. */
export const benchFileOf = (files = []) => [BENCH_PATH, FOLDER_BENCH_PATH, OLD_BENCH_PATH].find((p) => files.includes(p)) ?? null;

/** A System's text as written to its file `path` (#6477): a System document's (writeSystem), or a bench-only project's
 *  bench's (`text` the bench's now; the System editor's save on it till it is retired): each node's settings written onto
 *  its part (its part's of before replaced), a new node's part placed, a removed node's part gone, a new link a cable, a
 *  broker's MQTT links its part's; the bench's other parts, wires and cables as they are. `defOf`: a part's definition
 *  (core/circuit-parts.js partDef: a new part placed by its size; the light one by default); `cables`: the System's links
 *  are all of the bench's cables (the System editor's model), a cable none of them is gone. */
export function systemFileText(path, system, text = '', { defOf = benchPartDef, cables = false } = {}) {
  if (!/\.circ\.json$/i.test(String(path ?? ''))) return writeSystem(system);
  const m0 = JSON.parse(text || 'null') ?? { format: 'silinx-circuit', version: 1, name: benchNodeId(path), parts: [], wires: [] };
  const id = benchNodeId(path), sys0 = normalizeSystem(system);
  const sys = sys0.nodes.some((n) => n.circuit === path) ? sys0 : { ...sys0, nodes: [...sys0.nodes, { id, kind: 'circuit', circuit: path, interfaces: [] }] };
  const r = benchFromSystem(sys, { [id]: m0 }, { defOf, boardType: (b) => (mcuBoard(b) ? b : b ? `fpga-${b}` : null) });
  if (r.error) throw new Error(r.error);
  const KEYS = new Set(Object.values(NODE_PROPS).flat()), ids = new Set(sys.nodes.map((n) => lc(n.id)));
  const parts = r.model.parts.filter((p) => !partNodeKind(p, benchPartDef(p.type)) || ids.has(lc(p.label || p.id))).map((p) => {
    const kind = partNodeKind(p, benchPartDef(p.type)), n = kind && sys.nodes.find((x) => x.kind === kind && lc(x.id) === lc(p.label || p.id));
    if (!n) return p;
    const out = Object.fromEntries(Object.entries(p).filter(([k]) => !KEYS.has(k)));
    for (const k of NODE_PROPS[kind]) {
      if (k === 'links') { const ls = sys.links.filter((l) => l.kind === 'mqtt' && [l.a, l.b].some((e) => lc(linkEnd(e)?.node) === lc(n.id))).map(({ id: lid, a, b }) => ({ id: lid, a, b })); if (ls.length) out.links = ls; }
      else if (n[k] != null && !(typeof n[k] === 'object' && !Array.isArray(n[k]) && !Object.keys(n[k]).length)) out[k] = n[k];
    }
    return out;
  });
  // (its links all of its cables, the System editor's: a cable its link is no more, gone)
  const kept = cables ? (r.model.cables ?? []).filter((c) => sys.links.some((l) => lc(l.id) === lc(c.id))) : r.model.cables;
  const out = { ...r.model, parts, ...(kept?.length ? { cables: kept } : {}) };
  if (!kept?.length) delete out.cables;
  return `${JSON.stringify(out, null, 2)}\n`;
}

// Silinx - the microcontrollers' boards (#5496: out of core/bench-doc.js, beside the FPGA boards' files, core/boards.js): the
// Arduinos, the Explorer 16/32, the PICDEM 2 Plus, the Picos, the ESP32 DevKits, the micro:bit, the STM32's and the MSP430's boards: their pins,
// their level, their clock, their buses. Isomorphic module.
import { archLangs, mcuKind } from './device-classes.js';

/** The Pico's Python firmwares (#5697): a node's `runtime`, MicroPython when it has none; and their names. Here, not beside
 *  the firmware's files (core/rp2040-firmware.js), which the page then loads on first use. */
export const RP2040_RUNTIMES = ['micropython', 'circuitpython'];
export const RUNTIME_NAMES = { micropython: 'MicroPython', circuitpython: 'CircuitPython' };

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const digital = n => Array.from({ length: n }, (_, i) => `D${i}`);
const analog = n => Array.from({ length: n }, (_, i) => `A${i}`);
// the PIC24FJ1024GB610's port pins (100 pins: PORTA to PORTG, those its package has)
const PIC24_PINS = { A: [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 14, 15], B: [...Array(16).keys()], C: [1, 2, 3, 4, 12, 13, 14, 15],
  D: [...Array(16).keys()], E: [...Array(10).keys()], F: [0, 1, 2, 3, 4, 5, 7, 8, 12, 13], G: [0, 1, 2, 3, 6, 7, 8, 9, 12, 13, 14, 15] };
const esp32Pins = () => [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].map(n => `GPIO${n}`);
// (an ESP32-C3-DevKitM-1's header pins, #6645: GPIO0…GPIO10, GPIO20, GPIO21; its GPIO18 and GPIO19 its USB's, MicroPython's
// USB Serial/JTAG, not its program's; an ESP32-S3-DevKitC-1's: GPIO0…GPIO21, GPIO35…GPIO48)
const esp32c3Pins = () => [...Array(11).keys(), 20, 21].map(n => `GPIO${n}`);
// (a XIAO ESP32C3's pads D0…D10, #10123, Seeed's wiki's pin map)
const xiaoC3Pins = () => [2, 3, 4, 5, 6, 7, 21, 20, 8, 9, 10].map(n => `GPIO${n}`);
// (an ESP32-C3 SuperMini's, #10123, Nologo Tech's pin map)
const superMiniPins = () => [5, 6, 7, 8, 9, 10, 20, 21, 0, 1, 2, 3, 4].map(n => `GPIO${n}`);
// (an Arduino Nano ESP32's, #10123: D1, D0, D2…D13, A0…A7, B0, B1)
const nanoEsp32Pins = () => [43, 44, 5, 6, 7, 8, 9, 10, 17, 18, 21, 38, 47, 48, 1, 2, 3, 4, 11, 12, 13, 14, 46, 0].map(n => `GPIO${n}`);
const xiaoS3Pins = () => [1, 2, 3, 4, 5, 6, 43, 44, 7, 8, 9, 21].map(n => `GPIO${n}`);   // (GPIO21 its LED's)
const d1MiniPins = () => [...[0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16].map(n => `GPIO${n}`), 'A0'];
const esp32s3Pins = () => [...Array(22).keys(), ...Array.from({ length: 14 }, (_, i) => 35 + i)].map(n => `GPIO${n}`);
// (a Pico's LED on GP25; a W board's GPIO25 is its wireless chip's chip select, its LED that chip's: no pin of its, #9711)
const picoPins = ({ w = false } = {}) => [...[...Array(23).keys()], ...(w ? [] : [25]), 26, 27, 28].map(n => `GP${n}`);
// (the Picos' SPI and I²C buses, MicroPython's SPI(0), SPI(1), I2C(0) and I2C(1) on their default pins, the Pico SDK's
// pico.h's and pico2.h's: the RP2040's, #9095, and the RP2350's, #6644)
const picoBuses = () => ({ spis: { SPI0: { sck: 'GP18', mosi: 'GP19', miso: 'GP16', ss: 'GP17' }, SPI1: { sck: 'GP10', mosi: 'GP11', miso: 'GP8', ss: 'GP9' } },
  i2cs: { I2C0: { scl: 'GP5', sda: 'GP4' }, I2C1: { scl: 'GP7', sda: 'GP6' } } });
// (a micro:bit's edge connector's GPIOs: 17 and 18 are its 3V, #6646)
const nano33BlePins = () => [35, 42, 43, 44, 47, 45, 46, 23, 21, 27, 34, 33, 40, 13, 4, 5, 30, 29, 31, 2, 28, 3].map(n => `P${n}`);   // (D1, D0, D2…D13, A0…A7)
const microbitPins = () => [...[...Array(17).keys()], 19, 20].map(n => `P${n}`);
// (the STM32 boards', #6647: their headers' port pins. A Nucleo-64's morpho connectors hold every pin of its STM32F401RE
// (its LQFP64 has no PB11) but its SWD's (PA13, PA14), its LSE crystal's (PC14, PC15) and its HSE's (PH0, PH1: the
// ST-Link's 8 MHz); a Blue Pill's two rows hold its STM32F103C8's but its SWD's (on its own header) and PB2 (its BOOT1
// jumper's); a Black Pill's two rows its STM32F411CE's but its SWD's (its own header) and its 25 MHz crystal's, #10122)
const port = (p, bits) => bits.map(b => `P${p}${b}`);
// (a Nucleo-64's Arduino header's D2-D12 and A0-A5, and what its ST-Link is on)
const NUCLEO_ARDUINO = ['PA10', 'PB3', 'PB5', 'PB4', 'PB10', 'PA8', 'PA9', 'PC7', 'PB6', 'PA7', 'PA6', 'PA0', 'PA1', 'PA4', 'PB0', 'PC1', 'PC0'];
const NUCLEO_USED = { PA2: 'the ST-Link\'s virtual COM port\'s TX (USART2)', PA3: 'the ST-Link\'s virtual COM port\'s RX (USART2)' };
const range16 = (...skip) => [...Array(16).keys()].filter(b => !skip.includes(b));
const nucleoPins = () => [...port('A', range16(13, 14)), ...port('B', range16(11)), ...port('C', range16(14, 15)), 'PD2'];
const blackPillPins = () => [...port('A', range16(13, 14)), ...port('B', range16(11)), ...port('C', [13, 14, 15])];
const bluePillPins = () => [...port('A', range16(13, 14)), ...port('B', range16(2)), ...port('C', [13, 14, 15])];
// (the RA4M1's pins an Arduino Uno R4 WiFi's LED matrix is on, #10124, in its schematic's order, ABX00087, sheet 1's 0 to 10)
const MATRIX_PINS = ['P003', 'P004', 'P011', 'P012', 'P013', 'P015', 'P204', 'P205', 'P206', 'P212', 'P213'];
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
// (the dsPIC33EP512MU810's, its 100-pin package's: the PIC24's but RF7, no port of it, its VUSB, #5506)
const dspic33Pins = () => pic24Pins().filter(p => p !== 'RF7');
// (the PIC32MX360F512L's, its 100-pin package's: the PIC24's and RF6, its pin 55, #5506)
const pic32Pins = () => pic24Pins().flatMap(p => (p === 'RF7' ? ['RF6', p] : [p]));
// (a PIC16F877A's port pins: RA0..RA5, RB0..RB7, RC0..RC7, RD0..RD7, RE0..RE2)
const pic16Pins = () => [['A', 6], ['B', 8], ['C', 8], ['D', 8], ['E', 3]].flatMap(([p, n]) => Array.from({ length: n }, (_, k) => `R${p}${k}`));
// an 8-pin PIC12 on the PICDEM 4 (#10068), in the upper pins of its other socket, U5: silinx-pic24's PICDEM_4.u5; no USART, GP3 an input only
const PIC12_U5 = { lines: { RA0: 'GP0', RA1: 'GP1', RA2: 'GP2', RA5: 'GP3', RA6: 'GP4', RA7: 'GP5' }, pins: ['GP0', 'GP1', 'GP2', 'GP3', 'GP4', 'GP5'], inputOnly: ['GP3'], uarts: {} };
// ... and a 14-pin PIC16 in it, whole: its RA3 an input only
const PIC14_U5 = { lines: { RA0: 'RA0', RA1: 'RA1', RA2: 'RA2', RA5: 'RA3', RA6: 'RA4', RA7: 'RA5', RB0: 'RC0', RB1: 'RC1', RB2: 'RC2', RB3: 'RC3', RB4: 'RC4', RB5: 'RC5' },
  pins: ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RC0', 'RC1', 'RC2', 'RC3', 'RC4', 'RC5'], inputOnly: ['RA3'], uarts: {} };

// a memory's size; an AVR's memories
const bytes = (size) => ({ size, unit: 'bytes' }), words = (size) => ({ size, unit: 'program words' });
const avrMemory = (flash, ram = 2048) => ({ flash: bytes(flash), ram: bytes(ram), stack: true });
const usb = (vendor, product, not = null) => ({ vendor, product, ...(not ? { not } : {}) });

// the AVR boards' header pins, each its chip's port pin (their Arduino variants' pins_arduino.h, core/avr-chips.js):
// names in order, each its port pin: D0 PD0, D1 PD1…
const named = (prefix, pins) => Object.fromEntries(pins.split(' ').map((p, i) => [`${prefix}${i}`, p]));

const MEGA_PORTS = {
  ...named('D', ['PE0 PE1 PE4 PE5 PG5 PE3 PH3 PH4 PH5 PH6 PB4 PB5 PB6 PB7 PJ1 PJ0 PH1 PH0 PD3 PD2 PD1 PD0',
    'PA0 PA1 PA2 PA3 PA4 PA5 PA6 PA7 PC7 PC6 PC5 PC4 PC3 PC2 PC1 PC0 PD7 PG2 PG1 PG0 PL7 PL6 PL5 PL4 PL3 PL2 PL1 PL0 PB3 PB2 PB1 PB0'].join(' ')),
  ...named('A', 'PF0 PF1 PF2 PF3 PF4 PF5 PF6 PF7 PK0 PK1 PK2 PK3 PK4 PK5 PK6 PK7'),
};
const UNO_PORTS = { ...named('D', 'PD0 PD1 PD2 PD3 PD4 PD5 PD6 PD7 PB0 PB1 PB2 PB3 PB4 PB5'), ...named('A', 'PC0 PC1 PC2 PC3 PC4 PC5') };

// (its SPI on the ICSP header alone; A6 to A11 are D4, D6, D8, D9, D10 and D12)
const LEONARDO_PORTS = {
  ...named('D', 'PD2 PD3 PD1 PD0 PD4 PC6 PD7 PE6 PB4 PB5 PB6 PB7 PD6 PC7'), ...named('A', 'PF7 PF6 PF5 PF4 PF1 PF0'),
  MISO: 'PB3', SCK: 'PB1', MOSI: 'PB2',
};
// (SparkFun's names, the Leonardo's core's numbers; its bootloader taken as the Leonardo's Caterina, SparkFun's not read: its SPI on D14 to D16; D17 its RX LED's alone, on no header)
const PRO_MICRO_PORTS = { ...named('D', 'PD2 PD3 PD1 PD0 PD4 PC6 PD7 PE6 PB4 PB5 PB6'), D14: 'PB3', D15: 'PB1', D16: 'PB2', D17: 'PB0', ...named('A', 'PF7 PF6 PF5 PF4') };
const NANO_PORTS = { ...UNO_PORTS, A6: 'ADC6', A7: 'ADC7' };

/** The microcontrollers' boards: their engine (`arch`: avr, avr8js's; pic24, dspic33, pic16 and pic32, silinx-pic24's; rp2040, rp2040js's; esp32, nrf52 (the micro:bit) and nrf52840, MicroPython in WebAssembly; stm32 and ra4m1, silinx-cortexm's; msp430, silinx-msp430's), their pins, their I/O
 *  voltage, their network (`network`: an MQTT interface it may have), the QEMU machine that runs their real firmware (`qemu`: server/qemu-machines.js's, #9773), their firmware's kinds (`firmwares`: its files' extensions; a MicroPython board's its program's), the languages it
 *  takes (`langs`, its kind's, the first its default), its Python firmwares (`runtimes`: a node's `runtime`, the first its default, #5697), their UARTs ({ name: { tx, rx } }), their SPI buses ({ name: { sck, mosi, miso, ss } }), their I²C buses
 *  ({ name: { scl, sda } }). The Explorer 16/32's UART is its USB-UART's pins (the MCP2221A's: the device's TX RF5, its
 *  RX RF4), any UART module its program maps there through PPS; its clock the 8 MHz crystal (Fcy its configuration
 *  words'); its SPI buses its mikroBUS sockets' (silinx-pic24's EXPLORER_1632.mikrobus: any SPI module its program maps
 *  there through PPS, SS the program's pin, #6074), its I²C bus I2C1's pins (RA14, RA15: both sockets').
 *  Then what the rest of Silinx reads of a board (#11096): its node's id in a new project (`nodeId`) and, where it is another,
 *  when it is placed on the bench (`placedId`); its examples' suffix, when it has examples of its own (`examples`: another's of its type are not
 *  its, their bench wired to their board's headers, #6645); its own LED's name and pin, its tip on the bench (`ledName`: a Pico W's is
 *  its wireless chip's, not drawn live, #8515);
 *  its memories (`memory`): its flash (an AVR's bytes under Arduino's bootloader, as arduino-cli counts them), its RAM (`stack`:
 *  the static data warned past three quarters of it, arduino-cli's "Low memory available"), a Python board's RAM its chip's
 *  (MicroPython's heap a part of it) and `fs` its MicroPython firmware's file system; its USB ids, as its maker gives them
 *  (`usbIds`: product null, any of the vendor's but `not`), those of its serial port when it is not on the USB device the board is
 *  programmed through (`serialUsbIds`: [] an adapter of any kind, #9395), and a Raspberry Pi chip's product waiting in BOOTSEL
 *  (`bootselUsb`, by Raspberry Pi's list, #8486).
 *  An AVR board's (core/avr-chips.js, core/avr-compile.js, core/stk500.js): its Fully Qualified Board Name (`fqbn`) and what
 *  arduino-cli is told besides (`cliProperties`), its pins' port pins (`avrPorts`), the pins it pulls up (`pullUps`), its bootloader's
 *  cycles from a reset not the RESET pin's (which makes it wait for an upload) to the program (`bootCycles`), one that leaves
 *  MCUSR and the watchdog as they are (`keepsWatchdog`), and its speed and the flash it leaves the program (`stk500`).
 *  An STM32 board's, for the pins a drawing's program is given (core/reactive-c-stm32.js): those taken before and after its others
 *  (`pinsFirst`, `pinsLast`) and those the board uses, for what (`pinsUsed`).
 *  An ESP's or a Nano 33 BLE's: what MicroPython's own build for the board changes of its chip's (`micropython`, #10123, core/esp32-chips.js
 *  boardChip; ports/esp32/boards/<board>, v1.29.0: its buses' default pins, mpconfigboard.h, and its pins' names, { name: GPIO },
 *  pins.csv: Pin('D0'), Pin.board.D0); the GPIOs of the UART its USB serial port or its firmware's console is on (`consolePins`:
 *  none, the chip's own USB) and those on none of its pads (`noPad`), core/reactive-py-pins.js. */
const BOARD_ROWS = [
  // (portResets: opening its USB serial port restarts it, its bootloader first: a real one waited for, #9248)
  { id: 'arduino-uno', name: 'Arduino Uno', arch: 'avr', portResets: true, mcu: 'ATmega328P', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(6)], firmwares: ['hex', 'elf'], uarts: { Serial: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { Wire: { scl: 'A5', sda: 'A4' } },
    nodeId: 'uno', ledName: 'LED L (D13)',
    fqbn: 'arduino:avr:uno', avrPorts: UNO_PORTS,
    bootCycles: 26, stk500: { baud: 115200, flash: 32256 },   // (Optiboot, 512 bytes at the flash's top; its cycles counted on Arduino's own optiboot_atmega328.hex)
    memory: avrMemory(32256),
    usbIds: [usb('2341', '0043'), usb('2341', '0001'), usb('2341', '0243'), usb('2a03', '0043'), usb('1a86', '7523')] },   // (its ATmega16U2, Arduino's two vendor ids; the CH340 of its clones)
  { id: 'arduino-nano', name: 'Arduino Nano', arch: 'avr', portResets: true, mcu: 'ATmega328P', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(8)], firmwares: ['hex', 'elf'], inputOnly: ['A6', 'A7'], uarts: { Serial: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { Wire: { scl: 'A5', sda: 'A4' } },
    nodeId: 'nano', ledName: 'LED L (D13)',
    fqbn: 'arduino:avr:nano:cpu=atmega328', avrPorts: NANO_PORTS,
    bootCycles: 26, stk500: { baud: 115200, flash: 32256 },
    memory: avrMemory(30720),
    usbIds: [usb('0403', '6001'), usb('1a86', '7523')] },   // (its FT232RL; the CH340)
  // (the Arduino Pro Mini at 5 V and 16 MHz, #10121: SparkFun's DEV-11113; no USB (`adapter`): its Serial and its programs through
  // a USB-serial adapter on its serial header, whose DTR restarts it)
  { id: 'arduino-pro-mini', name: 'Arduino Pro Mini', arch: 'avr', portResets: true, adapter: true, mcu: 'ATmega328P', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(8)], firmwares: ['hex', 'elf'], inputOnly: ['A6', 'A7'], uarts: { Serial: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { Wire: { scl: 'A5', sda: 'A4' } },
    nodeId: 'mini', ledName: 'LED (D13)',
    fqbn: 'arduino:avr:pro:cpu=16MHzatmega328', avrPorts: NANO_PORTS,
    // (Arduino's ATmegaBOOT_168_atmega328.hex, run instruction by instruction, reads neither MCUSR nor the watchdog and has no `wdr`: after a
    // watchdog reset, the watchdog on at 16 ms, its 22,209,788 cycles (1.39 s) never end: reset again until its power is cut)
    keepsWatchdog: true, stk500: { baud: 57600, flash: 30720 },   // (its older bootloader, ATmegaBOOT_168's, 2 KB at its top)
    memory: avrMemory(30720),
    usbIds: [usb('0403', '6001'), usb('1a86', '7523')] },   // (no USB of its own: the adapter's on its serial header, an FT232R (SparkFun's FTDI Basic) or a CH340)
  // (the same board at 3.3 V and 8 MHz, #10430: SparkFun's DEV-11114; another board, not a choice of the one above: 8 MHz is within the
  // ATmega328P's 10 MHz from 2.7 V, DS40002061B, 29.3)
  { id: 'arduino-pro-mini-3v3', name: 'Arduino Pro Mini 3.3 V', arch: 'avr', portResets: true, adapter: true, mcu: 'ATmega328P', clockHz: 8e6, vio: 3.3, pins: [...digital(14), ...analog(8)], firmwares: ['hex', 'elf'], inputOnly: ['A6', 'A7'], uarts: { Serial: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { Wire: { scl: 'A5', sda: 'A4' } },
    nodeId: 'mini', ledName: 'LED (D13)',
    fqbn: 'arduino:avr:pro:cpu=8MHzatmega328', avrPorts: NANO_PORTS,
    // (#10430: Arduino's ATmegaBOOT_168_atmega328_pro_8MHz.hex does the same: 11,109,791 cycles, 1.39 s at 8 MHz)
    keepsWatchdog: true, stk500: { baud: 57600, flash: 30720 },
    memory: avrMemory(30720),
    usbIds: [usb('0403', '6001'), usb('1a86', '7523')] },   // (as the one at 5 V)
  // (the Arduino Mega 2560 R3, #10121: its headers' D0..D53 and A0..A15; its Serial on D0 and D1, through its ATmega16U2 the
  // USB's, Serial1 to Serial3 on D14..D19; its SPI on D50..D53, its Wire on D20 and D21)
  { id: 'arduino-mega', name: 'Arduino Mega 2560', arch: 'avr', portResets: true, mcu: 'ATmega2560', clockHz: 16e6, vio: 5, pins: [...digital(54), ...analog(16)], firmwares: ['hex', 'elf'],
    uarts: { Serial: { tx: 'D1', rx: 'D0' }, Serial1: { tx: 'D18', rx: 'D19' }, Serial2: { tx: 'D16', rx: 'D17' }, Serial3: { tx: 'D14', rx: 'D15' } },
    spis: { SPI: { sck: 'D52', mosi: 'D51', miso: 'D50', ss: 'D53' } }, i2cs: { Wire: { scl: 'D21', sda: 'D20' } },
    nodeId: 'mega', ledName: 'LED L (D13)',
    fqbn: 'arduino:avr:mega:cpu=atmega2560', avrPorts: MEGA_PORTS, pullUps: ['D20', 'D21'],   // (its SDA and SCL, 10 kΩ, RN1 of its schematic)
    bootCycles: 13421797,   // (stk500v2, counted on Arduino's own stk500boot_v2_mega2560.hex: it waits for an upload at every reset, 0.84 s)
    memory: avrMemory(253952, 8192),
    usbIds: [usb('2341', '0010'), usb('2341', '0042'), usb('2a03', '0010'), usb('2a03', '0042'), usb('2341', '0210'), usb('2341', '0242'), usb('1a86', '7523')] },   // (its ATmega16U2, the ids Arduino's own boards.txt gives it; the CH340 of its clones)
  // (the Arduino Leonardo, #10121: its Serial its ATmega32U4's own USB, no pins of its own (`usbCdc`), Serial1 on D0 and D1; its SPI on
  // its ICSP header alone, its Wire on D2 and D3; opening its serial port does not restart it)
  { id: 'arduino-leonardo', name: 'Arduino Leonardo', arch: 'avr', mcu: 'ATmega32U4', clockHz: 16e6, vio: 5, pins: [...digital(14), ...analog(6), 'MISO', 'SCK', 'MOSI'], firmwares: ['hex', 'elf'], usbCdc: 'Serial',
    uarts: { Serial1: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'SCK', mosi: 'MOSI', miso: 'MISO', ss: 'D10' } }, i2cs: { Wire: { scl: 'D3', sda: 'D2' } },
    nodeId: 'leonardo', ledName: 'LED L (D13)',
    fqbn: 'arduino:avr:leonardo', avrPorts: LEONARDO_PORTS,
    bootCycles: 1744,   // (Caterina, counted on Arduino's own Caterina-Leonardo.hex: after a watchdog's reset it starts the program with no wait for an upload)
    memory: avrMemory(28672, 2560),
    usbIds: [usb('2341', '0036'), usb('2341', '8036'), usb('2a03', '0036'), usb('2a03', '8036')] },   // (its own USB, its bootloader's and its sketch's, Arduino's boards.txt's)
  // (SparkFun's Pro Micro at 5 V and 16 MHz, #10121, DEV-12640: the Leonardo's chip on a DIP-24, D11, D12, D13, A4 and A5 on no pin
  // of its; its program's LED its RX LED, D17, on no header, lit at 0)
  { id: 'pro-micro', name: 'SparkFun Pro Micro', arch: 'avr', mcu: 'ATmega32U4', clockHz: 16e6, vio: 5, pins: [...digital(11), 'D14', 'D15', 'D16', 'D17', ...analog(4)], led: 'D17', ledOn: 0, firmwares: ['hex', 'elf'], usbCdc: 'Serial',
    uarts: { Serial1: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D15', mosi: 'D16', miso: 'D14', ss: 'D10' } }, i2cs: { Wire: { scl: 'D3', sda: 'D2' } },
    nodeId: 'micro', ledName: 'RX LED (D17)',
    fqbn: 'arduino:avr:leonardo', avrPorts: PRO_MICRO_PORTS,   // (Arduino's core has no Pro Micro)
    bootCycles: 1744,   // (taken as the Leonardo's)
    memory: avrMemory(28672, 2560),
    usbIds: [usb('1b4f', '9205'), usb('1b4f', '9206'), usb('2341', '8036')] },   // (its own USB, its bootloader's and its sketch's, SparkFun's pin data sheet's; its sketch's built as a Leonardo's)
  // (the same board at 3.3 V and 8 MHz, #10430: SparkFun's DEV-12587; another board, as the Pro Mini's: 8 MHz is the ATmega32U4's
  // highest at 2.7 V, its data sheet's features, Atmel-7766)
  { id: 'pro-micro-3v3', name: 'SparkFun Pro Micro 3.3 V', arch: 'avr', mcu: 'ATmega32U4', clockHz: 8e6, vio: 3.3, pins: [...digital(11), 'D14', 'D15', 'D16', 'D17', ...analog(4)], led: 'D17', ledOn: 0, firmwares: ['hex', 'elf'], usbCdc: 'Serial',
    uarts: { Serial1: { tx: 'D1', rx: 'D0' } }, spis: { SPI: { sck: 'D15', mosi: 'D16', miso: 'D14', ss: 'D10' } }, i2cs: { Wire: { scl: 'D3', sda: 'D2' } },
    nodeId: 'micro', ledName: 'RX LED (D17)',
    fqbn: 'arduino:avr:leonardo', cliProperties: ['build.f_cpu=8000000L'], avrPorts: PRO_MICRO_PORTS,
    bootCycles: 1744,   // (#10430: SparkFun's own Caterina for 8 MHz not read: the same count taken for it)
    memory: avrMemory(28672, 2560),
    usbIds: [usb('1b4f', '9203'), usb('1b4f', '9204'), usb('2341', '8036')] },   // (SparkFun's own boards.txt's)
  { id: 'explorer-1632', name: 'Explorer 16/32', arch: 'pic24', mcu: 'PIC24FJ1024GB610', clockHz: 8e6, vio: 3.3, pins: pic24Pins(), firmwares: ['hex'], uarts: { UART: { tx: 'RF5', rx: 'RF4' } },
    spiMapped: true, spis: { mikroBUS_A: { sck: 'RG6', mosi: 'RG8', miso: 'RG7', ss: 'RG9' }, mikroBUS_B: { sck: 'RB0', mosi: 'RF8', miso: 'RD2', ss: 'RB2' } }, i2cs: { I2C1: { scl: 'RA14', sda: 'RA15' } },
    nodeId: 'pic',
    memory: { flash: words(352256), ram: bytes(32 * 1024) },   // (the PIC24FJ1024GB610's program words to its last page, packages/silinx-pic24/src/device.js FLASH_WORDS)
    usbIds: [usb('04d8', null, ['00dd'])], serialUsbIds: [usb('04d8', '00dd')] },   // (its PKOB4, any Microchip product but the MCP2221A's 00dd, the board's USB-UART, which is not its debugger, #8492)
  // (the same board with the dsPIC33EP512MU810's module, MA330025-1, #5506: core/explorer-boards.js. RG2 and RG3, its USB's pins, are
  // inputs only, and both sockets' I²C is there; socket B's MISO is on its VBUS, no port: neither bus, `noBus` says why)
  { id: 'explorer-1632-dspic33', name: 'Explorer 16/32 (dsPIC33EP512MU810)', arch: 'dspic33', mcu: 'dsPIC33EP512MU810', clockHz: 8e6, vio: 3.3, pins: dspic33Pins(), inputOnly: ['RG2', 'RG3'], firmwares: ['hex'],
    programmer: 'ipe', pickit: 'the board\'s own debugger (PKOB4)', uarts: { UART: { tx: 'RF5', rx: 'RF4' } },
    spis: { mikroBUS_A: { sck: 'RG6', mosi: 'RG8', miso: 'RG7', ss: 'RG9' } }, i2cs: {},
    noBus: { mikroBUS_B: 'its MISO is on VBUS, no port of the dsPIC33EP512MU810', I2C1: 'its sockets\' SCL and SDA are on RG2 and RG3, inputs only on the dsPIC33EP512MU810' },
    nodeId: 'dspic',
    memory: { flash: words(175104), ram: bytes(52 * 1024) },   // (DS70616G figure 4-1: 0x000000 to 0x0557FE, 52 Kbytes of RAM)
    usbIds: [usb('04d8', null, ['00dd'])], serialUsbIds: [usb('04d8', '00dd')] },   // (the same board's)
  // (the same board with the PIC32MX360F512L's module, DS61147B, #5506: both sockets' SPI works, SPI2 and SPI1; their I²C reaches I2C1,
  // which its engine has not yet)
  { id: 'explorer-1632-pic32', name: 'Explorer 16/32 (PIC32MX360F512L)', arch: 'pic32', mcu: 'PIC32MX360F512L', clockHz: 8e6, vio: 3.3, pins: pic32Pins(), firmwares: ['hex'], build: 'pic32',
    programmer: 'ipe', pickit: 'the board\'s own debugger (PKOB4)', uarts: { UART: { tx: 'RF5', rx: 'RF4' } },
    spis: { mikroBUS_A: { sck: 'RG6', mosi: 'RG8', miso: 'RG7', ss: 'RG9' }, mikroBUS_B: { sck: 'RF6', mosi: 'RF8', miso: 'RF7', ss: 'RB2' } }, i2cs: {},
    noBus: { I2C1: 'Silinx does not emulate the PIC32MX360F512L\'s I²C modules yet' },
    nodeId: 'pic32',
    memory: { flash: bytes(512 * 1024), ram: bytes(32 * 1024) },   // (DS61143H table 1: its 512 KB of program flash, its boot flash's 12 KB not counted)
    usbIds: [usb('04d8', null, ['00dd'])], serialUsbIds: [usb('04d8', '00dd')] },   // (the same board's)
  // (Microchip's PICDEM 2 Plus of 2002, #5506: its PIC16F877A at the 4 MHz of its canned oscillator, 5 V; its UART the
  // USART's pins, its RS-232 connector's; its I²C bus the MSSP's, its EEPROM's and its thermal sensor's too;
  // no SPI bus: the MSSP's is not simulated)
  { id: 'picdem2plus', name: 'PICDEM 2 Plus', arch: 'pic16', mcu: 'PIC16F877A', clockHz: 4e6, vio: 5, pins: pic16Pins(), firmwares: ['hex'], build: 'pic16', programmer: 'ipe',
    uarts: { UART: { tx: 'RC6', rx: 'RC7' } }, spis: {}, i2cs: { I2C: { scl: 'RC3', sda: 'RC4' } },
    nodeId: 'pic16', examples: 'picdem2plus',
    memory: { flash: words(8192), ram: bytes(368) } },   // (DS39582C's first page)
  // (Microchip's PICDEM 4 of 2003, #10068: a PIC16F628A in its socket of 18 pins, 5 V, its RC oscillator's 2 MHz; its UART
  // the USART's pins, not its RS-232 connector's; no SPI nor I²C bus: the device has none; its RA5 an input only; `mcus`: the
  // chips its socket takes, by its node's `mcu`, the first the board's, and what of the row is another's, core/bench-doc.js nodeMcuBoard;
  // `lines` the pin the chip has on each of the part's holes' lines, one not there reaching none)
  { id: 'picdem4', name: 'PICDEM 4', arch: 'pic16', mcu: 'PIC16F628A', clockHz: 2e6, vio: 5, pins: ['RA', 'RB'].flatMap((p) => Array.from({ length: 8 }, (_, k) => `${p}${k}`)), inputOnly: ['RA5'], firmwares: ['hex'], build: 'pic16', programmer: 'ipe',
    uarts: { UART: { tx: 'RB2', rx: 'RB1' } }, spis: {}, i2cs: {},
    mcus: { PIC16F628A: {}, PIC16F627A: {}, PIC16F648A: {}, PIC16F88: { uarts: { UART: { tx: 'RB5', rx: 'RB2' } } }, PIC16F819: { uarts: {} }, PIC16F818: { uarts: {} }, PIC12F675: PIC12_U5, PIC12F629: PIC12_U5, PIC16F676: PIC14_U5, PIC16F630: PIC14_U5, PIC16F684: PIC14_U5 },
    nodeId: 'picdem4', examples: 'picdem4',
    memory: { flash: words(2048), ram: bytes(224) } },   // (DS40044G's first page)
  // (a Raspberry Pi Pico, #5494: its RP2040 under MicroPython's own firmware, its program a .py; its pins GP0..GP22, the LED's
  // GP25, GP26..GP28; MicroPython's UART(0) and UART(1), SPI(0) and SPI(1), I2C(0) and I2C(1) on their default pins, #9095;
  // or CircuitPython's firmware, #5697)
  { id: 'pico', name: 'Raspberry Pi Pico', arch: 'rp2040', mcu: 'RP2040', clockHz: 125e6, vio: 3.3, pins: picoPins(), firmwares: ['py', 'hex'], build: 'rp2040', runtimes: RP2040_RUNTIMES, uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses(),
    nodeId: 'pico', ledName: 'LED (GP25)',
    memory: { ram: bytes(264 * 1024), fs: 1408 * 1024 },
    usbIds: [usb('2e8a', '0005')], bootselUsb: '0003' },   // (MicroPython's USB serial port, #8945)
  // (a Pico W, #5500: the same, and a network, Silinx's behavioural `network` and `umqtt.simple` over its USB)
  { id: 'pico-w', name: 'Raspberry Pi Pico W', arch: 'rp2040', mcu: 'RP2040', clockHz: 125e6, vio: 3.3, pins: picoPins({ w: true }), firmwares: ['py', 'hex'], build: 'rp2040', network: true, uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses(),
    nodeId: 'picow', placedId: 'pico',
    memory: { ram: bytes(264 * 1024), fs: 848 * 1024 },
    usbIds: [usb('2e8a', '0005')], bootselUsb: '0003' },
  // (a Raspberry Pi Pico 2, #6644: its RP2350 in MicroPython, emulated on its own firmware since #7038, behavioural as an
  // ESP32's where the firmware cannot be read: the RP2 port's machine, its pins the Pico's (GP0..GP22, the LED's GP25,
  // GP26..GP28); MicroPython's UART(0) and UART(1), SPI(0) and SPI(1), I2C(0) and I2C(1) on their default pins (the Pico
  // SDK's pico2.h); `type` its Board Type's, the Pico's; its Python firmwares the Pico's, MicroPython and CircuitPython, #7038)
  { id: 'pico2', name: 'Raspberry Pi Pico 2', arch: 'rp2350', type: 'rp2040', chip: 'rp2350', mcu: 'RP2350', clockHz: 150e6, vio: 3.3, pins: picoPins(), firmwares: ['py'], runtimes: RP2040_RUNTIMES, pinPrefix: 'GP', port: 'rp2', led: 'GP25',
    uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses(),
    nodeId: 'pico2', ledName: 'LED (GP25)',
    memory: { ram: bytes(520 * 1024), fs: 3072 * 1024 },   // (of its 4 MiB flash, #6644)
    usbIds: [usb('2e8a', '0005')], bootselUsb: '000f' },
  // (a Raspberry Pi Pico 2 W, #7038: the Pico 2 and a network, as the Pico W's (#5500: Silinx's `network` and
  // `umqtt.simple` over its USB, no CYW43439); MicroPython alone; its LED its wireless chip's, none of its pins)
  { id: 'pico2-w', name: 'Raspberry Pi Pico 2 W', arch: 'rp2350', type: 'rp2040', chip: 'rp2350', mcu: 'RP2350', clockHz: 150e6, vio: 3.3, pins: picoPins({ w: true }), firmwares: ['py'], network: true, pinPrefix: 'GP', port: 'rp2',
    uarts: { UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } }, ...picoBuses(),
    nodeId: 'pico2w', placedId: 'pico2',
    memory: { ram: bytes(520 * 1024), fs: 2560 * 1024 },   // (its MicroPython's, RPI_PICO2_W since v1.25.0: its 4 MiB flash less 1.5 MiB, #7038)
    usbIds: [usb('2e8a', '0005')], bootselUsb: '000f' },
  // (an ESP32 DevKitC, #5495: MicroPython behavioural, its program a .py; its GPIOs, 34 to 39 inputs only; MicroPython's
  // UART(2) on GPIO17 and GPIO16, SPI(1) and SPI(2) (HSPI, VSPI) and I2C(0) and I2C(1) on their default pins, SS the
  // program's pin, CS0's; its Wi-Fi Silinx's network, the Pico W's, #9038, as the C3's and the S3's)
  { id: 'esp32-devkitc', name: 'ESP32 DevKitC', arch: 'esp32', mcu: 'ESP32-WROOM-32', clockHz: 240e6, vio: 3.3, pins: esp32Pins(), firmwares: ['py'], network: true, qemu: 'esp32', inputOnly: ['GPIO34', 'GPIO35', 'GPIO36', 'GPIO39'], uarts: { UART2: { tx: 'GPIO17', rx: 'GPIO16' } },
    spis: { SPI1: { sck: 'GPIO14', mosi: 'GPIO13', miso: 'GPIO12', ss: 'GPIO15' }, SPI2: { sck: 'GPIO18', mosi: 'GPIO23', miso: 'GPIO19', ss: 'GPIO5' } }, i2cs: { I2C0: { scl: 'GPIO18', sda: 'GPIO19' }, I2C1: { scl: 'GPIO25', sda: 'GPIO26' } },
    nodeId: 'esp32', examples: 'esp32',
    memory: { ram: bytes(520 * 1024), fs: 2048 * 1024 },   // (its firmware's 2 MiB partition)
    usbIds: [usb('10c4', 'ea60'), usb('1a86', '7523'), usb('1a86', '55d4')] },   // (its USB-UART bridge, Silicon Labs' CP210x, WCH's CH340 or CH9102)
  // (DOIT's ESP32 DevKit V1, #10123, the 30-pin one: the DevKitC's module, buses and MicroPython, the generic build's; its pins,
  // its LED (GPIO2's, on at 1, the starter's) and its parts from DOIT's schematic (SmartArduino/ESPboard's esp32manual.rar, its
  // "esp32_Schematic Prints.pdf", March 2017, whose sheet does not name the board); GPIO0, its BOOT button's, on no header)
  { id: 'esp32-devkit-v1', name: 'ESP32 DevKit V1', arch: 'esp32', mcu: 'ESP32-WROOM-32', led: 'GPIO2', starterLed: 'GPIO2', clockHz: 240e6, vio: 3.3, pins: esp32Pins().filter(p => p !== 'GPIO0'), firmwares: ['py'], network: true, inputOnly: ['GPIO34', 'GPIO35', 'GPIO36', 'GPIO39'], uarts: { UART2: { tx: 'GPIO17', rx: 'GPIO16' } },
    spis: { SPI1: { sck: 'GPIO14', mosi: 'GPIO13', miso: 'GPIO12', ss: 'GPIO15' }, SPI2: { sck: 'GPIO18', mosi: 'GPIO23', miso: 'GPIO19', ss: 'GPIO5' } }, i2cs: { I2C0: { scl: 'GPIO18', sda: 'GPIO19' }, I2C1: { scl: 'GPIO25', sda: 'GPIO26' } },
    nodeId: 'devkitv1', examples: 'devkitv1', ledName: 'LED (GPIO2)',
    memory: { ram: bytes(520 * 1024), fs: 2048 * 1024 },   // (the DevKitC's, the same module's)
    usbIds: [usb('10c4', 'ea60')] },   // (its CP2102)
  // (Espressif's ESP32-C3-DevKitM-1 and ESP32-S3-DevKitC-1, #6645: the same node, its chip's MicroPython (`chip`,
  // core/esp32-chips.js: its GPIOs, its buses' default pins); no input-only pins; their UART, SPI and I²C on MicroPython's
  // default pins for the chip, SS the program's pin)
  // (the C3's UART(1) on GPIO10 and GPIO9; the S3's UART(2) on GPIO17 and GPIO16, as the DevKitC's; SS FSPICS0, GPIO10, and
  // SPI(2)'s GPIO39; the S3's module a WROOM-1 of quad PSRAM or none, N8 or N8R2, its GPIO35…GPIO37 free)
  { id: 'esp32-c3-devkitm', name: 'ESP32-C3-DevKitM-1', arch: 'esp32', chip: 'esp32c3', mcu: 'ESP32-C3-MINI-1', clockHz: 160e6, vio: 3.3, pins: esp32c3Pins(), firmwares: ['py', 'hex'], build: 'esp32c3', network: true, qemu: 'esp32c3', cConsole: { uart: 'UART0', tx: 'GPIO21', rx: 'GPIO20', baud: 115200 }, uarts: { UART1: { tx: 'GPIO10', rx: 'GPIO9' } },
    spis: { SPI1: { sck: 'GPIO6', mosi: 'GPIO7', miso: 'GPIO2', ss: 'GPIO10' } }, i2cs: { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } },
    nodeId: 'esp32c3', examples: 'esp32c3',
    consolePins: [20, 21],
    memory: { ram: bytes(400 * 1024), fs: 2048 * 1024 },   // (its flash's 4 MiB past 2 MiB, #6645)
    usbIds: [usb('10c4', 'ea60'), usb('303a', '1001')] },   // (its CP210x; the chip's own USB serial / JTAG)
  { id: 'esp32-s3-devkitc', name: 'ESP32-S3-DevKitC-1', arch: 'esp32', chip: 'esp32s3', mcu: 'ESP32-S3-WROOM-1', clockHz: 160e6, vio: 3.3, pins: esp32s3Pins(), firmwares: ['py'], network: true, uarts: { UART2: { tx: 'GPIO17', rx: 'GPIO16' } },
    spis: { SPI1: { sck: 'GPIO12', mosi: 'GPIO11', miso: 'GPIO13', ss: 'GPIO10' }, SPI2: { sck: 'GPIO36', mosi: 'GPIO35', miso: 'GPIO37', ss: 'GPIO39' } }, i2cs: { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } },
    nodeId: 'esp32s3', examples: 'esp32s3',
    consolePins: [43, 44],
    memory: { ram: bytes(512 * 1024), fs: 6144 * 1024 },   // (the -N8's 8 MiB of flash past 2 MiB, #6645)
    usbIds: [usb('10c4', 'ea60'), usb('303a', '4001'), usb('303a', '1001')] },   // (its CP210x; MicroPython's own USB port, the chip's serial / JTAG)
  // (Seeed Studio's XIAO ESP32C3, #10123: the C3 on a board of 14 pads, D0…D10 their silkscreen; its pins from Seeed's wiki
  // (wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started, its pin map), its buses on MicroPython's own defaults for the board
  // (v1.29.0's SEEED_XIAO_ESP32C3: core/esp32-chips.js ESP32_BOARDS); its SPI's SS, GPIO20, Arduino's (arduino-esp32's
  // variants/XIAO_ESP32C3); its console its USB's, so its UART0, D6 and D7, the program's (in C too, #9232: no `cConsole`,
  // its printf on those pads and not on its USB socket, which is the chip's own USB); no LED of the program's: its
  // starter's on D10, as Seeed's own first program's, `starterLed`; its pads the chip's own pins (Seeed's schematic v1.3,
  // sheet 3), none 5 V tolerant: an input's highest level VDD + 0.3 V (Espressif's ESP32-C3 data sheet v2.5, table 5-4))
  { id: 'xiao-esp32c3', name: 'XIAO ESP32C3', arch: 'esp32', chip: 'esp32c3', mcu: 'ESP32-C3', starterLed: 'GPIO10', clockHz: 160e6, vio: 3.3, pins: xiaoC3Pins(), firmwares: ['py', 'hex'], build: 'esp32c3', network: true, uarts: { UART0: { tx: 'GPIO21', rx: 'GPIO20' }, UART1: { tx: 'GPIO10', rx: 'GPIO9' } },
    spis: { SPI1: { sck: 'GPIO8', mosi: 'GPIO10', miso: 'GPIO9', ss: 'GPIO20' } }, i2cs: { I2C0: { scl: 'GPIO7', sda: 'GPIO6' } },
    nodeId: 'xiaoc3', examples: 'xiaoc3',
    // (SEEED_XIAO_ESP32C3)
    micropython: { spi: { 1: [8, 10, 9] }, i2c: { 0: [7, 6] },
      names: { D0: 2, D1: 3, D2: 4, D3: 5, D4: 6, D5: 7, D6: 21, D7: 20, D8: 8, D9: 9, D10: 10, A0: 2, A1: 3, A2: 4, BOOT: 9 } },
    memory: { ram: bytes(400 * 1024), fs: 2048 * 1024 },   // (its 4 MiB of flash as the DevKitM-1's, by Seeed's wiki)
    usbIds: [usb('303a', '1001')] },   // (no USB-UART chip: the C3's own USB serial / JTAG)
  // (its S3, #10123: the same pads; its pins from Seeed's wiki (wiki.seeedstudio.com/xiao_esp32s3_getting_started) and its
  // schematic v1.4, sheet 4; its buses and its 240 MHz MicroPython's own for it (v1.29.0's SEEED_XIAO_ESP32S3); SPI's SS,
  // GPIO44, Arduino's (arduino-esp32's variants/XIAO_ESP32S3); its console its USB's, so its UART0, D6 and D7, the program's;
  // its LED on GPIO21, on no pad, lit at 0; none of its pads 5 V tolerant (Espressif's ESP32-S3 data sheet v2.2, table 5-4))
  { id: 'xiao-esp32s3', name: 'XIAO ESP32S3', arch: 'esp32', chip: 'esp32s3', mcu: 'ESP32-S3', led: 'GPIO21', ledOn: 0, starterLed: 'GPIO21', clockHz: 240e6, vio: 3.3, pins: xiaoS3Pins(), firmwares: ['py'], network: true, uarts: { UART0: { tx: 'GPIO43', rx: 'GPIO44' } },
    spis: { SPI1: { sck: 'GPIO7', mosi: 'GPIO9', miso: 'GPIO8', ss: 'GPIO44' } }, i2cs: { I2C0: { scl: 'GPIO6', sda: 'GPIO5' } },
    nodeId: 'xiaos3', examples: 'xiaos3', ledName: 'LED (GPIO21, on at 0)',
    // (SEEED_XIAO_ESP32S3: at 240 MHz, sdkconfig.240mhz; its octal PSRAM's GPIO33 to GPIO37 no pins of it, machine_pin.h; D11
    // to D19 the S3 Plus's, the names there for it too)
    micropython: { gpio: [...range(0, 21), ...range(38, 48)], spi: { 1: [7, 9, 8], 2: [36, 35, 37] }, i2c: { 0: [6, 5], 1: [9, 8] }, freq: 240e6,
      names: { D0: 1, D1: 2, D2: 3, D3: 4, D4: 5, D5: 6, D6: 43, D7: 44, D8: 7, D9: 8, D10: 9, D11: 38, D12: 39, D13: 40, D14: 41, D15: 42, D16: 10, D17: 13, D18: 12, D19: 11,
        A0: 1, A1: 2, A2: 3, A3: 4, LED: 21, BOOT: 0 } },
    noPad: [21],   // (its LED's, on none of its pads)
    memory: { ram: bytes(512 * 1024), fs: 6144 * 1024 },   // (its own 512 KiB, its 8 MiB of PSRAM not counted; its 8 MiB of flash as the DevKitC-1's)
    usbIds: [usb('303a', '4001'), usb('303a', '1001')] },   // (MicroPython's own USB port, the S3's serial / JTAG)
  // (the ESP32-C3 SuperMini, #10123: Nologo Tech's (www.nologo.tech's page of it, its schematic, pin map and dimensions; others
  // sell boards by the name), the C3 on 16 pads named by their GPIO; MicroPython's generic build for the chip, so its buses are
  // the DevKitM-1's; its USB socket the chip's own USB, so no `cConsole`, its printf on GPIO21 and GPIO20, where the generic
  // build's console is too (its mpconfigboard.h); its LED from 3.3 V to GPIO8 (CD2), lit at 0; its 10 kΩ pull-ups on GPIO2,
  // GPIO8 and GPIO9 (UR15, UR10, UR6) not in the circuit; none of its pads 5 V tolerant, as the XIAO's)
  { id: 'esp32c3-supermini', name: 'ESP32-C3 SuperMini', arch: 'esp32', chip: 'esp32c3', mcu: 'ESP32-C3', led: 'GPIO8', ledOn: 0, starterLed: 'GPIO8', clockHz: 160e6, vio: 3.3, pins: superMiniPins(), firmwares: ['py', 'hex'], build: 'esp32c3', network: true, uarts: { UART1: { tx: 'GPIO10', rx: 'GPIO9' }, UART0: { tx: 'GPIO21', rx: 'GPIO20' } },
    spis: { SPI1: { sck: 'GPIO6', mosi: 'GPIO7', miso: 'GPIO2', ss: 'GPIO10' } }, i2cs: { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } },
    nodeId: 'supermini', examples: 'supermini', ledName: 'LED (GPIO8, on at 0)',
    consolePins: [20, 21],
    memory: { ram: bytes(400 * 1024), fs: 2048 * 1024 },   // (its ESP32-C3FN4's 4 MiB, by Nologo's page)
    usbIds: [usb('303a', '1001')] },   // (the C3's own USB serial / JTAG)
  // (the Arduino Nano ESP32, #10123, ABX00083: a u-blox NORA-W106-10B, its ESP32-S3; its pins from Arduino's data sheet
  // (sections 12.1, 12.2) and schematic V0.3, here their GPIOs, which are what a number means in MicroPython (Arduino's own core
  // numbers them as the Nano, D2 2); its buses, its names and its 240 MHz MicroPython's own for it (v1.29.0's
  // ARDUINO_NANO_ESP32); SPI's SS, D10, the data sheet's; its console its USB's, so its UART0, D0 and D1, the program's; its LED
  // on D13 (GPIO48, lit at 1, by a transistor); its RGB LED (GPIO46, GPIO0 and GPIO45, lit at 0) not live; none of its pins
  // 5 V tolerant (the data sheet's section 11.2))
  { id: 'nano-esp32', name: 'Arduino Nano ESP32', arch: 'esp32', chip: 'esp32s3', mcu: 'ESP32-S3', led: 'GPIO48', starterLed: 'GPIO48', clockHz: 240e6, vio: 3.3, pins: nanoEsp32Pins(), firmwares: ['py'], network: true, uarts: { UART0: { tx: 'GPIO43', rx: 'GPIO44' } },
    spis: { SPI1: { sck: 'GPIO48', mosi: 'GPIO38', miso: 'GPIO47', ss: 'GPIO21' } }, i2cs: { I2C0: { scl: 'GPIO12', sda: 'GPIO11' } },
    nodeId: 'nanoesp32', examples: 'nanoesp32', ledName: 'LED L (D13)',
    // (ARDUINO_NANO_ESP32: at 240 MHz, its octal PSRAM's GPIO33 to GPIO37 no pins of it)
    micropython: { gpio: [...range(0, 21), ...range(38, 48)], spi: { 1: [48, 38, 47], 2: [18, 10, 17] }, i2c: { 0: [12, 11], 1: [8, 9] }, freq: 240e6,
      names: { D0: 44, D1: 43, D2: 5, D3: 6, D4: 7, D5: 8, D6: 9, D7: 10, D8: 17, D9: 18, D10: 21, D11: 38, D12: 47, D13: 48, D17: 1, D18: 2, D19: 3, D20: 4, D21: 11, D22: 12, D23: 13, D24: 14,
        LEDR: 46, LEDG: 0, LEDB: 45, LED_RED: 46, LED_GREEN: 0, LED_BLUE: 45, A0: 1, A1: 2, A2: 3, A3: 4, A4: 11, A5: 12, A6: 13, A7: 14, LED_BUILTIN: 48,
        TX: 43, RX: 44, RTS: 45, CTS: 6, DTR: 1, DSR: 7, SS: 21, MOSI: 38, MISO: 47, SCK: 48, SDA: 11, SCL: 12 } },
    memory: { ram: bytes(512 * 1024), fs: 9600 * 1024 },   // (its MicroPython's partition table's, of its 16 MiB; its 8 MiB of PSRAM not counted)
    usbIds: [usb('2341', '056b'), usb('2341', '0070')] },   // (MicroPython's, Arduino's own)
  // (the ESP8266's first board, #10123: WEMOS's D1 mini V4.0.0 (www.wemos.cc/en/latest/d1/d1_mini.html), its pins the numbers
  // on its silkscreen; behavioural as the ESP32's, its machine MicroPython's esp8266 port's (core/esp8266-python.js); its
  // console UART0's, on TX and RX; its LED on GPIO2, lit at 0, its A0 up to 3.2 V, on no GPIO, an input only (WEMOS's schematic
  // V4.0.0); none of its pins 5 V tolerant: an input's highest level 3.6 V (Espressif's ESP8266EX data sheet, table 5-1);
  // `boot`: the pins the chip reads as it starts and the level each needs to run its program (core/circuit-check.js))
  { id: 'd1-mini', name: 'LOLIN D1 mini', arch: 'esp32', port: 'esp8266', chip: 'esp8266', mcu: 'ESP8266EX', led: 'GPIO2', ledOn: 0, starterLed: 'GPIO2', clockHz: 80e6, vio: 3.3, pins: d1MiniPins(), firmwares: ['py'], network: true, inputOnly: ['A0'],
    boot: { GPIO0: 1, GPIO2: 1, GPIO15: 0 }, uarts: { UART0: { tx: 'GPIO1', rx: 'GPIO3' } }, spis: { SPI1: { sck: 'GPIO14', mosi: 'GPIO13', miso: 'GPIO12', ss: 'GPIO15' } }, i2cs: { I2C0: { scl: 'GPIO5', sda: 'GPIO4' } },
    nodeId: 'd1mini', examples: 'd1mini', ledName: 'LED (GPIO2, on at 0)',
    // (its A0's divider before the chip's 1.0 V: 3.2 V, by WEMOS)
    micropython: { adcFull: 3.2 },
    consolePins: [1, 3],
    memory: { ram: bytes(80 * 1024), fs: 3 * 1024 * 1024 - 20 * 1024 },   // (its data RAM's 80 KiB, its MicroPython's linker script's; its 4 MiB of flash past 1 MiB, less the SDK's last 20 KiB)
    usbIds: [usb('1a86', '7523')] },   // (its CH340)
  // (the ESP8266's second, #10123: the NodeMCU DevKit v1.0, github.com/nodemcu/nodemcu-devkit-v1.0's pin map, whose D0…D8 are
  // GPIO16, 5, 4, 0, 2, 14, 12, 13 and 15; its A0 the D1 mini's divider, 220 kΩ and 100 kΩ (its schematic's R13, R14); its LED its
  // module's, on GPIO2 (a second, its schematic's LED1, on GPIO16 and lit at 0 too, not live); its flash's pins, SD0…SD3, CMD and CLK, not simulated)
  { id: 'nodemcu-v1', name: 'NodeMCU DevKit v1.0', arch: 'esp32', port: 'esp8266', chip: 'esp8266', mcu: 'ESP8266EX', led: 'GPIO2', ledOn: 0, starterLed: 'GPIO2', clockHz: 80e6, vio: 3.3, pins: d1MiniPins(), firmwares: ['py'], network: true, inputOnly: ['A0'],
    boot: { GPIO0: 1, GPIO2: 1, GPIO15: 0 }, uarts: { UART0: { tx: 'GPIO1', rx: 'GPIO3' } }, spis: { SPI1: { sck: 'GPIO14', mosi: 'GPIO13', miso: 'GPIO12', ss: 'GPIO15' } }, i2cs: { I2C0: { scl: 'GPIO5', sda: 'GPIO4' } },
    nodeId: 'nodemcu', examples: 'nodemcu', ledName: 'LED (GPIO2, on at 0)',
    micropython: { adcFull: 3.2 },
    consolePins: [1, 3],
    memory: { ram: bytes(80 * 1024), fs: 3 * 1024 * 1024 - 20 * 1024 },   // (the D1 mini's)
    usbIds: [usb('10c4', 'ea60')] },   // (its CP2102)
  // (a BBC micro:bit v2, #6646: its nRF52833 in MicroPython, behavioural as the ESP32's, its program a .py; its edge
  // connector's pins P0…P20, button A on P5 and B on P11, its display's columns on P3, P4, P6, P7 and P10)
  // (its UART, SPI and I²C on the pins its program gives them, #6646's phase 3: these the System's interfaces' — its UART on
  // P1 and P2, P0 its music's, its RX floating when no link drives it (`rxFloats`: nothing on the board drives P2, a ring a
  // program reads); SPI on its default P13, P15, P14, SS the program's pin, P16; I²C on its default P19, P20)
  { id: 'microbit-v2', name: 'BBC micro:bit v2', arch: 'nrf52', mcu: 'nRF52833', clockHz: 64e6, vio: 3.3, pins: microbitPins(), firmwares: ['py'], pinPrefix: 'P', port: 'microbit', uarts: { UART: { tx: 'P1', rx: 'P2' } }, rxFloats: true,
    spis: { SPI: { sck: 'P13', mosi: 'P15', miso: 'P14', ss: 'P16' } }, i2cs: { I2C: { scl: 'P19', sda: 'P20' } },
    nodeId: 'microbit',
    memory: { ram: bytes(128 * 1024), fs: 20 * 1024 },   // (its firmware's 20 KiB: core/microbit-firmware.js MICROBIT_FS_BYTES)
    usbIds: [usb('0d28', '0204')] },   // (its DAPLink, the id the Micro:bit Educational Foundation's own library asks WebUSB for, #8486)
  // (an Arduino Nano 33 BLE Rev2, #10124: an Arduino by its Board Type, its nRF52840 in MicroPython alone, behavioural as the
  // ESP32's, its machine MicroPython's nrf port's (core/esp32-python.js's nrf, v1.29.0's ARDUINO_NANO_33_BLE_SENSE); its pins
  // P<n>, the chip's (P43 its P1.11, 32 + 11), by Arduino's full pinout and schematic (ABX00071, V6.3) and MicroPython's
  // pins.csv, which agree; its console its USB's; its LED on D13, lit at 1; none of its pins 5 V tolerant (its data sheet,
  // section 1))
  { id: 'nano-33-ble', name: 'Arduino Nano 33 BLE Rev2', arch: 'nrf52840', type: 'avr', port: 'nrf', chip: 'nrf52840', mcu: 'nRF52840', led: 'P13', starterLed: 'LED_BUILTIN', clockHz: 64e6, vio: 3.3, pins: nano33BlePins(), firmwares: ['py'], pinPrefix: 'P', uarts: { UART0: { tx: 'P35', rx: 'P42' } },
    spis: { SPI0: { sck: 'P13', mosi: 'P33', miso: 'P40', ss: 'P34' } }, i2cs: { I2C0: { scl: 'P2', sda: 'P31' } },
    nodeId: 'nano33ble', examples: 'nano33ble', ledName: 'LED L (D13)',
    // (ports/nrf/boards/ARDUINO_NANO_33_BLE_SENSE/pins.csv)
    micropython: { names: { D2: 43, D3: 44, D4: 47, D5: 45, D6: 46, D7: 23, D8: 21, D9: 27, D10: 34, D11: 33, D12: 40, D13: 13, A0: 4, A1: 5, A2: 30, A3: 29, A4: 31, A5: 2, A6: 28, A7: 3,
      TX: 35, RX: 42, I2C_SCL: 2, I2C_SDA: 31, LED_BUILTIN: 13, LEDR: 24, LEDG: 16, LEDB: 6, LED_RED: 24, LED_GREEN: 16, LED_BLUE: 6, LED_YELLOW: 13, LED_PWR: 41 } },
    memory: { ram: bytes(256 * 1024), fs: 64 * 1024 },   // (its linker script's, v1.29.0's ports/nrf/boards/memory.ld)
    usbIds: [usb('2341', '025a'), usb('2341', '805a')] },   // (MicroPython's, Arduino's own)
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
    spis: { SPI1: { sck: 'PA5', mosi: 'PA7', miso: 'PA6', ss: 'PB6' } }, i2cs: { I2C1: { scl: 'PB8', sda: 'PB9' } },
    nodeId: 'nucleo', examples: 'nucleo', ledName: 'LD2 (PA5)',
    pinsFirst: NUCLEO_ARDUINO, pinsUsed: NUCLEO_USED,
    memory: { flash: bytes(512 * 1024), ram: bytes(96 * 1024) },
    usbIds: [usb('0483', '374b'), usb('0483', '3752')] },   // (its ST-Link/V2-1, with or without its mass storage)
  // (#10122: the Nucleo-F446RE, the same Nucleo-64 board, MB1136, with another chip: UM1724's tables 19 and 29)
  { id: 'nucleo-f446re', name: 'Nucleo-F446RE', arch: 'stm32', chip: 'stm32f446re', mcu: 'STM32F446RE', clockHz: 180e6, vio: 3.3, pins: nucleoPins(), firmwares: ['elf', 'hex'], build: 'stm32', programmer: 'stlink',
    hse: { hz: 8e6, bypassOnly: true }, led: 'PA5', buttons: { B1: 'PC13' }, usbUart: 'USART2', uarts: { USART2: { tx: 'PA2', rx: 'PA3' } },
    spis: { SPI1: { sck: 'PA5', mosi: 'PA7', miso: 'PA6', ss: 'PB6' } }, i2cs: { I2C1: { scl: 'PB8', sda: 'PB9' } },
    nodeId: 'nucleof446', examples: 'nucleof446', ledName: 'LD2 (PA5)',
    pinsFirst: NUCLEO_ARDUINO, pinsUsed: NUCLEO_USED,
    memory: { flash: bytes(512 * 1024), ram: bytes(128 * 1024) },
    usbIds: [usb('0483', '374b'), usb('0483', '3752')] },   // (its ST-Link the F401RE's)
  { id: 'bluepill', name: 'Blue Pill', arch: 'stm32', chip: 'stm32f103c8', mcu: 'STM32F103C8', clockHz: 72e6, vio: 3.3, pins: bluePillPins(), firmwares: ['elf', 'hex'], build: 'stm32', programmer: 'stlink',
    hse: { hz: 8e6 }, led: 'PC13', ledOn: 0, bootloader: 'USART1', usbUart: 'USART1', uarts: { USART1: { tx: 'PA9', rx: 'PA10' } },
    spis: { SPI1: { sck: 'PA5', mosi: 'PA7', miso: 'PA6', ss: 'PA4' } }, i2cs: { I2C1: { scl: 'PB6', sda: 'PB7' } },
    nodeId: 'bluepill', examples: 'bluepill', ledName: 'LED (PC13)',
    pinsLast: ['PA15', 'PB3', 'PB4'],   // (its JTAG port's)
    pinsUsed: { PA9: 'USART1\'s TX (its bootloader\'s)', PA10: 'USART1\'s RX (its bootloader\'s)', PA11: 'the USB connector\'s D-', PA12: 'the USB connector\'s D+ (pulled up)',
      PC14: 'the 32 kHz crystal\'s', PC15: 'the 32 kHz crystal\'s' },
    memory: { flash: bytes(64 * 1024), ram: bytes(20 * 1024) },
    usbIds: [usb('0483', '3748')], serialUsbIds: [], dongle: true },   // (its ST-Link V2 dongle, its programmer, which has no serial port; moved from board to board, #11752)
  // (#10122: the Black Pill, WeAct Studio's MiniSTM32F4x1 V3.1, its schematic's: its LED on PC13 (on at 0), KEY on PA0 (0
  // pressed, no pull-up of the board's: the program's, `pullups`), its 25 MHz crystal, its USB-C the STM32F411CE's own (PA11,
  // PA12, not simulated), its bootloader's USART1, SPI1 and I2C1 as the Blue Pill's)
  { id: 'blackpill', name: 'Black Pill', arch: 'stm32', chip: 'stm32f411ce', mcu: 'STM32F411CE', clockHz: 100e6, vio: 3.3, pins: blackPillPins(), firmwares: ['elf', 'hex'], build: 'stm32', programmer: 'stlink',
    hse: { hz: 25e6 }, led: 'PC13', ledOn: 0, buttons: { KEY: 'PA0' }, pullups: [], bootloader: 'USART1', usbUart: 'USART1', uarts: { USART1: { tx: 'PA9', rx: 'PA10' } },
    spis: { SPI1: { sck: 'PA5', mosi: 'PA7', miso: 'PA6', ss: 'PA4' } }, i2cs: { I2C1: { scl: 'PB6', sda: 'PB7' } },
    nodeId: 'blackpill', examples: 'blackpill', ledName: 'LED (PC13, on at 0)',
    pinsLast: ['PA0', 'PB2'],   // (its KEY's, which needs the pin's pull-up on; PB2 pulled down by the board)
    pinsUsed: { PA9: 'USART1\'s TX (its bootloader\'s)', PA10: 'USART1\'s RX (its bootloader\'s)', PA11: 'the USB connector\'s D-', PA12: 'the USB connector\'s D+',
      PC14: 'the 32 kHz crystal\'s', PC15: 'the 32 kHz crystal\'s' },
    memory: { flash: bytes(512 * 1024), ram: bytes(128 * 1024) },
    usbIds: [usb('0483', '3748')], serialUsbIds: [], dongle: true },   // (its ST-Link V2 dongle too)
  // (an Arduino Uno R4 Minima, #10124: its RA4M1 on silinx-cortexm, its programs in C on Silinx's ra4m1.h, started after
  // Arduino's bootloader; `build`: core/bench-plan.js nodeRa4m1; an Arduino in New Project (`type`). Its pins at 5 V, its
  // part's supply; its LED L on D13, its TX and RX LEDs on P012 and P013, on at 0 (from its 5 V: its schematic,
  // ABX00080), on no header (`onBoard`: the part's pins a board's own parts are on, none of `pins`); D1 and D0 the UART SCI2's. Its USB port is its RA4M1's own, not simulated: its serial
  // terminal is a USB-serial adapter's on D1 and D0, as a Blue Pill's (`usbUart`); `headerI2c` the pins its
  // header's SCL and SDA are, by Arduino's pinout: its IIC1's)
  { id: 'uno-r4-minima', name: 'Arduino Uno R4 Minima', arch: 'ra4m1', type: 'avr', mcu: 'RA4M1', clockHz: 48e6, vio: 5, pins: [...digital(14), ...analog(6)], firmwares: ['elf', 'hex'], build: 'ra4m1',
    led: 'D13', leds: { TX: ['P012', 'yellow'], RX: ['P013', 'yellow'] }, ledsOn: 0, onBoard: ['P012', 'P013'], usbUart: 'SCI2', uarts: { SCI2: { tx: 'D1', rx: 'D0' } }, spis: { SPI1: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { IIC1: { scl: 'A5', sda: 'A4' } }, headerI2c: { scl: 'A5', sda: 'A4' },
    nodeId: 'unor4', examples: 'unor4', ledName: 'LED L (D13)',
    memory: { flash: bytes(240 * 1024), ram: bytes(32 * 1024) },   // (the RA4M1's 256 KB but the bootloader's 16: core/ra4m1-compile.js RA4M1_START)
    serialUsbIds: [] },
  // (an Arduino Uno R4 WiFi, #10124: the Minima's part, ten of its header's pins others of it (its schematic, ABX00087). Its LED
  // L on D13; its USB port an ESP32-S3's, which passes it on to the UART SCI9 on P109 and P110, on no header: that wire alone
  // simulated (`usbUart`, `usbOnly`: a UART no other device's cable reaches); its TX LED on P109 and its RX LED on what the
  // ESP32-S3 sends P110, on at 0; D1 and D0 the UART SCI2's; its LED matrix's pins, `matrix`: core/uno-r4-matrix.js)
  { id: 'uno-r4-wifi', name: 'Arduino Uno R4 WiFi', arch: 'ra4m1', type: 'avr', mcu: 'RA4M1', clockHz: 48e6, vio: 5, pins: [...digital(14), ...analog(6)], firmwares: ['elf', 'hex'], build: 'ra4m1',
    led: 'D13', leds: { TX: ['P109', 'yellow'], RX: ['P110', 'yellow'] }, ledsOn: 0, matrix: MATRIX_PINS, onBoard: ['P109', 'P110', ...MATRIX_PINS],
    usbUart: 'SCI9', usbOnly: ['SCI9'], uarts: { SCI9: { tx: 'P109', rx: 'P110' }, SCI2: { tx: 'D1', rx: 'D0' } }, spis: { SPI0: { sck: 'D13', mosi: 'D11', miso: 'D12', ss: 'D10' } }, i2cs: { IIC1: { scl: 'A5', sda: 'A4' } }, headerI2c: { scl: 'A5', sda: 'A4' },
    nodeId: 'unor4wifi', examples: 'unor4wifi', ledName: 'LED L (D13)',
    memory: { flash: bytes(240 * 1024), ram: bytes(32 * 1024) },   // (the Minima's)
    serialUsbIds: [] },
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
    usbUart: 'UCA0', uarts: { UCA0: { tx: 'P1_2', rx: 'P1_1' } }, spis: { UCB0: { sck: 'P1_5', mosi: 'P1_7', miso: 'P1_6', ss: 'P2_5' } }, i2cs: { UCB0: { scl: 'P1_6', sda: 'P1_7' } },
    nodeId: 'g2et', examples: 'g2et',
    memory: { flash: bytes(16 * 1024), ram: bytes(512) },
    usbIds: [usb('2047', '0013')] },   // (its eZ-FET's MSP Debug Interface)
  { id: 'msp-exp430fr2433', name: 'MSP-EXP430FR2433', arch: 'msp430', chip: 'msp430fr2433', mcu: 'MSP430FR2433', clockHz: 16e6, vio: 3.3, pins: [...FR2433_J1, ...FR2433_J2], firmwares: ['elf', 'hex'], build: 'msp430', programmer: 'mspdebug',
    leds: { LED1: ['P1_0', 'red'], LED2: ['P1_1', 'green'] }, led: 'P1_0', buttons: { S1: 'P2_3', S2: 'P2_7' }, pullups: [], crystal: false,
    usbUart: 'UCA0', uarts: { UCA0: { tx: 'P1_4', rx: 'P1_5' }, UCA1: { tx: 'P2_6', rx: 'P2_5' } }, spis: { UCA1: { sck: 'P2_4', mosi: 'P2_6', miso: 'P2_5', ss: 'P3_1' } }, i2cs: { UCB0: { scl: 'P1_3', sda: 'P1_2' } },
    nodeId: 'fr2433', examples: 'fr2433',
    memory: { flash: bytes(15 * 1024 + 512), ram: bytes(4 * 1024) },   // (15.5 KB of FRAM, its program's, the vectors' included)
    usbIds: [usb('2047', '0013')] },   // (its eZ-FET's MSP Debug Interface)
];
/** The microcontrollers' boards (BOARD_ROWS), each with the languages its kind takes (`langs`: core/device-classes.js). */
export const MCU_BOARDS = BOARD_ROWS.map(b => ({ ...b, langs: archLangs(mcuKind(b.arch, b.chip)) }));
/** A microcontroller's board by its id, or null. */
export const mcuBoard = id => MCU_BOARDS.find(b => b.id === id) || null;
/** A board's name with its chip, said once where the name has it (an Explorer 16/32 (dsPIC33EP512MU810)). */
export const boardWithChip = b => (b.name.endsWith(`(${b.mcu})`) ? b.name : `${b.name} (${b.mcu})`);
/** A chip with its board, as a build's line says them: the chip, its board after it; the board's name alone where it has the chip. */
export const chipOnBoard = b => (b.name.endsWith(`(${b.mcu})`) ? b.name : `${b.mcu} (${b.name})`);
/** What programs a board loaded by hand with MPLAB IPE (`programmer` 'ipe', #5506): its own debugger, else a PICkit on it. */
export const pickitOf = b => b?.pickit ?? 'a PICkit on the board\'s ICD connector';
/** The kind of a microcontroller's board, whose row its sources, languages and builds are (core/device-classes.js mcuKind: its
 *  architecture, or its chip's when it has a row of its own), or null. What runs it and what draws it go by nodeArch. */
export const boardKind = b => (b ? mcuKind(b.arch, b.chip) : null);
/** A microcontroller's board's Board Type (core/processor-board.js BOARD_TYPES' id): its `type`, else its `arch` (a Pico 2's
 *  the Pico's, #6644). */
export const mcuType = b => b?.type ?? b?.arch ?? null;

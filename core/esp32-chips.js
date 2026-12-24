// Silinx - the ESP32 chips an ESP32 node's MicroPython knows (#6645, docs/SPECIFICATION.md, The ESP32): what MicroPython's
// esp32 port gives a program on each, as its machine module checks it and chooses its defaults (ports/esp32: machine_pin.c,
// machine_adc.c, machine_hw_spi.c, machine_i2c.c, machine_uart.c): the GPIOs Pin() takes (`gpio`; another "invalid
// pin"), those of them that are input only (`input`, #9746: "pin can only be input"), the ADC's pins (`adc`), the hardware SPI buses and their default SCK, MOSI and MISO (`spi`: { id: [sck, mosi,
// miso] }), the I²C buses and their default SCL and SDA (`i2c`: { id: [scl, sda] }), the UARTs and their default TX and
// RX (`uart`: { id: [tx, rx] }; UART(0) the REPL's), machine.freq() (`freq`, Hz). The board's own pins (those on its
// headers) are its MCU_BOARDS' (core/bench-doc.js), its chip's id its `chip`. Isomorphic module, no imports.

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** The chips: { id: { name, core, gpio, input, adc, spi, i2c, uart, freq } }. */
export const ESP32_CHIPS = {
  // (the ESP32, Xtensa LX6: its GPIO20, 24 and 28..31 none; 6..11 its flash's)
  esp32: { name: 'ESP32', core: 'Xtensa LX6', gpio: [...range(0, 19), 21, 22, 23, 25, 26, 27, ...range(32, 39)],
    input: range(34, 39), adc: [0, 2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39],
    spi: { 1: [14, 13, 12], 2: [18, 23, 19] }, i2c: { 0: [18, 19], 1: [25, 26] }, uart: { 0: [1, 3], 1: [10, 9], 2: [17, 16] }, freq: 240e6 },
  // (the ESP32-C3, RISC-V, #6645, MicroPython v1.29.0's ESP32_GENERIC_C3: GPIO0…GPIO13, GPIO20, GPIO21 (GPIO18 and GPIO19
  // its USB Serial/JTAG's, GPIO14…GPIO17 none); its ADCs' GPIO0…GPIO5; one SPI bus, SPI(1) (the IDF's SPI2, its IO_MUX
  // pins), one I²C bus, UART(0) the REPL's)
  esp32c3: { name: 'ESP32-C3', core: 'RISC-V', gpio: [...range(0, 13), 20, 21], adc: range(0, 5),
    spi: { 1: [6, 7, 2] }, i2c: { 0: [9, 8] }, uart: { 0: [21, 20], 1: [10, 9] }, freq: 160e6 },
  // (the ESP32-S3, Xtensa LX7, #6645, ESP32_GENERIC_S3 (its quad PSRAM's GPIO26 none): GPIO0…GPIO21, GPIO33…GPIO48; its
  // ADCs' GPIO1…GPIO20; SPI(1) (SPI2) and SPI(2) (SPI3), I2C(0) and I2C(1) both on GPIO9 and GPIO8 by default)
  esp32s3: { name: 'ESP32-S3', core: 'Xtensa LX7', gpio: [...range(0, 21), ...range(33, 48)], adc: range(1, 20),
    spi: { 1: [12, 11, 13], 2: [36, 35, 37] }, i2c: { 0: [9, 8], 1: [9, 8] }, uart: { 0: [43, 44], 1: [10, 9], 2: [17, 16] }, freq: 160e6 },
  // (not an ESP32: the Raspberry Pi Pico 2's RP2350, #6644, whose MicroPython runs on this node too, its machine MicroPython's
  // rp2 port's (core/esp32-python.js's rp2): v1.29.0's RPI_PICO2, GPIO0…GPIO29; its ADC's GPIO26…GPIO29; SPI(0) and SPI(1),
  // I2C(0) and I2C(1), UART(0) and UART(1) on the Pico SDK's pico2.h's defaults and MicroPython's (ports/rp2: machine_spi.c,
  // machine_i2c.h, machine_uart.c); 150 MHz)
  rp2350: { name: 'RP2350', core: 'Cortex-M33', gpio: range(0, 29), adc: range(26, 29),
    spi: { 0: [18, 19, 16], 1: [10, 11, 8] }, i2c: { 0: [5, 4], 1: [7, 6] }, uart: { 0: [0, 1], 1: [4, 5] }, freq: 150e6 },
  // (nor an ESP32: an Arduino Nano 33 BLE's nRF52840, #10124, MicroPython v1.29.0's nrf port on this node: P0…P47; its ADC's
  // channels 0…7 in their order (ports/nrf/modules/machine/adc.c); SPI(0…3) on the board's three pins; UART(0); 64 MHz)
  nrf52840: { name: 'nRF52840', core: 'Cortex-M4F', gpio: range(0, 47), adc: [2, 3, 4, 5, 28, 29, 30, 31],
    spi: Object.fromEntries(range(0, 3).map((n) => [n, [13, 33, 40]])), i2c: { 0: [2, 31], 1: [2, 31] }, uart: { 0: [35, 42] }, freq: 64e6 },
  // (nor an ESP32: the ESP8266, Xtensa L106, #10123, MicroPython v1.29.0's ESP8266_GENERIC on this node, its machine its own
  // port's (core/esp8266-python.js): GPIO0…GPIO5, GPIO9, GPIO10 and GPIO12…GPIO16; one analog input, on no GPIO, its board's
  // A0 (`adc` none); SPI(1) (HSPI); I²C in software, on GPIO5 and GPIO4 by custom; UART(0) and UART(1)'s TX; 80 MHz)
  esp8266: { name: 'ESP8266', core: 'Xtensa L106', gpio: [...range(0, 5), 9, 10, ...range(12, 16)], adc: [],
    spi: { 1: [14, 13, 12] }, i2c: { 0: [5, 4] }, uart: { 0: [1, 3], 1: [2] }, freq: 80e6 },
};

/** A chip by its id (an ESP32 board's `chip`; none: the ESP32's). */
export const esp32Chip = (id) => ESP32_CHIPS[id ?? 'esp32'] ?? null;

/** What MicroPython's own build for a board changes of its chip's (#10123, ports/esp32/boards/<board>, v1.29.0): its buses'
 *  default pins (mpconfigboard.h) and its pins' names (`names`: { name: GPIO }, pins.csv: Pin('D0'), Pin.board.D0). */
export const ESP32_BOARDS = {
  // (SEEED_XIAO_ESP32C3)
  'xiao-esp32c3': { spi: { 1: [8, 10, 9] }, i2c: { 0: [7, 6] },
    names: { D0: 2, D1: 3, D2: 4, D3: 5, D4: 6, D5: 7, D6: 21, D7: 20, D8: 8, D9: 9, D10: 10, A0: 2, A1: 3, A2: 4, BOOT: 9 } },
  // (SEEED_XIAO_ESP32S3: at 240 MHz, sdkconfig.240mhz; its octal PSRAM's GPIO33 to GPIO37 no pins of it, machine_pin.h; D11
  // to D19 the S3 Plus's, the names there for it too)
  'xiao-esp32s3': { gpio: [...range(0, 21), ...range(38, 48)], spi: { 1: [7, 9, 8], 2: [36, 35, 37] }, i2c: { 0: [6, 5], 1: [9, 8] }, freq: 240e6,
    names: { D0: 1, D1: 2, D2: 3, D3: 4, D4: 5, D5: 6, D6: 43, D7: 44, D8: 7, D9: 8, D10: 9, D11: 38, D12: 39, D13: 40, D14: 41, D15: 42, D16: 10, D17: 13, D18: 12, D19: 11,
      A0: 1, A1: 2, A2: 3, A3: 4, LED: 21, BOOT: 0 } },
  // (ARDUINO_NANO_ESP32: at 240 MHz, its octal PSRAM's GPIO33 to GPIO37 no pins of it)
  'nano-esp32': { gpio: [...range(0, 21), ...range(38, 48)], spi: { 1: [48, 38, 47], 2: [18, 10, 17] }, i2c: { 0: [12, 11], 1: [8, 9] }, freq: 240e6,
    names: { D0: 44, D1: 43, D2: 5, D3: 6, D4: 7, D5: 8, D6: 9, D7: 10, D8: 17, D9: 18, D10: 21, D11: 38, D12: 47, D13: 48, D17: 1, D18: 2, D19: 3, D20: 4, D21: 11, D22: 12, D23: 13, D24: 14,
      LEDR: 46, LEDG: 0, LEDB: 45, LED_RED: 46, LED_GREEN: 0, LED_BLUE: 45, A0: 1, A1: 2, A2: 3, A3: 4, A4: 11, A5: 12, A6: 13, A7: 14, LED_BUILTIN: 48,
      TX: 43, RX: 44, RTS: 45, CTS: 6, DTR: 1, DSR: 7, SS: 21, MOSI: 38, MISO: 47, SCK: 48, SDA: 11, SCL: 12 } },
  // (its A0's divider before the chip's 1.0 V: 3.2 V, by WEMOS)
  'd1-mini': { adcFull: 3.2 },
  'nodemcu-v1': { adcFull: 3.2 },
  // (ports/nrf/boards/ARDUINO_NANO_33_BLE_SENSE/pins.csv)
  'nano-33-ble': { names: { D2: 43, D3: 44, D4: 47, D5: 45, D6: 46, D7: 23, D8: 21, D9: 27, D10: 34, D11: 33, D12: 40, D13: 13, A0: 4, A1: 5, A2: 30, A3: 29, A4: 31, A5: 2, A6: 28, A7: 3,
    TX: 35, RX: 42, I2C_SCL: 2, I2C_SDA: 31, LED_BUILTIN: 13, LEDR: 24, LEDG: 16, LEDB: 6, LED_RED: 24, LED_GREEN: 16, LED_BLUE: 6, LED_YELLOW: 13, LED_PWR: 41 } },
};
/** The chip of the board `b` (a row of core/boards-mcu.js) as its MicroPython has it: its chip's, its board's own defaults over them. */
export const boardChip = (b) => { const c = esp32Chip(b?.chip); return c && { ...c, ...ESP32_BOARDS[b?.id] }; };

// a value as Python's literal: numbers, lists as tuples, objects as dicts of int keys
const py = (v) => (Array.isArray(v) ? `(${v.map(py).join(', ')}${v.length === 1 ? ',' : ''})`
  : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${Number(k)}: ${py(x)}`).join(', ')}}` : String(Number(v)));

// a board's pins' names (ESP32_BOARDS), when it has any
const pyNames = (names) => (names ? `, "names": {${Object.entries(names).map(([k, v]) => `${JSON.stringify(k)}: ${Number(v)}`).join(', ')}}` : '');

/** The chip's description as the Python the node's machine module reads (`_CHIP`), its name a string. */
export const chipPython = (chip) => `_CHIP = {"name": ${JSON.stringify(chip.name)}, "gpio": ${py(chip.gpio)}, "input": ${py(chip.input ?? [])}, "adc": ${py(chip.adc)}, "spi": ${py(chip.spi)}, "i2c": ${py(chip.i2c)}, "uart": ${py(chip.uart)}, "freq": ${py(chip.freq)}${chip.adcFull ? `, "adcFull": ${Number(chip.adcFull)}` : ''}${pyNames(chip.names)}}\n`;

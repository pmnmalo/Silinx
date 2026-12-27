// A circuit part's details (#4126, docs/CIRCUITS.md), as the circuit editor's Properties show them (Part info) and the
// MCP server's circuit_parts gives them for one part: what it does, an IC's chip, family, package, supply pins, logic,
// typical delay, its outputs (open collector) and how an input left open reads; each pin's role. From the parts'
// descriptions (core/circuit-parts.js) and their simulation's rules (readInput). Isomorphic module.
import { PARTS, partDef, readInput } from './circuit-parts.js';
import { mcuBoard } from './bench-doc.js';
import { drawnWhy } from './kicad-drawn-why.js';

// what a part that is not an IC does
const ABOUT = {
  'breadboard-half': 'Plug the parts into its holes: the five holes a–e of a column are joined, and f–j; each rail along its edges is joined along the board, for +5 V and GND.',
  'breadboard-full': 'Plug the parts into its holes: the five holes a–e of a column are joined, and f–j; each rail along its edges is joined along half the board, cut in the middle.',
  supply: 'Gives +5 V (a logic 1) on its + terminal and GND (a logic 0) on its − terminal: wire them to the breadboard\'s rails.',
  'logic-switch': 'Drives its output to 1 or 0, as it is set: click it while trying the circuit. An input of the HDL.',
  button: 'Joins its two pins while it is pressed (momentary, normally open): with a pull-up or a pull-down, it gives a 0 or a 1. An input of the HDL.',
  spdt: 'Joins its middle pin C to A or to B, as it is set. An input of the HDL.',
  'dip-4': 'A row of switches, each joining its pin to the one opposite while it is on. Inputs of the HDL.',
  'dip-8': 'A row of switches, each joining its pin to the one opposite while it is on. Inputs of the HDL.',
  'rotary-encoder': 'A rotary encoder module (KY-040), 20 detents a turn: turning it joins CLK (A) and DT (B) to GND in quadrature, A first clockwise, B first anticlockwise, both open at each detent (its 10 kΩ pull-ups hold them high); pushing its knob joins SW to GND (no pull-up: the program\'s). A program counts the edges of A, reading B. Its turns and its switch are inputs of the HDL (ENC1_A, ENC1_B, ENC1_SW).',
  'keypad-4x4': 'A membrane keypad, 16 keys in 4 rows and 4 columns: a key joins its row (R1…R4) to its column (C1…C4) while pressed. A program scans it: its rows driven low one at a time, its columns pulled up and read. Each key an input of the HDL.',
  clock: 'Drives its output to 1 and 0 in turn, at its frequency. An input of the HDL.',
  'pull-up': 'A weak 1 (a resistor to +5 V): its net reads 1 unless something drives it to 0.',
  'pull-down': 'A weak 0 (a resistor to GND): its net reads 0 unless something drives it to 1.',
  led: 'Lights while its anode A is at 1 and its cathode K at 0. An output of the HDL.',
  'seg7-cc': 'Seven segments a–g and a point DP, each an LED; common cathode: a segment lights while its pin is at 1 and COM at 0. Outputs of the HDL.',
  'seg7-ca': 'Seven segments a–g and a point DP, each an LED; common anode: a segment lights while its pin is at 0 and COM at 1. Outputs of the HDL.',
  'led-bar-10': 'Ten LEDs side by side, each lighting while its anode is at 1 and its cathode at 0. Outputs of the HDL.',
  probe: 'Shows the level of the net its tip touches: H (1), L (0), – (open) or X (unknown). Not a port of the HDL.',
  // (a buzzer, #5454)
  buzzer: 'An active buzzer: its + at 1 and its − at 0, it sounds at its own tone (about 2.3 kHz); a square wave on its + (an Arduino\'s tone(), a PWM, an FPGA\'s divider) and it sounds at that wave\'s frequency; at 0 it is silent. Not a port of the HDL.',
  // (a stepper motor on its driver board, #5476)
  'stepper-28byj48': 'A geared stepper motor (28BYJ-48) on its ULN2003 board: IN1 to IN4 at 1 turn on its coils A to D (its LEDs), and the coils on pull its rotor: in the order A, AB, B, BC, C, CD, D, DA (half steps, or A, B, C, D: full steps) its shaft turns clockwise, the other way anticlockwise; 4096 half steps a turn of its shaft (its gearbox, 1:64), one every 1 ms at most. A jump it cannot follow (the opposite coil) is said. Not a port of the HDL.',
  // (an SD card on SPI, #5477)
  'sd-card': 'A microSD card module with a 32 MB SDHC card, on SPI (mode 0: MOSI read on SCK\'s rise; MISO released while CS is high): after 74 clocks or more with CS high, the SD protocol\'s commands: CMD0, CMD8, CMD55 + ACMD41 (idle, then ready), CMD58, CMD17 (a 512-byte block read) and CMD24 (a block written), by block number. Its blocks are empty at first; those written are kept while trying it, shown with its state. Not a port of the HDL.',
  // (an ultrasonic range sensor, #5456)
  'hc-sr04': 'An ultrasonic range sensor: a pulse of 10 µs or more on Trig and, about 0.46 ms after it ends, Echo is at 1 for as long as the sound takes to reach the object and come back, 58 µs a centimetre (2 to 400 cm; 38 ms out of its range). The object\'s distance is set while trying it (its − and +), as saved in its properties. Not a port of the HDL.',
  // (a motion sensor, #5463)
  'hc-sr501': 'A motion sensor (PIR): someone moving in front of it (press and hold its dome while trying it: its input, an input of the HDL) sets OUT to 1 for its hold time (3 to 300 s, its Properties); retriggering (its jumper at H), OUT stays at 1 while they move and for its hold time after; single (L), it falls after its hold time. Then it is blind for 2.5 s. Its minute of warming up at power-on is not simulated.',
  // (the temperature and humidity sensors, #5470)
  dht11: 'A temperature and humidity sensor on one wire, its DATA open drain (a pull-up on it, 10 kΩ): the host holds DATA low 18 ms or more and releases it; it answers 80 µs low, 80 µs high, then 40 bits (50 µs low, then 26 µs high a 0, 70 µs a 1): the humidity (%), the temperature (°C), whole, and their checksum. Once a second at most. Its temperature (0 to 50 °C) and humidity (20 to 90 %) are set while trying it (its − and +), as saved in its properties. Not a port of the HDL.',
  dht22: 'A temperature and humidity sensor on one wire (AM2302), its DATA open drain (a pull-up on it, 10 kΩ): the host holds DATA low 1 ms or more and releases it; it answers 80 µs low, 80 µs high, then 40 bits (50 µs low, then 26 µs high a 0, 70 µs a 1): the humidity and the temperature in tenths (16 bits each, a negative temperature its top bit) and their checksum. Once every 2 seconds at most. Its temperature (−40 to 80 °C) and humidity (0 to 100 %) are set while trying it (its − and +), as saved in its properties. Not a port of the HDL.',
  // (a servo, #5347)
  'servo-sg90': "Its arm at the angle its signal's pulses ask for: 0.5 ms 0°, 2.5 ms 180°, every 20 ms (an Arduino's or an FPGA's PWM), moving at 60° in 0.1 s. Not a port of the HDL.",
  // (a temperature sensor, #5342)
  lm75: "Its temperature, set while trying it (its − and +, its Properties), read on I²C at 0x48 + A2..A0: 9 bits, 0.5 °C; its OS output (open drain) over TOS (80 °C) and under THYST (75 °C). Not a port of the HDL.",
  // (a character LCD, #5330)
  'lcd-1602': "Two lines of 16 characters, its HD44780 controller simulated: a write on E's falling edge, RS 0 a command, 1 a character; 8-bit or 4-bit (D7..D4) mode; off until its program turns it on. Not a port of the HDL.",
  // (a graphic OLED, #5336)
  'oled-ssd1306': "128 × 64 pixels, its SSD1306 controller simulated on I²C at 0x3C: a control byte, then commands or its display's bytes (8 pages of 128, bit 0 a page's top row); lit while on and its charge pump on. SCL and SDA need a pull-up each. Not a port of the HDL.",
  // (the analog parts, #5382: a circuit with one is solved as a circuit, core/circuit-analog.js)
  resistor: 'Limits the current between its two leads: I = V / R (Ohm\'s law). On a circuit with an analog part, every voltage and current is solved; in the HDL, a resistor from a rail is a pull-up or a pull-down, one between two nets joins them. Not a port of the HDL.',
  capacitor: 'Holds a charge: its voltage changes as its current charges it, I = C dV/dt (through a resistor, an exponential with the time constant RC). Not in the HDL.',
  potentiometer: 'A resistor with a wiper W between its ends 1 and 3: its position (0 to 100 %, set while trying it: its − and +) divides its resistance, the wiper\'s voltage between its ends\'. Not a port of the HDL.',
  ldr: 'A light-dependent resistor (GL5528): about 10 kΩ at 10 lux, less with more light, 1 MΩ in the dark. The light (lux) is set while trying it (its − and +). With a resistor, a voltage divider that a Schmitt-trigger input or an ADC reads. Not a port of the HDL.',
  thermistor: 'An NTC thermistor, 10 kΩ at 25 °C (B = 3950 K): less resistance as it warms. Its temperature is set while trying it (its − and +). With a resistor, a voltage divider that an ADC reads. Not a port of the HDL.',
  diode: 'A silicon diode (1N4148): it conducts from its anode A to its cathode K (about 0.6 V across it), not the other way. Not in the HDL.',
  voltmeter: 'Shows the voltage of its + lead against its COM lead, and draws no current. On a circuit with no analog part, a net\'s level as the volts of what drives it (a 74LS output\'s 1 at 3.4 V). Not a port of the HDL.',
  // (an oscilloscope, #5383)
  oscilloscope: 'Two channels, CH1 and CH2, each the voltage of the net its lead touches against GND, drawn against time while trying the circuit: from its trigger (its source\'s edge through its level; auto shows the last screen without one, normal waits for one, single keeps the first), over its time base and each channel\'s scale (each its − and +), each channel on or off and moved up or down (its key, its ▼ and ▲): on the bench its settings, while trying it the run\'s view. A click on its screen sets a cursor, then a second: their Δt. Under it, each channel\'s frequency, period, duty cycle, Vpp and mean. Not a port of the HDL.',
  // (a generator, a comparator, the DAC and ADC Pmods, #5384)
  'function-generator': 'A bench function generator: a square wave (its duty cycle: a PWM, turned while trying it, its − and +), a sine or a triangle, between its low and high levels at its frequency (its Properties), on OUT through 50 Ω; its COM is earthed, the circuit\'s GND. Through a resistor into a capacitor, a PWM\'s mean: a simple DAC. Not a port of the HDL.',
  'lm393': 'Two comparators (DIP-8): each output, open collector (put a pull-up on it), is off while its IN+ is above its IN−, else low, 300 ns later; powered by VCC and GND. A sine on IN+ and a divider on IN−: a square wave. Not in the HDL.',
  'pmod-da2': 'Digilent\'s Pmod DA2: two 12-bit DACs (DAC121S101) on SPI, J1 a Pmod\'s pins (SYNC, DINA, DINB, SCLK, GND, VCC), J2 their outputs (VOUTA, VOUTB, GND). SYNC low, 16 bits on SCLK\'s falling edges, MSB first (2 ignored, 2 of power-down, 12 of the code): VOUT = VCC × code / 4096 (3.3 V on a board\'s Pmod connector). Not in the HDL.',
  'pmod-ad1': 'Digilent\'s Pmod AD1: two 12-bit ADCs (AD7476A) on SPI, J1 a Pmod\'s pins (CS, D0, D1, SCK, GND, VCC), J2 their inputs (A0, GND, A1). CS falling samples A0 and A1; D0 and D1 put out 4 zeros and the 12 bits of the code, MSB first, one on each of SCK\'s falling edges: code = VIN × 4096 / VCC. Not in the HDL.',
  // (the boards, #5215)
  // (a shield, #6321)
  mfs: "A shield placed on an Arduino Uno, its pins the Uno's header's: LEDs D1–D4 on D13, D12, D11, D10 (lit at 0); buttons S1–S3 on A1, A2, A3 (pulled up, 0 while pressed); the buzzer on D3 (sounding at 0); a four-digit display on two 74HC595s (data D8, clock D7, latch D4: the segments' byte, active low, then the digits' select, bits 0–3); a potentiometer on A0 (not read yet). Not a port of the HDL.",
  'arduino-uno': "Its headers' pins, the board's (D0…D13, A0…A5; SDA and SCL are A4 and A5): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).",
  'arduino-leonardo': "Its headers' pins, the board's (D0…D13, A0…A5; SDA and SCL are D2 and D3), and its ICSP header, where its SPI is (MISO, SCK, MOSI): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).",
  'pro-micro': "A DIP-24 that straddles a breadboard's channel, its pins the board's (TXO is D1, RXI D0; D2…D10, its SPI on D14 to D16, A0…A3; SDA and SCL are D2 and D3): its VCC (5 V) and GND power the breadboard; RAW and RST are not simulated; its other pins are its program's when the bench is tried (Try it). It has no LED on D13: its RX LED, D17, lit at 0, is its program's.",
  'pro-micro-3v3': "A DIP-24 that straddles a breadboard's channel, its pins the board's (TXO is D1, RXI D0; D2…D10, its SPI on D14 to D16, A0…A3; SDA and SCL are D2 and D3): its VCC (3.3 V) and GND power the breadboard, its pins at 3.3 V: they take no 5 V; RAW and RST are not simulated; its other pins are its program's when the bench is tried (Try it). It has no LED on D13: its RX LED, D17, lit at 0, is its program's.",
  'arduino-mega': "Its headers' pins, the board's (D0…D53, A0…A15; SDA and SCL are D20 and D21, which the board pulls up with 10 kΩ): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).",
  'uno-r4-minima': "Its headers' pins, the board's (D0…D13, A0…A5; SDA and SCL are A4 and A5): its RA4M1's port pins at 5 V; D1 and D0 its UART SCI2's TX and RX. Its 5V, 3V3 and GND power the breadboard; AREF, BOOT, IOREF, RESET and VIN not simulated, nor its USB port. On the board: L yellow on D13, TX and RX yellow on P012 and P013 (on at 0, on no header); its other pins are its program's when the bench is tried (Try it).",
  'uno-r4-wifi': "Its headers' pins, the board's (D0…D13, A0…A5; SDA and SCL are A4 and A5): its RA4M1's port pins at 5 V; D1 and D0 its UART SCI2's TX and RX; its USB serial port its UART SCI9's, the ESP32-S3 between them a plain wire. Its 5V, 3V3 and GND power the breadboard; AREF, BOOT, IOREF, RESET, VIN, OFF, VRTC, its Qwiic connector and its ESP32-S3 (Wi-Fi, Bluetooth, the ESP header) not simulated. On the board: L yellow on D13, TX and RX yellow on P109 and P110 (on at 0, on no header), its LED matrix, 12 x 8 red, on eleven pins of its own, each LED as bright as its program lights it; its other pins are its program's when the bench is tried (Try it).",
  'arduino-nano': "A DIP-30 that straddles a breadboard's channel, its pins the board's (D0…D13, A0…A7; A6 and A7 inputs only): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).",
  'arduino-pro-mini': "A DIP-24 that straddles a breadboard's channel, its pins the board's (TXO is D1, RXI D0; D2…D13, A0…A3), and A4 to A7 inside it, off the holes, for a wire (A6 and A7 inputs only): its VCC (5 V) and GND power the breadboard; RAW and RST are not simulated; its other pins are its program's when the bench is tried (Try it). It has no USB: its serial header, drawn, takes a USB-serial adapter.",
  'arduino-pro-mini-3v3': "A DIP-24 that straddles a breadboard's channel, its pins the board's (TXO is D1, RXI D0; D2…D13, A0…A3), and A4 to A7 inside it, off the holes, for a wire (A6 and A7 inputs only): its VCC (3.3 V) and GND power the breadboard, its pins at 3.3 V: they take no 5 V; RAW and RST are not simulated; its other pins are its program's when the bench is tried (Try it). It has no USB: its serial header, drawn, takes a USB-serial adapter.",
  // (the Nano 33 BLE Rev2, #10124)
  'nano-33-ble': "A DIP-30 that straddles a breadboard's channel, D2…D13 and A0…A7 on the board, here the chip's pins (D2 P43, D3 P44, D4 P47, D5 P45, D6 P46, D7 P23, D8 P21, D9 P27, D10 P34, D11 P33, D12 P40, D13 P13; A0 P4, A1 P5, A2 P30, A3 P29, A4 P31, A5 P2, A6 P28, A7 P3; TX P35, RX P42), its LED on D13: its 3V3 and GND power the breadboard, its I/O at 3.3 V, never 5 V; its 5V pin is not connected, as it is made; AREF, VIN and RST not simulated; its other pins are its MicroPython program's when the bench is tried (Try it).",
  'esp32-devkitc': "Its two headers' pins, 1 inch apart (one on each breadboard), the board's GPIOs (GPIO34…GPIO39 inputs only; the flash's SD0…SD3, CMD and CLK, and EN, not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  'esp32-devkit-v1': "Its two rows of 15 pins, 1 inch apart (one on each breadboard), named by its silkscreen: D and its GPIO's number (D23 is GPIO23), VP GPIO36 and VN GPIO39, D34 and D35 (these four inputs only), RX2 GPIO16, TX2 GPIO17, RX0 GPIO3 and TX0 GPIO1, its console's; EN not simulated. Its LED is GPIO2's (on at 1); its VIN (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  // (the ESP32-C3's and ESP32-S3's DevKits, #6645)
  'esp32-c3-devkitm': "Its two headers' pins, J1 and J3, 0.9 inch apart (it straddles a breadboard's channel), the board's GPIOs (GPIO0…GPIO10, GPIO20, GPIO21; GPIO20 and GPIO21 its UART0's RX and TX; GPIO18 and GPIO19 its USB's, and RST, not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  'esp32-s3-devkitc': "Its two headers' pins, J1 and J3, 0.9 inch apart (it straddles a breadboard's channel), the board's GPIOs (GPIO0…GPIO21, GPIO35…GPIO48; GPIO43 and GPIO44 its UART0's TX and RX; RST not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  // (the XIAO ESP32C3, #10123)
  'xiao-esp32c3': "A DIP-14 that straddles a breadboard's channel, its pads the board's GPIOs, D0…D10 on the board (D0 GPIO2, D1 GPIO3, D2 GPIO4, D3 GPIO5, D4 GPIO6, D5 GPIO7, D6 GPIO21, D7 GPIO20, D8 GPIO8, D9 GPIO9, D10 GPIO10): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its program's when the bench is tried (Try it).",
  'xiao-esp32s3': "A DIP-14 that straddles a breadboard's channel, its pads the board's GPIOs, D0…D10 on the board (D0 GPIO1, D1 GPIO2, D2 GPIO3, D3 GPIO4, D4 GPIO5, D5 GPIO6, D6 GPIO43, D7 GPIO44, D8 GPIO7, D9 GPIO8, D10 GPIO9), its LED on GPIO21 (on at 0): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  // (the ESP32-C3 SuperMini, #10123)
  'esp32c3-supermini': "A DIP-16 that straddles a breadboard's channel, Nologo Tech's, its pads named by their GPIO's number (5 is GPIO5): its LED is GPIO8's (on at 0); its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its program's when the bench is tried (Try it).",
  // (the Arduino Nano ESP32, #10123)
  'nano-esp32': "A DIP-30 that straddles a breadboard's channel, its pins in the Arduino Nano's places, each its ESP32-S3's GPIO (D0 GPIO44, D1 GPIO43, D2 GPIO5, D3 GPIO6, D4 GPIO7, D5 GPIO8, D6 GPIO9, D7 GPIO10, D8 GPIO17, D9 GPIO18, D10 GPIO21, D11 GPIO38, D12 GPIO47, D13 GPIO48, its LED's, on at 1; A0 to A3 GPIO1 to GPIO4, A4 to A7 GPIO11 to GPIO14; B0 GPIO46, B1 GPIO0): its VBUS, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  'd1-mini': "Its two rows of 8 pins, 0.9 inch apart (it straddles a breadboard's channel), named by its silkscreen's GPIO numbers (0…5, 12…16; TX GPIO1 and RX GPIO3, its console's; RST not simulated), its LED on GPIO2 (on at 0), its analog input A0 (up to 3.2 V): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  'nodemcu-v1': "Its two rows of 15 pins, 0.9 inch apart (it straddles a breadboard's channel), D0…D8 on the board (D0 GPIO16, D1 GPIO5, D2 GPIO4, D3 GPIO0, D4 GPIO2, D5 GPIO14, D6 GPIO12, D7 GPIO13, D8 GPIO15; TX GPIO1 and RX GPIO3, its console's; SD0…SD3, CMD, CLK, EN, RST not simulated), its LED on GPIO2 (on at 0), its analog input A0 (up to 3.2 V): its Vin (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  // (the STM32 boards, #6647)
  bluepill: "Its two rows of 20 pins, 0.6 inch apart (it straddles a breadboard's channel), named by its silkscreen (B12, A9…): the STM32F103C8's port pins at 3.3 V; its 3.3 and 5V and its G power the breadboard; R (its reset) and VB (VBAT) not simulated; its LED is PC13's (on at 0).",
  blackpill: "WeAct Studio's MiniSTM32F4x1 V3.1: its two rows of 20 pins, 0.6 inch apart (it straddles a breadboard's channel), named by its silkscreen (B12, A9…): the STM32F411CE's port pins at 3.3 V; its 3V3 and 5V and its G power the breadboard; R (its reset) and VB (VBAT) not simulated; its LED is PC13's (on at 0), its KEY PA0's (0 while pressed, with the pin's pull-up on).",
  'nucleo-f401re': "Its morpho connectors CN7 and CN10 (2 x 19 each, by its edges): the STM32F401RE's port pins at 3.3 V (PA2 and PA3 its ST-Link's virtual COM port, PA13 and PA14 its SWD, PC14, PC15, PH0 and PH1 its clocks', not simulated); its +3V3, +5V and GND power the breadboard; LD2 is PA5's, B1 is PC13's (0 while pressed).",
  'nucleo-f446re': "Its morpho connectors CN7 and CN10 (2 x 19 each, by its edges): the STM32F446RE's port pins at 3.3 V (PA2 and PA3 its ST-Link's virtual COM port, PA13 and PA14 its SWD, PC14, PC15, PH0 and PH1 its clocks', not simulated); its +3V3, +5V and GND power the breadboard; LD2 is PA5's, B1 is PC13's (0 while pressed).",
  // (the MSP430 LaunchPads, #6648)
  'msp-exp430g2et': "Its BoosterPack headers J1 and J2 (10 pins each, 1.8 inch apart) and J3 (5V, GND): the MSP430G2553's port pins at 3.3 V (P1.1 and P1.2 its eZ-FET's backchannel UART; P2.6 and P2.7 its crystal's when its resistors are moved), its 3V3, 5V and GND; TEST and RST not simulated. On the board: D1 green on P1.0, D2 red on P1.6, the RGB D3 on P2.1, P2.3 and P2.5 (through their jumpers), S1 on P1.3 (pulled up, 0 pressed).",
  'msp-exp430fr2433': "Its BoosterPack headers J1 and J2 (10 pins each, 1.8 inch apart) and J3 (5V, GND): the MSP430FR2433's port pins at 3.3 V (P1.4 and P1.5 its eZ-FET's backchannel UART), its 3V3, 5V and GND; RST not simulated. On the board: LED1 red on P1.0, LED2 green on P1.1, S1 on P2.3 and S2 on P2.7 (0 pressed, the program's pull-ups).",
  // (the micro:bit, #6646)
  'microbit-v2': "Its edge connector's pins as a breakout has them, 0.1 inch apart (P0…P16, P19, P20; P0, P1 and P2 its rings): its 3V and GND power the breadboard, its I/O at 3.3 V; buttons A and B are P5 and P11 (0 while pressed), its display's columns P3, P4, P6, P7 and P10; its other pins are its MicroPython program's when the bench is tried (Try it).",
  // (the Picos, #5898)
  pico: "A DIP-40 that straddles a breadboard's channel, its pins the board's (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN and VSYS not simulated): its VBUS (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython or CircuitPython program's when the bench is tried (Try it).",
  'explorer-1632': "Its I/O pin access headers J46 and J48 (2x25), each hole a pin of the PIM's (P1…P100, as its silkscreen names them) and so of the PIC24FJ1024GB610's (P25 is RB10, P17 RA0…); a few not connected (MCLR, VDDCORE, ENVREG, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its program's when the bench is tried (Try it).",
  'explorer-1632-dspic33': "The Explorer 16/32 with the dsPIC33EP512MU810's module (MA330025-1). Its I/O pin access headers J46 and J48 (2x25), each hole a pin of the module's (P1…P100, as its silkscreen names them) and so of the device's (P25 is RB0, P17 RA0…); a few not connected (MCLR, VBUS, VCAP, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; RG2 and RG3 (P57 and P56) are inputs only, so its mikroBUS sockets have no I²C, and socket B no SPI; its other pins are its program's when the bench is tried (Try it).",
  'explorer-1632-pic32': "The Explorer 16/32 with the PIC32MX360F512L's module. Its I/O pin access headers J46 and J48 (2x25), each hole a pin of the module's (P1…P100, as its silkscreen names them) and so of the device's (P25 is RB0, P17 RA0…); a few not connected (MCLR, VCAP, ENVREG, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its mikroBUS sockets' I²C is not emulated; its other pins are its program's when the bench is tried (Try it).",
  picdem2plus: "Microchip's red board of 2002, its ports' headers RA to RE (each hole the PIC16F877A's pin) and its prototype area's nearest +5V and GND, which power the breadboard; its I/O at 5 V. On the board: the LEDs D2 to D5 on RB0 to RB3 (lit by a 1), S2 on RA4 and S3 on RB0 (0 while pressed), S1 the reset, the potentiometer R16 on RA0, the 16x2 LCD on RD0 to RD3 and RA1 to RA3, the buzzer on RC2, a 24LC256 EEPROM and a TC74 thermal sensor on RC3 (SCL) and RC4 (SDA). RA and RE start as analog inputs: ADCON1 = 0x06 makes them digital. The newer board, with connectors J3 and J4, has its LCD on other pins.",
  picdem4: "Microchip's dark blue board of 2003 with a PIC16F628A in its socket of 18 pins, or the chip its Properties say: its prototype area's column J15 (a hole for each of the device's pins, OSC2 its RA6 and OSC1 its RA7) and its +5V and GND, which power the breadboard; its I/O at 5 V. On the board: the LEDs D9, D11, D13 and D15 on RA0 to RA3 and D8, D10, D12 and D14 on RB4 to RB7 (lit by a 1), S1 on RA4 and S3 on RB0 (0 while pressed), S2 the reset, the potentiometers R33, R34, R15 and R12 on RA0 to RA3. Its LCD and its RS-232 port do nothing yet. RA0 to RA3 start as the comparators' inputs: CMCON = 0x07 makes them digital.",
  'pico-w': "A DIP-40 that straddles a breadboard's channel, its pins the board's (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN and VSYS not simulated): its VBUS (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython or CircuitPython program's when the bench is tried (Try it).",
  // (the Pico 2, #6644: MicroPython or CircuitPython, #7038; the Pico 2 W, #7038: MicroPython alone)
  pico2: "A DIP-40 that straddles a breadboard's channel, its pins the board's (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN and VSYS not simulated): its VBUS (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython or CircuitPython program's when the bench is tried (Try it).",
  'pico2-w': "A DIP-40 that straddles a breadboard's channel, its pins the board's (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN and VSYS not simulated): its VBUS (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  'fpga-basys2': "Its Pmod connectors' pins (JA1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-nexys2': "Its Pmod connectors' pins (JA1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6433: its Pmods along its bottom edge and its right edge's JA; the processing system's JF drawn, not a pin)
  'fpga-zybo-z7': "Its Pmod connectors' pins (JE1…, JD1…, JC1…, the XADC's JA1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6602: the Basys 3's and the Nexys A7's Pmods on their left and right edges, the Basys 3's XADC JXADC too (the Nexys
  // A7's drawn, not in its description); the Arty Z7's along its top edge)
  'fpga-basys3': "Its Pmod connectors' pins (JA1…, JB1…, JC1…, the XADC's JXADC1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-nexys-a7': "Its Pmod connectors' pins (JA1…, JB1…, JC1…, JD1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-arty-z7': "Its Pmod connectors' pins (JA1…, JB1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#4692: the PYNQ-Z1's two along its top edge, PMODA and PMODB on its silkscreen)
  'fpga-pynq-z1': "Its Pmod connectors' pins (JA1…, JB1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#4692: the PYNQ-Z2's two on its right edge)
  'fpga-pynq-z2': "Its Pmod connectors' pins (JA1…, JB1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#4692: the Cora Z7's two on its right edge)
  'fpga-cora-z7': "Its Pmod connectors' pins (JA1…, JB1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6635: the Arty A7's four along its top edge; its shield headers drawn, not pins of the part)
  'fpga-arty-a7': "Its Pmod connectors' pins (JA1…, JB1…, JC1…, JD1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6607: the Nexys3's Pmods along its top edge; the Atlys's one along its bottom edge, JB on its silkscreen)
  'fpga-nexys3': "Its Pmod connectors' pins (JA1…, JB1…, JC1…, JD1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-atlys': "Its Pmod connector's pins (JA1…, its silkscreen's JB, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6610: the Spartan-3 boards: the S3A and S3E Starters' accessory headers, the Papilio One's wings; the others' headers not in
  // their descriptions)
  'fpga-s3a-starter': "Its accessory headers' pins (J18_1…, J20_1…, the unfitted J19's J19_1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-papilio-one': "Its wings' pins (A0…A15, B0…B15, C0…C15, each its FPGA's package pin): its 5V, 3V3, 2V5 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). An example's parts are on the pins its design leaves free: others from one example to the next, as its bench and its constraints file say.",
  'fpga-papilio-one-vga': "The Papilio One, its VGA connector over wing B's pins B0…B9 (its 3/3/2 bits of colour and its syncs, as on Gadget Factory's LogicStart MegaWing) and the supplies beside them; its other pins (A0…A15, B10…B15, C0…C15, each its FPGA's package pin) are its design's when the bench is tried (Try it): its 5V, 3V3, 2V5 and GND power the breadboard. An example's parts are on the pins its design leaves free, as its bench and its constraints file say.",
  'fpga-s3e-starter': "Its accessory headers' pins (J1_1…, J2_1…, J4_1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). Its FX2 connector drawn, not pins of the part.",
  'fpga-s3-starter': 'Its expansion headers (A1, A2, B1) drawn, not pins of the part (its description does not have them): a board of the bench, its design its own.',
  'fpga-elbert-v2': 'Its headers (P1…P6) drawn, not pins of the part (its description does not place their pins): a board of the bench, its design its own.',
  // (#6612)
  'fpga-mimas-v2': 'Its headers (P6…P9) drawn, not pins of the part (its description does not place their pins): a board of the bench, its design its own.',
  'fpga-cmod-a7': "Its DIP pins (PIO1…PIO48, each its FPGA's package pin; 15 and 16 its analog inputs, not simulated) straddle a breadboard's channel; its VU (the USB's 5 V) and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). Its Pmod JA drawn at its right end, not pins of the part.",
  'fpga-cmod-s6': "Its DIP pins (PIO1…PIO48, each its FPGA's package pin) straddle a breadboard's channel; its GND joins the breadboard's; its other pins are its design's when the bench is tried (Try it). Its VU, the input of a 5 to 15 V supply, gives none: it powers no breadboard.",
  // (#6617: the boards alone, their breadboard kits the emulator's)
  'fpga-icebreaker': "Its PMOD1A and PMOD1B pins (P1A1…, P1B1…, each its FPGA's pin; PMOD2 holds the snap-off part): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-ulx3s': "Its J1's pins (GP0…GP13 on its outer column, GN0…GN13 on its inner one) and its J2's (GP14…GP27, GN14…GN27, the same, from the bottom up; GP14…GP17 and GN14…GN17 its ADC's too), each its FPGA's ball: its 3V3, its J2's 5V output and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). J2's 5V input drawn, not a pin.",
  'fpga-step-mxo2': "Its DIP-40's pins (P1_1…P1_20 along its top, P2_1…P2_20 along its bottom, each its FPGA's ball): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-machxo3-sk': "Its J6's and J8's pins whose balls its user guide gives (J6_3…, J8_3…; its other landings drawn, not pins): its other pins are its design's when the bench is tried (Try it).",
  'fpga-certus-nx-versa': "Its three Pmods' pins along its top edge (J8_1…J8_12, J5_1…J5_12, J6_1…J6_12: PMOD2, PMOD0 and PMOD1, pins 1–4 and 7–10 each its FPGA's ball): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",   // (#9212)
  'fpga-crosslink-nx-evn': "Its Raspberry Pi header JP5's pins (JP5_1…JP5_40, each its FPGA's ball) and its Pmods' (J17_1…J19_12): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",   // (#9212)
  'fpga-tangnano9k': "Its J7's and J6's pins (J7_1…J7_24, J6_1…J6_24, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6641)
  'fpga-tangnano20k': "Its J5's and J6's pins (J5_1…J5_20, J6_1…J6_20, each its FPGA's pin; J6_6, J6_7 and J6_15…J6_18 its LED0…LED5's): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-tangnano20k-vga': "Its VGA board over J6_1…J6_10 and J5_5 and J5_6 (its 3/3/2 bits of colour and its syncs), its LCD connector, HDMI and memory card's slot left empty; its other J5 and J6 pins (each its FPGA's pin) are its design's when the bench is tried (Try it): its 5V, 3V3 and GND power the breadboard.",
  // (#6961)
  'fpga-tangnano4k': "Its P7's and P6's pins (P7_1…P7_22, P6_1…P6_22, each its FPGA's pin at its bank's voltage: 1.8 V, 2.5 V or 3.3 V; P7_5 its LED's; P6_22 and P7_22 its KEY2's and KEY1's): its 5V, 3V3 and GND power the breadboard, its 1V8 and 2V5 drawn, not pins; its other pins are its design's when the bench is tried (Try it).",
  'fpga-tangnano4k-vga': "Its VGA board over P7_1…P7_10 (its 3/3/2 bits of colour and its syncs); its other P7 and P6 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  // (#6984)
  'fpga-tangnano1k': "Its P5's and P4's pins (P5_1…P5_20, P4_1…P4_20, each its FPGA's pin at 3.3 V; P4_10…P4_12 its RGB LED's B, R and G; P4_15 its 27 MHz clock's; P4_20 and P5_20 its KEY_A's and KEY_B's): its 5V, 3V3 and GND power the breadboard, its BL702's BL_IO23, BL_IO26 and BL_IO27 drawn, not pins; its other pins are its design's when the bench is tried (Try it).",
  'fpga-tangnano1k-vga': "Its VGA board over P4_1…P4_9 and P4_13 (its 3/3/2 bits of colour and its syncs); its other P5 and P4 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  // (#6748: the GateMate Evaluation Board alone, its breadboard kit the emulator's)
  'fpga-gatemate-evb': "Its Pmods' pins (J17A_1…J17A_12, J17B_1…J17B_12, each its FPGA's GPIO of bank NB; its GPIO bank connectors, 1.27 mm apart, drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6750: the Arty S7's Pmods along its top edge, its shield headers drawn; the EDGE Spartan 6's J5 on its right edge)
  'fpga-arty-s7': "Its Pmod connectors' pins (JA1…, JB1…, JC1…, JD1…, each its FPGA's package pin; its shield headers drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-edge-spartan6': "Its J5's pins (J5_5…J5_20, its GPIO0…15, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (the + VGA boards, #6753: their VGA module over the header pins it covers)
  'fpga-icebreaker-vga': "Its PmodVGA over its PMOD1A and PMOD1B, its VGA screen's 3/3/2 bits of colour and its syncs: no pin of the part, its design's on the screen when the bench is tried (Try it).",
  'fpga-ulx3s-vga': "Its VGA board over J1's rows GP0…GP7 and GN0…GN7 (its 3/3/2 bits of colour and its syncs); its other pins of J1 (GP8…GP13, GN8…GN13) and those of J2 (GP14…GP27, GN14…GN27), each its FPGA's ball, are its design's when the bench is tried (Try it): its 3V3, its J2's 5V output and GND power the breadboard.",
  'fpga-step-mxo2-vga': "Its VGA board over P2_7…P2_16 (its 3/3/2 bits of colour and its syncs); its other DIP-40 pins (P1_1…P1_20, P2_1…P2_6, P2_17…P2_20) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  'fpga-certus-nx-versa-vga': "Its VGA board over PMOD0 and PMOD1's pins 1–6 (J5, J6: its 3/3/2 bits of colour and its syncs); PMOD2's pins and PMOD1's 7–12 (J8, J6, each its FPGA's ball) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",   // (#9212)
  'fpga-crosslink-nx-evn-vga': "Its VGA board over PMOD0 and PMOD1 (J17, J18: its 3/3/2 bits of colour and its syncs); its other JP5 and Pmod pins (each its FPGA's ball) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  'fpga-machxo3-sk-vga': "Its VGA board over J8_3…J8_14 (its 3/3/2 bits of colour and its syncs); its other J6 and J8 pins whose balls its user guide gives are its design's when the bench is tried (Try it).",
  'fpga-tangnano9k-vga': "Its VGA board over J7_1…J7_10 (its 3/3/2 bits of colour and its syncs); its other J7 and J6 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  // (the Terasic boards, #6755)
  'fpga-de10-lite': "Its GPIO header's pins (JP1_1…JP1_40) and its Arduino header's (D0…D13, SCL, SDA, RESET; its analog inputs drawn, not pins), each its FPGA's pin: its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-de0-cv': "Its GPIO headers' pins (JP1_1…JP1_40, its GPIO 0; JP2_1…JP2_40, its GPIO 1; each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-de0-nano': "Its GPIO headers' pins (JP1_1…JP1_40, JP2_1…JP2_40, JP3_1…JP3_26, each its FPGA's pin, its GPIO_*_IN inputs only; JP3's analog inputs drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6758: Terasic's 2 x 20 GPIO headers, the DE10-Nano's Arduino header too)
  'fpga-de1-soc': "Its GPIO headers' pins (JP1_1…JP1_40, JP2_1…JP2_40, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-de10-nano': "Its GPIO headers' pins (JP1_1…JP1_40, JP7_1…JP7_40) and its Arduino header's (IO0…IO15, RESET; its analog pins, the ADC's, drawn, not pins), each its FPGA's pin: its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-de2-115': "Its GPIO header's pins (JP5_1…JP5_40, each its FPGA's pin; its HSMC connector drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6638: the UPduino v3, a DIP module)
  // (#8365)
  'fpga-icestick': "A USB stick, its pins its headers' (J1_3…J1_10 and J3_3…J3_10 along its long edges, J2_1…J2_4 and J2_7…J2_10 its Pmod's, each its FPGA's pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-icestick-vga': "The iCEstick, its VGA on a breadboard (its colours on the Pmod J2's pins, its syncs on J3_3 and J3_4): its J1, J3 and J2 pins (each its FPGA's pin) are its design's when the bench is tried (Try it); its 3V3 and GND power the breadboard.",
  'fpga-upduino': "A DIP-48 that straddles a breadboard's channel, its pins its headers' (J2_1…J2_24, J3_1…J3_24, each its FPGA's pin; VIO, RST, DONE, the flash's SS, SCK, SI, SO and the oscillator's 12M drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). J3's pin 7 is GND and its pin 8 the 12 MHz output: the first boards' silkscreen has the two names exchanged.",
  'fpga-upduino-vga': "The UPduino, its VGA over J2_19…J2_24 and J3_9…J3_12 (its 3/3/2 bits of colour and its syncs): its other J2 and J3 pins (each its FPGA's pin) are its design's when the bench is tried (Try it): its 5V, 3V3 and GND power the breadboard. J3's pin 7 is GND and its pin 8 the 12 MHz output: the first boards' silkscreen has the two names exchanged.",
  // (#6893: the OrangeCrab, a Feather board)
  'fpga-orangecrab': "A Feather board that straddles a breadboard's channel, its pins its headers' as its silkscreen names them (J2's A0…A5, SCK, MOSI, MISO, 0, 1; J1's 13…5, SCL, SDA; each its FPGA's ball; VBAT, EN, RST and AREF drawn, not pins): its VUSB, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-orangecrab-vga': "Its VGA board over J2's A0…A5, SCK, MOSI, MISO and 0 (its 3/3/2 bits of colour and its syncs); its other J2 and J1 pins (each its FPGA's ball) are its design's: its VUSB, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  // (#6899: the Colorlight i5 in its extension board)
  'fpga-colorlight-i5': "Its extension board's headers P2…P6 (2 x 15, P2_1…P6_30 as a ribbon cable's, pin 1 the square pad; each its FPGA's ball; P1, the Ethernet's, drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  // (#6902: the Tang Primer Docks)
  'fpga-tangprimer20k': "Its Dock's four Pmods (PMOD0_1…PMOD3_12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-tangprimer20k-vga': "Its VGA board over Pmod 2's pins 7…10 and Pmod 3 (its 3/3/2 bits of colour and its syncs); its other Pmod pins (each its FPGA's ball) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  'fpga-tangprimer25k': "Its Dock's 40-pin header J3 (J3_1…J3_40, each its FPGA's ball; 11 and 12 drawn, not pins) and its Pmods J4, J5, J6 (J4_1…J6_12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-tangprimer25k-vga': "Its VGA board over J6's pins 7…10 and J3's 1…6 (its 3/3/2 bits of colour and its syncs); its other pins (each its FPGA's ball) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).",
  // (#6883: RealDigital's boards)
  'fpga-boolean': "Its Pmod+ headers' Pmods JA, JB (its left edge) and JC, JD (its right edge) (JA1…JD12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3; the rows between them drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-urbana': "Its Pmod+ header's Pmods JA and JB (JA1…JB12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3) and the 6 pins between them (JAB_0…JAB_5, each its FPGA's ball): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
  'fpga-gatemate-evb-vga': "Its VGA board over its Pmods J17A and J17B, its VGA screen's 3/3/2 bits of colour and its syncs: no pin of the part, its design's on the screen when the bench is tried (Try it).",
  // (a System's instruments, #6433: core/circuit-boards.js INSTRUMENTS)
  terminal: "A computer's serial terminal on the bench: a cable joins its UART to a board's (its baud rate and frame the cable's); what the board sends shows in its window, what you type is sent. Its TX and RX the end of its USB-serial cable.",
  'mqtt-broker': 'An MQTT broker on the bench: the boards whose MQTT interface names it publish and subscribe through it, a network (no cable). No pins.',
};
/** A pin's role by its direction. */
export const PIN_ROLES = { in: 'input', out: 'output', oc: 'open-collector output', vcc: 'supply +5 V', gnd: 'supply GND', nc: 'not connected',
  pass: 'contact', weak: 'weak output', probe: 'tip', none: 'not simulated', sw: 'switch terminal', board: "the board's pin", vcc33: 'supply 3.3 V', analog: 'terminal',
  rc: 'timing resistor and capacitor', cx: 'timing capacitor', ri: 'its own timing resistor' };   // (a monostable's, #9237)
const FAMILY = { ttl: '74LS (TTL)', cmos: '4000 (CMOS)' };
const FN = { and: 'AND', or: 'OR', nand: 'NAND', nor: 'NOR', xor: 'XOR', xnor: 'XNOR', not: 'NOT', buf: 'BUF' };

// (how a part package behaves, #6394: its table, its state machine, its module of HDL)
const PKG_ABOUT = { table: 'Simulated by its truth table, in Try it and in the HDL.', fsm: 'Simulated by its state machine, in Try it and in the HDL.',
  hdl: 'Simulated by its module of HDL, in Try it and in the HDL.' };
/**
 * The details of the part `type`, or null: { type, title, about? (a part that is not an IC), chip?, family?, package?,
 * power? ('VCC 14, GND 7'), logic? (a gate IC's: '1Y = NAND(1A, 1B)', …; a chip of
 * switches': 'A – A′ while CA = 1', …), delay? (ns), openCollector?, openInput? (how an
 * input left open reads: '1', 'X'), pins: [{ n, name, role }], note? (an IC's second supply; why a KiCad logic IC is drawn only) }.
 */
export function partInfo(type) {
  const d = partDef(type);
  if (!d) return null;
  const name = (n) => d.pins.find((p) => p.n === n)?.name ?? String(n);
  const info = { type: d.type, title: d.title };
  if (ABOUT[d.type]) info.about = ABOUT[d.type];
  if (d.kind === 'ic') {
    const supply = (dir) => d.pins.filter((p) => p.dir === dir).map((p) => `${p.name} ${p.n}`);
    Object.assign(info, { chip: d.chip, family: FAMILY[d.family] ?? d.family, package: `DIP-${d.dip}`, power: [...supply('vcc'), ...supply('gnd')].join(', ') });
    // (an AND-OR-INVERT, #4397: the NOR of its terms' ANDs)
    const aoi = (g) => { let k = 0; return `NOR(${g.terms.map((n) => `AND(${g.ins.slice(k, (k += n)).map(name).join(', ')})`).join(', ')})`; };
    // (a three-state buffer's: while its enables are at their active levels)
    const en = (g) => (g.en ? ` while ${g.en.map(([n, a]) => `${name(n)} = ${a}`).join(', ')}` : '');
    if (d.gates) info.logic = d.gates.map((g) => `${name(g.out)} = ${g.fn === 'aoi' ? aoi(g) : `${FN[g.fn] ?? g.fn.toUpperCase()}(${g.ins.map(name).join(', ')})`}${en(g)}`);
    // (a chip of switches, #9237: each one's two terminals, joined while its control pins are at their levels)
    if (d.contacts) info.logic = d.contacts.map((c) => `${name(c.a)} – ${name(c.b)} while ${c.on.map(([n, v]) => `${name(n)} = ${v}`).join(', ')}`);
    if (d.note) info.note = d.note;
    if (d.tpd) info.delay = d.tpd;
    if (d.oc || d.pins.some((p) => p.dir === 'oc')) info.openCollector = true;   // (a 7447's outputs, its flag not set)
    info.openInput = readInput(d.family, 'Z');
  }
  // (a module of the project, #6839: simulated by it)
  // (a schematic's palette block: its symbol, the module placed; a level of its composition, its own HDL, #7052)
  if (d.level) info.about = `A level of the ${d.level} symbol's composition: simulated by its own HDL, in Try it and in the circuit's HDL.`;
  else if (d.palette) info.about = `The palette's symbol ${d.palette.symbol}, the project's module ${d.module}${typeof d.fromModule === 'string' ? ` (${d.fromModule})` : ''}: simulated by it, in Try it and in the HDL.`;
  else if (d.fromModule) info.about = `The project's module ${d.module}${typeof d.fromModule === 'string' ? ` (${d.fromModule})` : ''}: simulated by it, in Try it and in the HDL.`;
  // (a device's own chip, #6840: its package's pins, its top's as its constraints place them, #8049; a microcontroller's, #7662, #7685: run as its board,
  // each pin its board's)
  else if (d.kind === 'chip') {
    const form = d.form === 'qfp' ? 'its pins on its four sides' : d.form === 'dip' ? 'its pins along its two long sides' : 'its ball grid seen from above';
    const b = d.board ? mcuBoard(d.board) : null, eg = b && d.pins.find((q) => q.as && q.as !== q.name);
    info.about = `The ${d.maker ? `${d.maker} ` : ''}${d.device} in its ${d.package} package (${d.packageName ? `${d.packageName}, ` : ''}${form}): ${b
      ? `it runs as the ${b.name} does, each of its pins that board's pin${eg ? ` (its ${eg.name} the ${b.name}'s ${eg.as})` : ''}; its supply's, its crystal's and its reset's pins are not simulated.`
      : 'a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it.'}`;
  }
  // (a project's KiCad part, #4280: its file, its symbol and its source; the library part it behaves as, or none)
  else if (d.kicad) {
    info.kicad = d.kicad;
    // (a part package, #6394: its package's id, revision and SHA-256; by its truth table, or drawn only)
    if (d.pkg) info.pkg = { ...d.pkg };
    info.about = d.pkg && PKG_ABOUT[d.pkg.behaviour] ? PKG_ABOUT[d.pkg.behaviour] : d.pkg && d.pkgBits?.length ? 'Drawn: its LEDs, displays, switches, buttons, texts and potentiometers work in Try it; it has no other logic.' : d.behaves ? `Behaves as the ${PARTS[d.behaves]?.kind === 'ic' ? d.behaves : PARTS[d.behaves]?.title ?? d.behaves} of the library (by its ${d.how}).` : d.kind === 'model' ? `Simulated by the project's module ${d.module}, in Try it and in the HDL.`
      : 'Drawn only: not simulated, its pins drive nothing.';
    // (why, #9236: core/kicad-drawn-why.js)
    const why = d.kind === 'drawn' && !d.pkg && drawnWhy(d.kicad);
    if (why) info.note = why;
  }
  // (a board's pins, #5215: a 3V3 its supply's; an FPGA board's its package pin)
  const role = (p) => (p.timing ? PIN_ROLES[p.timing] : p.unread ? PIN_ROLES.none : p.supply && p.volts === 3.3 ? PIN_ROLES.vcc33 : PIN_ROLES[p.dir] ?? p.dir);
  info.pins = d.pins.map((p) => ({ n: p.kicadN ?? p.n, name: p.name, role: role(p), ...(p.loc ? { loc: p.loc } : {}), ...(p.port ? { port: p.port } : {}), ...(p.kicadType ? { kicadType: p.kicadType } : {}) }));
  return info;
}

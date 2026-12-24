// Silinx - what each pin of a processor board can do (#5496): its GPIO, ADC and PWM, and the UARTs', SPIs' and I²Cs'
// signals it can take, beside its level and its connector (core/board-description.js). Read from the tables the bench's
// engines run by, each from its chip's documents (CHIPS), not told again here; what a chip's document gives a pin and
// the bench's run does not do is there with `run` false, so that nothing promises it. Loaded where it is read, not with
// the page: it brings the engines' tables. Isomorphic module.
//
//   boardFunctions('arduino-uno').pins.get('D9')
//     [{ kind: 'gpio', name: null, role: 'io', run: true }, { kind: 'pwm', name: 'OC1A', role: 'out', run: true }]
//
// kind: 'gpio', 'adc', 'pwm', 'uart', 'spi', 'i2c'; name: the module's (USART2) or its output's (OC1A, TIM3_CH1), null: any
// of the chip's, its program choosing the pin (an ESP32's matrix, a PIC24's PPS); role: a GPIO's and a chosen pin's 'io', or
// 'in' (an input only); 'in' an ADC's, 'out' a PWM's; a UART's tx, rx, cts, rts; an SPI's sck, mosi, miso, ss (as its
// master); an I²C's scl, sda.
import { mcuBoard } from './boards-mcu.js';
import { adcPins } from './bench-analog.js';
import { UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS } from './uno-r4-pins.js';
import { spiPinOf, i2cPinOf } from './bench-sim-rp2040-buses.js';
import { AVR_BOARDS, AVR_CHIPS } from './avr-chips.js';
import { stm32Map } from '../packages/silinx-cortexm/src/stm32-maps.js';
import { PSEL as RA4M1_PSEL } from '../packages/silinx-cortexm/src/ra4m1-maps.js';
import { uartSignal } from '../packages/silinx-cortexm/src/rp2350-io.js';
import { pwmSignal } from '../packages/silinx-cortexm/src/rp2350-pwm.js';
import { spiSignal } from '../packages/silinx-cortexm/src/rp2350-spi.js';
import { i2cSignal } from '../packages/silinx-cortexm/src/rp2350-i2c.js';
import { G2553_FUNCTIONS, FR2433_FUNCTIONS } from '../packages/silinx-msp430/src/ports.js';
import { RP_PINS } from '../packages/silinx-pic24/src/pps.js';
import { AN_PINS } from '../packages/silinx-pic24/src/adc.js';
import { PIC16F877A, PIC16F627A, PIC16F628A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630, PIC16F684 } from '../packages/silinx-pic24/src/pic16/device.js';

const fn = (kind, name, role, run = true) => ({ kind, name, role, run });
// (a pin its program gives any of the chip's buses, and, an output, a PWM)
const chosen = (role) => ['uart', 'spi', 'i2c'].map((k) => fn(k, null, role));

// the board's own buses, as its row has them (their SS the program's pin, none of the chip's: not here)
function rowBuses(b, pin) {
  const out = [];
  for (const [kind, buses] of [['uart', b.uarts], ['spi', b.spis], ['i2c', b.i2cs]]) for (const [name, pins] of Object.entries(buses)) {
    for (const [role, p] of Object.entries(pins)) if (p === pin && role !== 'ss') out.push(fn(kind, name, role));
  }
  return out;
}

// an Arduino's PWM pins: its chip's timers' compare outputs (core/avr-chips.js, which has the ATmega328P's as avr8js's: here
// as its data sheet has them), each on the board's pin its port pin is; an ATmega32U4's timer 4 its complements too (/OC4A).
// (The flow control of the ATmega32U4's USART1, its UCSR1D's CTSEN and RTSEN: its pins in no table here, so not said)
const M328P_OC = { 0: { A: 'PD6', B: 'PD5' }, 1: { A: 'PB1', B: 'PB2' }, 2: { A: 'PB3', B: 'PD3' } };
function avrOutputs(name) {
  const chip = AVR_CHIPS[name], out = [];
  for (const t of chip.timers) {
    const n = t.n ?? Number(/\d/.exec(t.config)[0]), pins = t.pins ?? (name === 'atmega328p' ? M328P_OC[n] : {});
    for (const x of 'ABC') if (pins[x]) out.push([`OC${n}${x}`, pins[x]]);
  }
  for (const [x, pair] of Object.entries(chip.timer4?.pins ?? {})) pair.forEach((p, k) => out.push([`${k ? '/' : ''}OC4${x}`, p]));
  return out;
}
const avr = (name) => {
  const outputs = avrOutputs(name);
  return (b, pin) => [...outputs.filter(([, p]) => p === AVR_BOARDS[b.id].pins[pin]).map(([oc]) => fn('pwm', oc, 'out')), ...rowBuses(b, pin)];
};

// a PIC24's: RP0-31 any PPS function, RPI32-43 inputs only; I2C1-3, OC4-6, MCCP1-3's outputs and UART5-6 on pins of their own
const PIC24_MCCP = [['RG6', 'RG7', 'RG15', 'RC1', 'RA6', 'RA7'], ['RG8', 'RG9', 'RC2', 'RC3', 'RG12', 'RG13'], ['RB5', 'RB4', 'RC4', 'RA0', 'RD12', 'RD13']];
const PIC24_OWN = { RD6: [fn('pwm', 'OC4', 'out'), fn('uart', 'UART5', 'rx')], RD7: [fn('pwm', 'OC5', 'out')], RF0: [fn('pwm', 'OC6', 'out')],
  RD1: [fn('uart', 'UART5', 'tx')], RB7: [fn('uart', 'UART6', 'tx')], RB12: [fn('uart', 'UART6', 'rx')],
  RA14: [fn('i2c', 'I2C1', 'scl')], RA15: [fn('i2c', 'I2C1', 'sda')], RA2: [fn('i2c', 'I2C2', 'scl')], RA3: [fn('i2c', 'I2C2', 'sda')],
  RE6: [fn('i2c', 'I2C3', 'scl')], RE7: [fn('i2c', 'I2C3', 'sda')] };
function pic24(b, pin) {
  const rp = RP_PINS.indexOf(pin), role = rp < 32 ? 'io' : 'in';
  return [...(rp < 0 ? [] : [...(rp < 32 ? [fn('pwm', null, 'out')] : []), fn('uart', null, role), fn('spi', null, role)]), 
    ...PIC24_MCCP.flatMap((pins, k) => (pins.includes(pin) ? [fn('pwm', `OCM${k + 1}${'ABCDEF'[pins.indexOf(pin)]}`, 'out')] : [])), ...(PIC24_OWN[pin] ?? [])];
}

// a dsPIC33EP512MU810's (DS70616G, the 100-pin TQFP's diagram): an RPn any PPS function, an RPIn inputs only; I2C2's own pins and both
// alternate ones (FPOR's ALTI2C1 and ALTI2C2), SPI2's own; the motor control PWM's, which its run leaves out
const DSPIC33_RP = ['RA9', 'RA10', 'RC15', 'RG2', 'RG3'];   // (those with neither)
const DSPIC33_RPO = ['RD0', 'RD1', 'RD2', 'RD3', 'RD4', 'RD5', 'RD6', 'RD7', 'RD15', 'RE0', 'RE2', 'RE4', 'RE5', 'RE7', 'RF0', 'RF1', 'RF2', 'RF3', 'RF4', 'RF5', 'RF8',
  'RF12', 'RF13', 'RG0', 'RG1', 'RG6', 'RG8', 'RG13', 'RG14', 'RG15'];
const DSPIC33_PWM = ['RE0', 'RE1', 'RE2', 'RE3', 'RE4', 'RE5', 'RE6', 'RE7', 'RC1', 'RC2', 'RC3', 'RC4'];
const DSPIC33_OWN = { RG6: [fn('spi', 'SPI2', 'sck')], RG7: [fn('spi', 'SPI2', 'miso')], RG8: [fn('spi', 'SPI2', 'mosi')],
  RF5: [fn('i2c', 'I2C2', 'scl')], RF4: [fn('i2c', 'I2C2', 'sda')], RA2: [fn('i2c', 'I2C2', 'scl')], RA3: [fn('i2c', 'I2C2', 'sda')],
  RD10: [fn('i2c', 'I2C1', 'scl')], RD9: [fn('i2c', 'I2C1', 'sda')] };
function dspic33(b, pin) {
  const out = DSPIC33_RPO.includes(pin), role = out ? 'io' : 'in', pwm = DSPIC33_PWM.indexOf(pin);
  return [...(DSPIC33_RP.includes(pin) ? [] : [...(out ? [fn('pwm', null, 'out')] : []), fn('uart', null, role), fn('spi', null, role)]),
    ...(pwm < 0 ? [] : [fn('pwm', `PWM${(pwm >> 1) + 1}${pwm & 1 ? 'H' : 'L'}`, 'out', false)]), ...(DSPIC33_OWN[pin] ?? [])];
}
const RB_AN = Array.from({ length: 16 }, (_, i) => `RB${i}`);
const DSPIC33_AN = [...RB_AN, 'RC1', 'RC2', 'RC3', 'RC4', 'RE8', 'RE9', 'RA6', 'RA7', ...Array.from({ length: 8 }, (_, i) => `RE${i}`)];

// a PIC16's: every function on a pin of its own, its engine's by its data sheet (the PIC16F877A's DS39582C, table 1-3; the
// PIC16F627A's, PIC16F628A's and PIC16F648A's DS40044G, table 3-2; the PIC16F88's DS30487D, table 1-2; the PIC16F819's and PIC16F818's DS39598F, table 1-2;
// the PIC12F675's and PIC12F629's DS41190G, the PIC16F676's and PIC16F630's DS40039F, the
// PIC16F684's DS41202F, tables 1-1): its CCP modules' PWM outputs, its USART and its MSSP, an I²C bus or an SPI one, which its
// run leaves out (the USART's synchronous mode, the Parallel Slave Port and the comparators: no kind here)
const F877A_SPI = { RC3: [fn('spi', 'SPI', 'sck', false)], RC4: [fn('spi', 'SPI', 'miso', false)], RC5: [fn('spi', 'SPI', 'mosi', false)], RA5: [fn('spi', 'SPI', 'ss', false)] };
// (the PIC16F88's SSP, not run; the PIC16F819's and PIC16F818's on the same pins)
const F88_SSP = { RB1: [fn('spi', 'SPI', 'miso', false), fn('i2c', 'I2C', 'sda', false)], RB2: [fn('spi', 'SPI', 'mosi', false)],
  RB4: [fn('spi', 'SPI', 'sck', false), fn('i2c', 'I2C', 'scl', false)], RB5: [fn('spi', 'SPI', 'ss', false)] };
// (the PIC16F684's CCP1 is its P1A; its other outputs, not run)
const F684_P1 = { RC4: [fn('pwm', 'P1B', 'out', false)], RC3: [fn('pwm', 'P1C', 'out', false)], RC2: [fn('pwm', 'P1D', 'out', false)] };
// (a CCP's `other` pin: its configuration word's choice)
const pic16 = (chip, own = {}) => (b, pin) => [...chip.ccps.filter((c) => c.pin === pin || c.other === pin).map((c) => fn('pwm', `CCP${c.n}`, 'out')), ...(own[pin] ?? []), ...rowBuses(b, pin)];

// a Pico's: its GPIO n's function table; the UARTs' flow control not run, nor the RP2040's CSn (the program's pin)
const RP_SPI = { RX: 'miso', CSn: 'ss', SCK: 'sck', TX: 'mosi' };
function rp2(pin, spi, i2c) {
  const n = Number(pin.slice(2)), u = uartSignal(n, 2), p = pwmSignal(n), flow = u.signal === 'CTS' || u.signal === 'RTS';
  return [fn('pwm', `PWM${p.slice}${p.channel}`, 'out'), fn('uart', `UART${u.uart}`, u.signal.toLowerCase(), !flow), spi(n), i2c(n)];
}
const rp2040 = (b, pin) => rp2(pin, (n) => { const s = spiPinOf(n); return fn('spi', `SPI${s.k}`, s.role === 'csn' ? 'ss' : s.role, s.role !== 'csn'); },
  (n) => { const s = i2cPinOf(n); return fn('i2c', `I2C${s.k}`, s.role); });
const rp2350 = (b, pin) => rp2(pin, (n) => { const s = spiSignal(n); return fn('spi', `SPI${s.spi}`, RP_SPI[s.signal]); },
  (n) => { const s = i2cSignal(n); return fn('i2c', `I2C${s.i2c}`, s.signal.toLowerCase()); });

// an ESP32's and a micro:bit's: any pin, by its program; an input only pin the inputs' alone
const matrix = (b, pin) => (b.inputOnly?.includes(pin) ? chosen('in').filter((f) => f.kind !== 'i2c') : [fn('pwm', null, 'out'), ...chosen('io')]);

// an ESP8266's (#10123): its one hardware SPI and its two UARTs on pins of their own (its data sheet's tables 4-3 and 4-6;
// UART0 swapped onto GPIO15 and GPIO13 too, section 4.6), its I²C and its PWM in software: I²C on any GPIO, PWM on any but
// GPIO1, GPIO3 and GPIO16 (MicroPython's port); its CS the program's pin, its flow control not run; its A0 its ADC's alone
const ESP8266_OWN = { GPIO1: [fn('uart', 'UART0', 'tx')], GPIO3: [fn('uart', 'UART0', 'rx')], GPIO2: [fn('uart', 'UART1', 'tx')],
  GPIO12: [fn('spi', 'SPI1', 'miso')], GPIO13: [fn('uart', 'UART0', 'rx'), fn('uart', 'UART0', 'cts', false), fn('spi', 'SPI1', 'mosi')],
  GPIO14: [fn('spi', 'SPI1', 'sck')], GPIO15: [fn('uart', 'UART0', 'tx'), fn('uart', 'UART0', 'rts', false), fn('spi', 'SPI1', 'ss', false)] };
const esp8266 = (b, pin) => (pin === 'A0' ? [] : [...(['GPIO1', 'GPIO3', 'GPIO16'].includes(pin) ? [] : [fn('pwm', null, 'out')]), ...(ESP8266_OWN[pin] ?? []), fn('i2c', null, 'io')]);

// an nRF52840's (#10124): any pin, by its program, but its UART's: MicroPython's board has it on two pins (its row's)
const nrf52840 = (b, pin) => [fn('pwm', null, 'out'), ...rowBuses(b, pin).filter((f) => f.kind === 'uart'), fn('uart', null, 'io', false), fn('spi', null, 'io'), fn('i2c', null, 'io')];

// an STM32's: its peripherals' signals on the pin, the F1's by the remaps its engine has too (I2C1's, SPI1's, USART1's)
const STM32_ROLE = { NSS: 'ss' };
const stm32 = (map) => (b, pin) => {
  const at = [];
  const all = (pins) => { for (const [per, signals] of Object.entries(pins)) for (const [s, ps] of Object.entries(signals)) if (ps.includes(pin)) at.push([per, s]); };
  if (map.af) at.push(...Object.values(map.af[pin] ?? {}));
  else { all(map.pins); all(Object.fromEntries(Object.entries(map.remaps).map(([per, [, pins]]) => [per, pins]))); }
  return at.map(([per, s]) => (/^TIM/.test(per) ? fn('pwm', `${per}_${s}`, 'out')
    : fn(/^US?ART/.test(per) ? 'uart' : per.slice(0, 3).toLowerCase(), per, STM32_ROLE[s] ?? s.toLowerCase())));
};

// an RA4M1's (an Arduino Uno R4's, #10124), on the port pin its board has at each header pin: its SCIs' TXD and RXD the
// engine's own table's; the rest its data sheet's pin list (R01DS0355EJ0110, section 1.7), none of it run yet: its ADC14's
// channels, its GPT's outputs, its RSPIs' signals and its IICs' (its AGTs' outputs, its SCIs' other modes and their flow
// control: not said)
const RA4M1_AN = { P000: 0, P001: 1, P002: 2, P014: 9, P100: 22, P101: 21, P102: 20, P103: 19 };
const RA4M1_GPT = { P100: '5B', P101: '5A', P102: '2B', P103: '2A', P104: '1B', P105: '1A', P106: '0B', P107: '0A', P109: '1A', P110: '1B',
  P111: '3A', P112: '3B', P301: '4B', P302: '4A', P303: '7B', P304: '7A', P410: '6B', P411: '6A' };
const RA4M1_BUS = { P100: ['SPI0 miso', 'IIC1 scl'], P101: ['SPI0 mosi', 'IIC1 sda'], P102: ['SPI0 sck'], P103: ['SPI0 ss'], P104: ['SPI0 ss'], P105: ['SPI0 ss'],
  P106: ['SPI0 ss'], P109: ['SPI1 mosi'], P110: ['SPI1 miso'], P111: ['SPI1 sck'], P112: ['SPI1 ss'], P301: ['SPI1 ss'], P302: ['SPI1 ss'], P410: ['SPI0 miso'], P411: ['SPI0 mosi'] };
const RA4M1_PINS = { 'uno-r4-minima': UNO_R4_MINIMA_PINS, 'uno-r4-wifi': UNO_R4_WIFI_PINS };
const ra4m1 = (b, pin) => {
  const p = RA4M1_PINS[b.id][pin];
  return [...(p in RA4M1_AN ? [fn('adc', `AN${String(RA4M1_AN[p]).padStart(3, '0')}`, 'in', false)] : []), ...(RA4M1_GPT[p] ? [fn('pwm', `GTIOC${RA4M1_GPT[p]}`, 'out', false)] : []),
    ...Object.values(RA4M1_PSEL[p] ?? {}).map(([sci, s]) => fn('uart', sci, s === 'TXD' ? 'tx' : 'rx')),
    ...(RA4M1_BUS[p] ?? []).map((x) => { const [bus, role] = x.split(' '); return fn(bus.startsWith('SPI') ? 'spi' : 'i2c', bus, role, false); })];
};

// a PIC32MX360F512L's (DS61143H, table 1-1): each peripheral on pins of its own; its output compares and its I²C modules, which its run
// leaves out; its UARTs' flow control and its SPIs' slave selects run
const PIC32_BUSES = { uart: { UART1: { rx: 'RF2', tx: 'RF3', cts: 'RD14', rts: 'RD15' }, UART2: { rx: 'RF4', tx: 'RF5', cts: 'RF12', rts: 'RF13' } },
  spi: { SPI1: { sck: 'RF6', miso: 'RF7', mosi: 'RF8', ss: 'RB2' }, SPI2: { sck: 'RG6', miso: 'RG7', mosi: 'RG8', ss: 'RG9' } },
  i2c: { I2C1: { scl: 'RG2', sda: 'RG3' }, I2C2: { scl: 'RA2', sda: 'RA3' } } };
function pic32(b, pin) {
  const oc = ['RD0', 'RD1', 'RD2', 'RD3', 'RD4'].indexOf(pin);
  return [...(oc < 0 ? [] : [fn('pwm', `OC${oc + 1}`, 'out', false)]),
    ...Object.entries(PIC32_BUSES).flatMap(([kind, all]) => Object.entries(all).flatMap(([name, pins]) => Object.entries(pins).filter(([, p]) => p === pin).map(([role]) => fn(kind, name, role, kind !== 'i2c'))))];
}

// an MSP430's: its ports' selections (a timer's TAx.1 and TAx.2; TAx.0 its period's, no PWM); the A modules' TXD and RXD
// their SPI's SIMO and SOMI too; the 4-pin SPI's STE not run. The G2553's P2.6 its TA0.1 with P2SEL alone (SLAS735J table 21)
const MSP_SIGNAL = { TXD: [['uart', 'tx'], ['spi', 'mosi']], RXD: [['uart', 'rx'], ['spi', 'miso']], CLK: [['spi', 'sck']], STE: [['spi', 'ss']],
  SIMO: [['spi', 'mosi']], SOMI: [['spi', 'miso']], SCL: [['i2c', 'scl']], SDA: [['i2c', 'sda']] };
const msp430 = (table) => (b, pin) => {
  if (table === G2553_FUNCTIONS && pin === 'P2_6') return [fn('pwm', 'TA0.1', 'out')];
  const at = Object.values(table[pin.replace('_', '.')] ?? {});
  return at.flatMap((s) => [...(/^TA\d\.[12]$/.test(s.out ?? '') ? [fn('pwm', s.out, 'out')] : []),
    ...(s.io?.split('/') ?? []).flatMap((io) => { const [, per, sig] = /^(UC[AB]\d)(.+)$/.exec(io); return MSP_SIGNAL[sig].map(([k, role]) => fn(k, per, role, sig !== 'STE')); })]);
};

// an STM32's modules its run leaves out: their registers read 0
const stm32Left = (map) => [...map.other.map((o) => o.name).filter((n) => /^(SPI|I2C|FMPI2C|ADC)\d/.test(n)), ...map.adcsLeft];

// each chip's, by its name in its board's row (`mcu`), never another's of its family: `source`, its documents and the module
// that has them; its pins' functions (`of`); its ADC's channels' pins (`an`, a PIC24's AN0-23, a PIC16F877A's AN0-7); whether an input only pin is
// its ADC's alone (`adcOnly`, a Nano's A6 and A7); whether it has no ADC (`noAdc`: a PIC16F628A's analog pins are its comparators'); the chip's modules the bench's run leaves out (`notRun`), whose pins no
// table here has
const F1 = stm32Map('f1'), F4 = stm32Map('f4'), F411 = stm32Map('f4', 'stm32f411ce'), F446 = stm32Map('f4', 'stm32f446re');
// (`run` is MicroPython's; what an ESP32-C3's program in C has not is its engine's to say, in its architecture's row)
const ESP32 = (chip) => ({ source: `MicroPython's esp32 port, its machine module's checks for the ${chip}: core/esp32-chips.js`, of: matrix });
const AVR = (name, sheet) => ({ source: `${AVR_CHIPS[name].name} data sheet${sheet}, alternate port functions: core/avr-chips.js; the buses: core/boards-mcu.js`, of: avr(name), adcOnly: true });
const F62XA = (chip) => ({ source: `${chip.name} data sheet (DS40044G), table 3-2: silinx-pic24's pic16/device.js`, of: pic16(chip), noAdc: true });
const F675 = (chip, sheet = 'DS41190G') => ({ source: `${chip.name} data sheet (${sheet}), table 1-1: silinx-pic24's pic16/device.js`, of: pic16(chip) });
const F819 = (chip) => ({ source: `${chip.name} data sheet (DS39598F), table 1-2: core/board-functions.js; its A/D converter's pins and its CCP's: silinx-pic24's pic16/device.js`, of: pic16(chip, F88_SSP), an: chip.analogPins });
const CHIPS = {
  ATmega328P: AVR('atmega328p', ''), ATmega2560: AVR('atmega2560', ' (DS40002211A)'), ATmega32U4: AVR('atmega32u4', ' (Atmel-7766J)'),
  PIC24FJ1024GB610: { source: 'PIC24FJ1024GB610 data sheet (DS30010074: the peripheral pin select, the A/D converter, OC4-6\'s, MCCP1-3\'s, UART5-6\'s and I2C1-3\'s own pins): silinx-pic24', of: pic24, an: AN_PINS },
  dsPIC33EP512MU810: { source: 'dsPIC33EP512MU810 data sheet (DS70616G), the 100-pin TQFP\'s diagram: core/board-functions.js', of: dspic33, an: DSPIC33_AN },
  PIC32MX360F512L: { source: 'PIC32MX360F512L data sheet (DS61143H), table 1-1: core/board-functions.js', of: pic32, an: RB_AN },
  PIC16F877A: { source: 'PIC16F877A data sheet (DS39582C), table 1-3: core/board-functions.js; its A/D converter\'s pins and its CCPs\': silinx-pic24\'s pic16/device.js', of: pic16(PIC16F877A, F877A_SPI), an: PIC16F877A.analogPins },
  PIC16F627A: F62XA(PIC16F627A), PIC16F628A: F62XA(PIC16F628A), PIC16F648A: F62XA(PIC16F648A),
  PIC16F88: { source: 'PIC16F88 data sheet (DS30487D), table 1-2: core/board-functions.js; its A/D converter\'s pins and its CCP\'s: silinx-pic24\'s pic16/device.js', of: pic16(PIC16F88, F88_SSP), an: PIC16F88.analogPins },
  PIC16F819: F819(PIC16F819), PIC16F818: F819(PIC16F818),
  PIC12F675: { ...F675(PIC12F675), an: PIC12F675.analogPins }, PIC12F629: { ...F675(PIC12F629), noAdc: true },
  PIC16F676: { ...F675(PIC16F676, 'DS40039F'), an: PIC16F676.analogPins }, PIC16F630: { ...F675(PIC16F630, 'DS40039F'), noAdc: true },
  PIC16F684: { source: 'PIC16F684 data sheet (DS41202F), table 1-1: core/board-functions.js; its A/D converter\'s pins and its CCP\'s: silinx-pic24\'s pic16/device.js', of: pic16(PIC16F684, F684_P1), an: PIC16F684.analogPins },
  RP2040: { source: 'RP2040 datasheet, GPIO functions: core/bench-sim-rp2040-buses.js', of: rp2040 },
  RP2350: { source: 'RP2350 datasheet, GPIO functions: silinx-cortexm\'s rp2350-io.js, rp2350-pwm.js', of: rp2350 },
  'ESP32-WROOM-32': ESP32('ESP32'), 'ESP32-C3-MINI-1': ESP32('ESP32-C3'), 'ESP32-S3-WROOM-1': ESP32('ESP32-S3'),
  'ESP32-C3': ESP32('ESP32-C3'), 'ESP32-S3': ESP32('ESP32-S3'),   // (the chips alone, a XIAO's)
  ESP8266EX: { source: 'ESP8266EX data sheet 7.1, tables 4-3, 4-4 and 4-6, and MicroPython\'s esp8266 port: core/esp8266-python.js', of: esp8266, adcOnly: true },
  nRF52840: { source: 'MicroPython\'s nrf port, its machine module\'s, for the nRF52840: core/esp32-python.js', of: nrf52840 },
  nRF52833: { source: 'MicroPython\'s micro:bit port, for the nRF52833: core/microbit-python.js, core/microbit-python-io.js', of: matrix },
  STM32F103C8: { source: 'STM32F103C8 data sheet, alternate functions, and RM0008: silinx-cortexm\'s stm32-maps.js', of: stm32(F1), notRun: stm32Left(F1) },
  STM32F401RE: { source: 'STM32F401RE data sheet, alternate functions, and RM0368: silinx-cortexm\'s stm32-maps.js', of: stm32(F4), notRun: stm32Left(F4) },
  STM32F411CE: { source: 'STM32F411CE data sheet, alternate functions, and RM0383: silinx-cortexm\'s stm32-maps.js', of: stm32(F411), notRun: stm32Left(F411) },
  STM32F446RE: { source: 'STM32F446RE data sheet, alternate functions, and RM0390: silinx-cortexm\'s stm32-maps.js', of: stm32(F446), notRun: stm32Left(F446) },
  RA4M1: { source: 'RA4M1 data sheet (R01DS0355EJ0110), section 1.7; its SCIs\' pins: silinx-cortexm\'s ra4m1-maps.js; the header\'s: core/uno-r4-pins.js', of: ra4m1 },
  MSP430G2553: { source: 'MSP430G2553 data sheet (SLAS735J), pin functions: silinx-msp430\'s ports.js', of: msp430(G2553_FUNCTIONS) },
  MSP430FR2433: { source: 'MSP430FR2433 data sheet (SLASE59F), pin functions: silinx-msp430\'s ports.js', of: msp430(FR2433_FUNCTIONS) },
};

/**
 * What a processor board's pins can do, or null (no such board; an FPGA's: its pins are its design's; a chip with no
 * table here: unknown, never another chip's): { source, pins: Map (pin -> its functions: above), notRun (the chip's
 * modules the run leaves out, by name: their pins not said) }. `b`: its row, the table's, or a node's with the chip in its
 * socket (core/bench-doc.js nodeMcuBoard).
 */
export function boardFunctions(id, b = mcuBoard(id)) {
  if (!b || !Object.hasOwn(CHIPS, b.mcu)) return null;
  const { source, of, an = [], adcOnly = false, noAdc = false, notRun = [] } = CHIPS[b.mcu], adc = new Set(noAdc ? [] : adcPins({ board: id, mcu: b.mcu }));
  const functions = (pin) => {
    const input = !!b.inputOnly?.includes(pin), channel = an.indexOf(pin);
    return [...(input && adcOnly ? [] : [fn('gpio', null, input ? 'in' : 'io')]),
      // (a PIC24's AN16-23: the bench carries no voltage to them, core/bench-sim-pic24.js)
      ...(adc.has(pin) || channel >= 0 ? [fn('adc', channel >= 0 ? `AN${channel}` : null, 'in', adc.has(pin))] : []), ...of(b, pin)];
  };
  return { source, pins: new Map(b.pins.map((p) => [p, functions(p)])), notRun: [...notRun] };
}

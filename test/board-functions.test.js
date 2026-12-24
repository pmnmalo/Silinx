// What each pin of a processor board can do (#5496, core/board-functions.js): every board's buses on pins that have them,
// its ADC's pins the bench's, the chips' functions against tables of their own (avr8js's timers, the engines' pins), and
// what a run does not do said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as avr8js from 'avr8js';
import { boardFunctions } from '../core/board-functions.js';
import { AVR_BOARDS, AVR_CHIPS } from '../core/avr-chips.js';
import { MCU_BOARDS } from '../core/boards-mcu.js';
import { UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS } from '../core/uno-r4-pins.js';
import { adcPins } from '../core/bench-analog.js';
import { OC_PINS, OCM_PINS } from '../packages/silinx-pic24/src/gb610.js';
import { PIC16F877A, PIC16F628A } from '../packages/silinx-pic24/src/pic16/device.js';

const ROLES = { gpio: ['io', 'in'], adc: ['in'], pwm: ['out'], uart: ['tx', 'rx', 'cts', 'rts', 'io', 'in'], spi: ['sck', 'mosi', 'miso', 'ss', 'io', 'in'], i2c: ['scl', 'sda', 'io'] };
const say = (f) => `${f.kind}${f.name ? ` ${f.name}` : ''} ${f.role}${f.run ? '' : ' (not run)'}`;
const of = (id, pin) => boardFunctions(id).pins.get(pin).map(say);
const pinsOf = (id, want) => [...boardFunctions(id).pins].filter(([, fs]) => fs.some(want)).map(([p]) => p);

test('#5496 every processor board: each pin of its row, each function once, of a kind and a role there is', () => {
  for (const b of MCU_BOARDS) {
    const d = boardFunctions(b.id);
    assert.deepEqual([...d.pins.keys()], b.pins, b.id);
    for (const [pin, list] of d.pins) {
      assert.ok(list.length, `${b.id} ${pin}`);
      for (const f of list) assert.ok(ROLES[f.kind]?.includes(f.role) && typeof f.run === 'boolean', `${b.id} ${pin} ${say(f)}`);
      assert.equal(new Set(list.map(say)).size, list.length, `${b.id} ${pin}: ${list.map(say)}`);
      const only = list.some((f) => f.role === 'in' && f.kind === 'gpio') || !list.some((f) => f.kind === 'gpio');
      assert.equal(only, !!b.inputOnly?.includes(pin), `${b.id} ${pin}`);
      if (only) assert.ok(!list.some((f) => f.role === 'io' || f.role === 'out'), `${b.id} ${pin}: an output`);
    }
  }
  assert.deepEqual([boardFunctions('basys2'), boardFunctions('nope')], [null, null]);
});

// (each chip as its source names it: the module's name less its maker's suffix, an ESP32-WROOM-32 an ESP32)
const chipName = (mcu) => mcu.replace(/-(WROOM|MINI)-\d+$/, '');
const names = (source, chip) => new RegExp(`(^|[^\\w-])${chip}(?![\\w-])`).test(source);

test('#5496 every processor board of the table has its own chip\'s functions, their source naming that chip and no other; an unknown chip none', () => {
  const chips = [...new Set(MCU_BOARDS.map((b) => chipName(b.mcu)))];
  for (const b of MCU_BOARDS) {
    const d = boardFunctions(b.id);
    assert.ok(d, `${b.id}: its ${b.mcu} has no functions in core/board-functions.js`);
    assert.deepEqual(chips.filter((c) => names(d.source, c)), [chipName(b.mcu)], `${b.id}: ${d.source}`);
    // (another chip of its family, with no table: nothing said, not this one's)
    assert.equal(boardFunctions(b.id, { ...b, mcu: `${b.mcu}X` }), null, b.id);
  }
  // two boards have the same functions on a pin of the same name only by the same chip, where the chips' documents differ
  const pwm = (id) => JSON.stringify([...boardFunctions(id).pins].map(([p, fs]) => [p, fs.filter((f) => f.kind === 'pwm').map((f) => f.name)]).filter(([, l]) => l.length));
  assert.equal(pwm('arduino-uno'), pwm('arduino-nano'));
  for (const family of [['arduino-uno', 'arduino-mega', 'arduino-leonardo'], ['nucleo-f401re', 'nucleo-f446re', 'blackpill', 'bluepill'], ['msp-exp430g2et', 'msp-exp430fr2433']]) {
    assert.equal(new Set(family.map(pwm)).size, family.length, `${family}`);
  }
});

test('#5496 a Mega 2560\'s and a Leonardo\'s PWM pins are their chips\', by the data sheets\' alternate functions and the boards\' pins', () => {
  const pwm = (id) => Object.fromEntries([...boardFunctions(id).pins].map(([p, fs]) => [p, fs.filter((f) => f.kind === 'pwm').map((f) => f.name).join(' ')]).filter(([, l]) => l));
  // (the outputs test/arduino-mega.test.js measures on the run, one by one)
  assert.deepEqual(pwm('arduino-mega'), { D2: 'OC3B', D3: 'OC3C', D4: 'OC0B', D5: 'OC3A', D6: 'OC4A', D7: 'OC4B', D8: 'OC4C', D9: 'OC2B', D10: 'OC2A', D11: 'OC1A', D12: 'OC1B', D13: 'OC0A OC1C', D44: 'OC5C', D45: 'OC5B', D46: 'OC5A' });
  // (timer 4's complements, /OC4x, too)
  assert.deepEqual(pwm('arduino-leonardo'), { D3: 'OC0B', D5: 'OC3A /OC4A', D6: 'OC4D', D9: 'OC1A /OC4B', D10: 'OC1B OC4B', D11: 'OC0A OC1C', D12: '/OC4D', D13: 'OC4A' });
});

test('#5496 an AVR board\'s chip is its engine\'s, and its buses in its row on the pins that chip has them on', () => {
  for (const b of MCU_BOARDS.filter((x) => x.arch === 'avr')) {
    const { chip, pins } = AVR_BOARDS[b.id], c = AVR_CHIPS[chip], at = (pin) => pins[pin];
    assert.equal(c.name, b.mcu, b.id);
    assert.deepEqual(Object.values(b.uarts).map((u) => [at(u.tx), at(u.rx)]), c.usarts.map((u) => [u.txd, u.rxd]), b.id);
    assert.deepEqual(Object.values(b.spis).map((s) => [at(s.sck), at(s.mosi), at(s.miso)]), [[c.spi.sck, c.spi.mosi, c.spi.miso]], b.id);
    assert.deepEqual(Object.values(b.i2cs).map((i) => [at(i.scl), at(i.sda)]), [[c.twi.scl, c.twi.sda]], b.id);
    assert.deepEqual(pinsOf(b.id, (f) => f.kind === 'adc').map(at).sort(), c.adc.pins.filter((p) => p && Object.values(pins).includes(p)).sort(), b.id);
  }
  assert.deepEqual([of('arduino-mega', 'D50'), of('arduino-mega', 'D13'), of('arduino-leonardo', 'D11'), of('arduino-leonardo', 'D2')],
    [['gpio io', 'spi SPI miso'], ['gpio io', 'pwm OC0A out', 'pwm OC1C out'], ['gpio io', 'pwm OC0A out', 'pwm OC1C out'], ['gpio io', 'i2c Wire sda']]);
});

test('#5496 each board\'s own UARTs, SPIs and I²Cs are functions of their pins, that a run does', () => {
  for (const b of MCU_BOARDS) {
    const { pins } = boardFunctions(b.id);
    for (const [kind, buses] of [['uart', b.uarts], ['spi', b.spis], ['i2c', b.i2cs]]) for (const [name, at] of Object.entries(buses)) {
      if (b.usbOnly?.includes(name)) continue;   // (an Uno R4 WiFi's SCI9, its USB's, on pins of no header, #10124)
      for (const [role, pin] of Object.entries(at)) {
        if (role === 'ss') continue;   // (the program's pin)
        assert.ok(pins.get(pin).some((f) => f.kind === kind && f.run && (f.role === role || (f.name === null && (f.role === 'io' || role === 'rx' || role === 'miso')))),
          `${b.id} ${name} ${role} ${pin}: ${pins.get(pin).map(say)}`);
      }
    }
  }
});

test('#5496 the ADC\'s pins a run reads are the bench\'s, but a PIC16F628A\'s, its comparators\' alone; a PIC24\'s AN16 to AN23 there and not run', () => {
  for (const b of MCU_BOARDS) assert.deepEqual(pinsOf(b.id, (f) => f.kind === 'adc' && f.run).sort(), b.mcu === 'PIC16F628A' ? [] : adcPins({ board: b.id }).sort(), b.id);
  const not = (id) => pinsOf(id, (f) => f.kind === 'adc' && !f.run);
  assert.deepEqual(not('explorer-1632').sort(), ['RA6', 'RA7', 'RC4', 'RE9', 'RG6', 'RG7', 'RG8', 'RG9']);
  // (an Uno R4's: its ADC14 not run yet, #10124; D4 and D5 on two of its channels too)
  assert.deepEqual([not('uno-r4-minima').sort(), not('uno-r4-wifi').sort()], [['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D4', 'D5'], ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D10', 'D13']]);
  for (const b of MCU_BOARDS) if (!['explorer-1632', 'uno-r4-minima', 'uno-r4-wifi'].includes(b.id)) assert.deepEqual(not(b.id), [], b.id);
});

test('#5496 the PWM pins: an Arduino\'s as avr8js\'s timers have them, a PIC24\'s fixed outputs as its engine has them', () => {
  const PORT = { [avr8js.portBConfig.PORT]: (n) => `D${8 + n}`, [avr8js.portDConfig.PORT]: (n) => `D${n}` }, want = {};
  for (const [k, c] of [avr8js.timer0Config, avr8js.timer1Config, avr8js.timer2Config].entries()) {
    want[PORT[c.compPortA](c.compPinA)] = `OC${k}A`;
    want[PORT[c.compPortB](c.compPinB)] = `OC${k}B`;
  }
  for (const id of ['arduino-uno', 'arduino-nano']) {
    const got = Object.fromEntries([...boardFunctions(id).pins].flatMap(([p, fs]) => fs.filter((f) => f.kind === 'pwm').map((f) => [p, f.name])));
    assert.deepEqual(got, want, id);
  }
  const fixed = (re) => Object.fromEntries([...boardFunctions('explorer-1632').pins].flatMap(([p, fs]) => fs.filter((f) => f.kind === 'pwm' && re.test(f.name ?? '')).map((f) => [f.name, p])));
  assert.deepEqual(fixed(/^OC\d$/), Object.fromEntries(OC_PINS.map((p, i) => [`OC${4 + i}`, p])));
  assert.deepEqual(fixed(/^OCM/), Object.fromEntries(OCM_PINS.flatMap((ps, k) => ps.map((p, i) => [`OCM${k + 1}${'ABCDEF'[i]}`, p]))));
  // (UART5's and UART6's, in its engine's text: a constant of its function)
  const text = fs.readFileSync(new URL('../packages/silinx-pic24/src/gb610.js', import.meta.url), 'utf8');
  assert.ok(text.includes("5: { tx: 'RD1', rx: 'RD6' }, 6: { tx: 'RB7', rx: 'RB12' }"));
  assert.deepEqual([of('explorer-1632', 'RD1'), of('explorer-1632', 'RD6')].map((l) => l.filter((x) => x.includes('UART5'))), [['uart UART5 tx'], ['uart UART5 rx']]);
});

test('#5496 a PICDEM 2 Plus\'s pins as its PIC16F877A\'s data sheet has them (DS39582C, table 1-3), its SPI not run', () => {
  const some = (kind) => Object.fromEntries([...boardFunctions('picdem2plus').pins].map(([p, fs]) => [p, fs.filter((f) => f.kind === kind).map((f) => `${f.name} ${f.role}${f.run ? '' : ' (not run)'}`).join(', ')]).filter(([, l]) => l));
  assert.deepEqual(some('adc'), { RA0: 'AN0 in', RA1: 'AN1 in', RA2: 'AN2 in', RA3: 'AN3 in', RA5: 'AN4 in', RE0: 'AN5 in', RE1: 'AN6 in', RE2: 'AN7 in' });
  assert.deepEqual(some('pwm'), { RC1: 'CCP2 out', RC2: 'CCP1 out' });
  assert.deepEqual(some('uart'), { RC6: 'UART tx', RC7: 'UART rx' });
  assert.deepEqual(some('i2c'), { RC3: 'I2C scl', RC4: 'I2C sda' });
  assert.deepEqual(some('spi'), { RA5: 'SPI ss (not run)', RC3: 'SPI sck (not run)', RC4: 'SPI miso (not run)', RC5: 'SPI mosi (not run)' });
  assert.deepEqual([of('picdem2plus', 'RA4'), of('picdem2plus', 'RB0')], [['gpio io'], ['gpio io']]);
});

test('#5496 a PICDEM 4\'s pins as its PIC16F628A\'s data sheet has them (DS40044G, table 3-2): RA5 an input only, no ADC (its analog pins its comparators\'), no SPI, no I²C; each board\'s buses on its engine\'s pins', () => {
  const all = Object.fromEntries([...boardFunctions('picdem4').pins].map(([p, fs]) => [p, fs.map(say).join(', ')]));
  const io = 'gpio io';
  assert.deepEqual(all, { RA0: io, RA1: io, RA2: io, RA3: io, RA4: io, RA5: 'gpio in', RA6: io, RA7: io,
    RB0: io, RB1: `${io}, uart UART rx`, RB2: `${io}, uart UART tx`, RB3: `${io}, pwm CCP1 out`, RB4: io, RB5: io, RB6: io, RB7: io });
  for (const [id, chip] of [['picdem2plus', PIC16F877A], ['picdem4', PIC16F628A]]) {
    const b = MCU_BOARDS.find((x) => x.id === id);
    assert.deepEqual([b.mcu, b.uarts.UART.tx, b.uarts.UART.rx, b.inputOnly?.join() ?? null], [chip.name, chip.usart.tx, chip.usart.rx, chip.inputOnly], id);
  }
});

test('#5496 the five small boards\' pins: an ESP8266\'s own SPI and UARTs, its A0; an nRF52840\'s UART on two pins; a XIAO\'s as its chip\'s DevKit', () => {
  // (ESP8266EX data sheet 7.1, tables 4-3 and 4-6)
  assert.deepEqual([of('d1-mini', 'GPIO13'), of('d1-mini', 'GPIO15'), of('d1-mini', 'GPIO2'), of('d1-mini', 'GPIO1'), of('d1-mini', 'GPIO16'), of('d1-mini', 'A0')], [
    ['gpio io', 'pwm out', 'uart UART0 rx', 'uart UART0 cts (not run)', 'spi SPI1 mosi', 'i2c io'], ['gpio io', 'pwm out', 'uart UART0 tx', 'uart UART0 rts (not run)', 'spi SPI1 ss (not run)', 'i2c io'],
    ['gpio io', 'pwm out', 'uart UART1 tx', 'i2c io'], ['gpio io', 'uart UART0 tx', 'i2c io'], ['gpio io', 'i2c io'], ['adc in']]);
  assert.deepEqual([...boardFunctions('nodemcu-v1').pins], [...boardFunctions('d1-mini').pins]);
  // (its PWM's pins and its UARTs' its engine's)
  const text = fs.readFileSync(new URL('../core/esp8266-python.js', import.meta.url), 'utf8');
  assert.ok(text.includes('if self._pin in (1, 3, 16) or self._pin in (9, 10):') && text.includes('if (t, r) not in ((1, 3), (15, 13)):') && text.includes('t, r = 2, -1'));
  assert.deepEqual([of('nano-33-ble', 'P35'), of('nano-33-ble', 'P4')], [['gpio io', 'pwm out', 'uart UART0 tx', 'uart io (not run)', 'spi io', 'i2c io'], ['gpio io', 'adc in', 'pwm out', 'uart io (not run)', 'spi io', 'i2c io']]);
  assert.deepEqual(pinsOf('nano-33-ble', (f) => f.kind === 'uart' && f.run), ['P35', 'P42']);
  for (const [xiao, kit] of [['xiao-esp32c3', 'esp32-c3-devkitm'], ['xiao-esp32s3', 'esp32-s3-devkitc']]) {
    const same = boardFunctions(kit).pins;
    for (const [pin, fs] of boardFunctions(xiao).pins) if (same.has(pin)) assert.deepEqual(fs, same.get(pin), `${xiao} ${pin}`);
  }
});

test('#10124 an Arduino Uno R4 Minima\'s pins as its RA4M1\'s data sheet has them (R01DS0355EJ0110, section 1.7), on the pins of Arduino\'s pinout: its GPIO and its UARTs run, the rest said not to', () => {
  const some = (kind) => Object.fromEntries([...boardFunctions('uno-r4-minima').pins].map(([p, fs]) => [p, fs.filter((f) => f.kind === kind).map((f) => `${f.name} ${f.role}${f.run ? '' : ' (not run)'}`).join(', ')]).filter(([, l]) => l));
  const off = (o) => Object.fromEntries(Object.entries(o).map(([p, l]) => [p, l.split(', ').map((x) => `${x} (not run)`).join(', ')]));
  assert.deepEqual(some('uart'), { D0: 'SCI2 rx', D1: 'SCI2 tx', D3: 'SCI0 rx', D5: 'SCI2 tx', D10: 'SCI2 tx', D11: 'SCI9 tx', D12: 'SCI9 rx', A4: 'SCI0 tx', A5: 'SCI0 rx' });
  assert.deepEqual(some('adc'), off({ D4: 'AN019 in', D5: 'AN020 in', A0: 'AN009 in', A1: 'AN000 in', A2: 'AN001 in', A3: 'AN002 in', A4: 'AN021 in', A5: 'AN022 in' }));
  assert.deepEqual(some('pwm'), off({ D0: 'GTIOC4B out', D1: 'GTIOC4A out', D2: 'GTIOC1A out', D3: 'GTIOC1B out', D4: 'GTIOC2A out', D5: 'GTIOC2B out', D6: 'GTIOC0B out', D7: 'GTIOC0A out',
    D8: 'GTIOC7A out', D9: 'GTIOC7B out', D10: 'GTIOC3B out', D11: 'GTIOC1A out', D12: 'GTIOC1B out', D13: 'GTIOC3A out', A4: 'GTIOC5A out', A5: 'GTIOC5B out' }));
  assert.deepEqual(some('spi'), off({ D0: 'SPI1 ss', D1: 'SPI1 ss', D2: 'SPI0 ss', D3: 'SPI0 ss', D4: 'SPI0 ss', D5: 'SPI0 sck', D6: 'SPI0 ss', D10: 'SPI1 ss', D11: 'SPI1 mosi', D12: 'SPI1 miso', D13: 'SPI1 sck', A4: 'SPI0 mosi', A5: 'SPI0 miso' }));
  assert.deepEqual(some('i2c'), off({ A4: 'IIC1 sda', A5: 'IIC1 scl' }));
  assert.ok([...boardFunctions('uno-r4-minima').pins.values()].every((fs) => fs[0].kind === 'gpio' && fs[0].role === 'io' && fs[0].run));
  assert.deepEqual(boardFunctions('uno-r4-minima').notRun, []);
});

test('#10124 an Arduino Uno R4 WiFi\'s pins: the same RA4M1 on its own header (its schematic, the ABX00087\'s), a port pin at another header pin than the Minima\'s doing the same there; its SPI on P410 and P411', () => {
  const at = (id, pins) => Object.fromEntries(Object.entries(pins).map(([d, p]) => [p, boardFunctions(id).pins.get(d)]));
  const minima = at('uno-r4-minima', UNO_R4_MINIMA_PINS), wifi = at('uno-r4-wifi', UNO_R4_WIFI_PINS);
  for (const [p, fs] of Object.entries(wifi)) if (minima[p]) assert.deepEqual(fs, minima[p], p);
  assert.deepEqual(Object.keys(wifi).filter((p) => !minima[p]).sort(), ['P410', 'P411']);
  const said = (d) => boardFunctions('uno-r4-wifi').pins.get(d).map((f) => `${f.kind} ${f.name} ${f.role}${f.run ? '' : ' (not run)'}`).slice(1);
  assert.deepEqual([said('D11'), said('D12')], [['pwm GTIOC6A out (not run)', 'uart SCI0 tx', 'spi SPI0 mosi (not run)'], ['pwm GTIOC6B out (not run)', 'uart SCI0 rx', 'spi SPI0 miso (not run)']]);
  assert.deepEqual(['D0', 'D1'].map((d) => said(d).filter((x) => /^uart/.test(x))), [['uart SCI2 rx'], ['uart SCI2 tx']]);
  assert.deepEqual(boardFunctions('uno-r4-wifi').notRun, []);
});

test('#5496 pins as their chips\' documents have them, and what a run does not do said', () => {
  assert.deepEqual(of('arduino-uno', 'D11'), ['gpio io', 'pwm OC2A out', 'spi SPI mosi']);
  assert.deepEqual(of('arduino-nano', 'A6'), ['adc in']);
  assert.deepEqual(of('pico', 'GP2'), ['gpio io', 'pwm PWM1A out', 'uart UART0 cts (not run)', 'spi SPI0 sck', 'i2c I2C1 sda']);
  assert.deepEqual([of('pico', 'GP17')[3], of('pico2', 'GP17')[3]], ['spi SPI0 ss (not run)', 'spi SPI0 ss']);
  assert.deepEqual(of('esp32-devkitc', 'GPIO34'), ['gpio in', 'adc in', 'uart in', 'spi in']);
  assert.deepEqual(of('nucleo-f401re', 'PA2'), ['gpio io', 'adc in', 'pwm TIM2_CH3 out', 'pwm TIM5_CH3 out', 'pwm TIM9_CH1 out', 'uart USART2 tx']);
  // (the F411's USART1 on PA15 and PB3, not the F401's; the F446's UART4, TIM8 and TIM12, its USART6 not on PA11)
  assert.deepEqual([of('blackpill', 'PA15').slice(-1), of('blackpill', 'PB3').slice(-1), of('nucleo-f401re', 'PA15').slice(-1)], [['uart USART1 tx'], ['uart USART1 rx'], ['spi SPI1 ss']]);
  assert.deepEqual(of('nucleo-f446re', 'PA0'), ['gpio io', 'adc in', 'pwm TIM2_CH1 out', 'pwm TIM5_CH1 out', 'uart UART4 tx']);
  assert.deepEqual(of('nucleo-f446re', 'PC6'), ['gpio io', 'pwm TIM3_CH1 out', 'pwm TIM8_CH1 out', 'uart USART6 tx']);
  assert.deepEqual([of('nucleo-f446re', 'PB14'), of('nucleo-f401re', 'PB14')], [['gpio io', 'pwm TIM12_CH1 out'], ['gpio io']]);
  assert.deepEqual(['nucleo-f446re', 'nucleo-f401re', 'blackpill'].map((b) => of(b, 'PA11').filter((x) => /^uart/.test(x))), [[], ['uart USART6 tx'], ['uart USART6 tx']]);
  assert.deepEqual([boardFunctions('blackpill').notRun, boardFunctions('nucleo-f446re').notRun], [['SPI2', 'SPI3', 'I2C2', 'I2C3', 'SPI4', 'SPI5'], ['SPI2', 'SPI3', 'I2C2', 'I2C3', 'SPI4', 'FMPI2C1', 'ADC2', 'ADC3']]);
  assert.deepEqual(of('bluepill', 'PB6').sort(), ['gpio io', 'i2c I2C1 scl', 'pwm TIM4_CH1 out', 'uart USART1 tx']);
  assert.deepEqual(of('msp-exp430g2et', 'P1_4'), ['gpio io', 'adc in', 'spi UCA0 sck', 'spi UCB0 ss (not run)']);
  assert.deepEqual(of('msp-exp430g2et', 'P2_6'), ['gpio io', 'pwm TA0.1 out']);
  assert.deepEqual([boardFunctions('nucleo-f401re').notRun, boardFunctions('bluepill').notRun, boardFunctions('pico').notRun], [['SPI2', 'SPI3', 'I2C2', 'I2C3', 'SPI4'], ['SPI2', 'I2C2', 'ADC2'], []]);
});

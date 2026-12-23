// The AVR chips and boards the bench's engine runs (#10121, core/avr-chips.js): the ATmega328P's description against
// avr-libc's own names (core/avr-m328p.js, made from its header) and avr8js's configurations; each board's pins against
// its description (core/bench-doc.js: its header, its Serial, SPI and Wire); the node made from them: its memories, its
// pins, its USART's pins (core/bench-sim-avr-usart.js); a board whose chip is not described refused.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { AVR_CHIPS, AVR_BOARDS, avrBoard, portPin } from '../core/avr-chips.js';
import { MEMORY, VECTORS, REGISTERS } from '../core/avr-m328p.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { AvrNode, avrPin, loadAvr8js, CYCLE_PS } from '../core/bench-sim-avr.js';
import { AvrUsart } from '../core/bench-sim-avr-usart.js';
import { avrAssemble } from '../core/avr-asm.js';

let lib;
before(async () => { lib = await loadAvr8js(); });
const node = (text, o = {}) => {
  const r = avrAssemble(text);
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []]);
  return new AvrNode({ ...o, firmware: { name: 'x.hex', program: r.words } });
};

test('#10121 the ATmega328P: its memories, its vectors and its registers as avr-libc names them', () => {
  const c = AVR_CHIPS.atmega328p;
  assert.deepEqual([c.flash - 1, c.ramStart + c.ram - 1, c.eeprom - 1], [MEMORY.FLASHEND, MEMORY.RAMEND, MEMORY.E2END]);
  assert.deepEqual([c.wdt, ...c.extInts.map(i => i.vector)], [VECTORS.WDTaddr, VECTORS.INT0addr, VECTORS.INT1addr]);
  const io = a => a - 0x20, L = name => lib[name];
  assert.deepEqual(c.ports.map(k => io(L(`port${k}Config`).PORT)), c.ports.map(k => REGISTERS[`PORT${k}`]));
  // (a timer's vectors, a USART's, the SPI's, the TWI's and the ADC's: avr8js's configurations')
  c.timers.forEach((t, n) => assert.deepEqual([L(t.config).compAInterrupt, L(t.config).ovfInterrupt, L(t.config).captureInterrupt > 0],
    [VECTORS[`TIMER${n}_COMPAaddr`], VECTORS[`TIMER${n}_OVFaddr`], !!t.icp], `timer ${n}`));
  assert.deepEqual([L(c.usarts[0].config).rxCompleteInterrupt, L(c.spi.config).spiInterrupt, L(c.twi.config).twiInterrupt, L(c.adc.config).adcInterrupt],
    [VECTORS.USART_RXaddr, VECTORS.SPI_STCaddr, VECTORS.TWIaddr, VECTORS.ADCaddr]);
  assert.equal(c.adc.pins.length, L(c.adc.config).numChannels);
});

test('#10121 each AVR board: its chip its description\'s, its pins its header\'s, its Serial, SPI and Wire the chip\'s own pins', () => {
  const boards = MCU_BOARDS.filter(b => b.arch === 'avr');
  assert.deepEqual(boards.map(b => b.id).sort(), Object.keys(AVR_BOARDS).sort(), 'every AVR board of the bench, no other');
  for (const b of boards) {
    const a = avrBoard(b.id), { chip, nameOf } = a;
    assert.equal(chip.name, b.mcu, b.id);
    assert.deepEqual(Object.keys(AVR_BOARDS[b.id].pins), b.pins, `${b.id}: its pins`);
    assert.deepEqual(b.pins.filter(p => !a.at.has(p)), b.inputOnly ?? [], `${b.id}: its pins with no port`);
    for (const { port } of a.at.values()) assert.ok(chip.ports.includes(port), `${b.id}: port ${port}`);
    assert.deepEqual(Object.values(b.uarts), chip.usarts.map(u => ({ tx: nameOf(u.txd), rx: nameOf(u.rxd) })), `${b.id}: its Serial`);
    const { sck, mosi, miso } = b.spis.SPI;
    assert.deepEqual([sck, mosi, miso], [chip.spi.sck, chip.spi.mosi, chip.spi.miso].map(nameOf), `${b.id}: its SPI`);
    assert.deepEqual(b.i2cs.Wire, { scl: nameOf(chip.twi.scl), sda: nameOf(chip.twi.sda) }, `${b.id}: its Wire`);
  }
});

test('#10121 a pin\'s name: a port\'s, an ADC channel with no port, none', () => {
  assert.deepEqual([portPin('PB5'), portPin('PL7'), portPin('ADC6'), portPin('PB8'), portPin(undefined)], [{ port: 'B', bit: 5 }, { port: 'L', bit: 7 }, null, null, null]);
  assert.deepEqual([avrPin('d13'), avrPin('A6'), avrPin('A6', 'arduino-nano'), avrPin('A5', 'arduino-nano'), avrPin('D13', 'pico')], [{ port: 'B', bit: 5 }, null, null, { port: 'C', bit: 5 }, null]);
  assert.deepEqual([avrBoard('arduino-uno').nameOf('PC5'), avrBoard('arduino-uno').nameOf('ADC6'), avrBoard('arduino-nano').nameOf('ADC6'), avrBoard('arduino-uno').nameOf('PB6')], ['A5', null, 'A6', null]);
  assert.deepEqual([avrBoard('constructor'), avrBoard('explorer-1632'), avrBoard(undefined)], [null, null, null]);
});

test('#10121 the node: its chip\'s memories and pins; a board of another kind refused', () => {
  const n = node('rjmp 0'), chip = AVR_CHIPS.atmega328p;
  assert.equal(n.chip, chip);
  assert.deepEqual([n.cpu.progMem.length, n.cpu.data.length, n.eepromMemory.memory.length], [16384, 0x900, 1024]);
  assert.deepEqual([n.pins.length, node('rjmp 0', { board: 'arduino-nano' }).pins.length, node('rjmp 0', { board: 'arduino-nano' }).inputs.slice(-2)], [20, 20, ['~A6', '~A7']]);
  for (const board of ['explorer-1632', 'none']) assert.throws(() => node('rjmp 0', { board }), { message: `no microcontroller board '${board}'` });
  assert.throws(() => n.value('A6'), { message: 'no pin \'A6\'' });
});

test('#10121 a return address read from the stack, its bytes as the chip pushes them', () => {
  // (rcall at word 5: its return address word 6)
  const n = node(`ldi r16, high(RAMEND)\n out SPH, r16\n ldi r16, low(RAMEND)\n out SPL, r16\n nop\n rcall f\n stop: rjmp stop\n f: rjmp f`);
  n.advanceTo(20 * CYCLE_PS);
  assert.equal(n.returnAt(n.registers().SP), 6);
});

test('#10121 the USART as pins of any names: its frame out, a byte in; its receiver off, nothing', () => {
  const n = node(`ldi r16, 0x18\n sts UCSR0B, r16\n ldi r16, 0x55\n sts UDR0, r16\n stop: rjmp stop`);
  const u = n.usarts[0];
  assert.ok(u instanceof AvrUsart);
  assert.deepEqual([u.txd, u.rxd, u.frame()], ['D1', 'D0', { bits: 8, parity: 'N', stop: 1 }]);
  // (UBRR 0: a bit is 16 cycles; 0x55 sent least significant bit first, so the line changes at every bit, 10 times)
  const tx = n.advanceTo(400 * CYCLE_PS).filter(c => c.pin === 'D1');
  assert.deepEqual(tx.slice(1).map(c => c.value), [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  assert.ok(tx.slice(2).every((c, i) => c.t - tx[i + 1].t === 16 * CYCLE_PS));
  assert.deepEqual([u.drives('D1'), u.drives('D0'), n.value('D1')], [true, false, 1]);
  // 0xF0 in on D0: its start and four zeros, then ones
  n.setPin('D0', 1); n.setPin('D0', 0);
  n.advanceTo((400 + 16 * 5) * CYCLE_PS); n.setPin('D0', 1);
  n.advanceTo(700 * CYCLE_PS);
  assert.deepEqual([n.cpu.data[0xc0] & 0x80, n.cpu.readData(0xc6), n.messages()], [0x80, 0xf0, []]);
  n.cpu.writeData(0xc1, 0x08);   // (RXEN0 off)
  n.setPin('D0', 0);
  assert.equal(u.busy, false);
});

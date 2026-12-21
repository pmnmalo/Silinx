// a System's AVR node (core/bench-sim-avr.js, #4698): an Arduino Uno's ATmega328P run by avr8js from a
// given .hex / .elf. The reference program (test/avr-asm.mjs echoProgram) against avr8js run alone (its USART's bytes
// and their times, its port B's writes); D0's frames received, D2 copied on D7, a pin's levels; a framing error and a
// wrong baud; a firmware in error; an AVR and the `uart` example's FPGA exchanging bytes in one system, the same at
// every run, no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CPU, avrInstruction, AVRIOPort, AVRUSART, AVRTimer, portBConfig, portDConfig, usart0Config, timer0Config } from 'avr8js';
import { AvrNode, CYCLE_PS, AVR_HZ, avrPin, loadAvr8js } from '../core/bench-sim-avr.js';
import { SystemSim } from '../core/bench-sim.js';
import { UartDecoder, uartFrames } from '../core/uart.js';
import { avrElf, echoProgram, intelHex } from './avr-asm.mjs';
import { bytesOf, uartNode } from './system-sim-lib.mjs';
import { decodeUart } from '../core/bench-decode.js';

await loadAvr8js();   // (avr8js, before an AvrNode is made: core/bench-sim-avr.js, #4701)

const BIT = 1664 * CYCLE_PS;   // 9600 baud: UBRR 103, 16 cycles a bit
const hexNode = (o = {}) => new AvrNode({ firmware: { name: 'fw/echo.hex', data: intelHex(echoProgram(o)) } });

// the node's D1 decoded, its frames' starts (ps), and every other pin's changes
function runNode(node, until, feed = () => {}) {
  const dec = new UartDecoder(BIT), starts = [], pins = [];
  let level = 1, busy = -Infinity;
  dec.feed([0, 1]);
  const take = (ch) => {
    for (const c of ch) {
      if (c.pin !== 'D1') { pins.push([c.pin, c.t, c.value]); continue; }
      if (level === 1 && c.value === 0 && c.t >= busy) { starts.push(c.t); busy = c.t + 9.5 * BIT; }
      level = c.value;
      dec.feed([c.t, c.value]);
    }
  };
  feed(node, take);
  take(node.advanceTo(until));
  dec.flush(until);
  return { bytes: dec.bytes(), starts, pins };
}

test('the reference program against avr8js run alone: its bytes at its USART\'s times, its port B\'s writes', () => {
  // avr8js alone: the bytes written to UDR0 and their cycles, port B's values and their cycles
  const cpu = new CPU(echoProgram(), 2048), usart = new AVRUSART(cpu, usart0Config, AVR_HZ);
  const portB = new AVRIOPort(cpu, portBConfig);
  new AVRIOPort(cpu, portDConfig); new AVRTimer(cpu, timer0Config);
  const sent = [], portBs = [];
  usart.onByteTransmit = (b) => sent.push([b, cpu.cycles]);
  portB.addListener((v) => portBs.push([v, cpu.cycles]));
  while (cpu.cycles < 4e9 / CYCLE_PS) { avrInstruction(cpu); cpu.tick(); }
  assert.deepEqual(sent.map(([b]) => b), [72, 105], 'H, i');
  // the node: the same bytes, each frame starting when the program wrote it (the second after the first's 10 bits)
  const { bytes, starts, pins } = runNode(hexNode(), 4e9);
  assert.deepEqual(bytes, [{ byte: 72, error: false }, { byte: 105, error: false }]);
  assert.deepEqual(starts, [sent[0][1] * CYCLE_PS, Math.max(sent[1][1] * CYCLE_PS, sent[0][1] * CYCLE_PS + 10 * BIT)]);
  assert.equal(starts[0], sent[0][1] * CYCLE_PS);
  // port B's writes (DDRB: D8..D13 outputs at 0)
  const at = portBs[0][1] * CYCLE_PS;
  assert.deepEqual(pins.filter(([p]) => /^D(8|9|1[0-3])$/.test(p)), ['D8', 'D9', 'D10', 'D11', 'D12', 'D13'].map((p) => [p, at, 0]));
  // the ELF: the same run
  const elf = runNode(new AvrNode({ firmware: { name: 'fw/echo.elf', data: avrElf(echoProgram()) } }), 4e9);
  assert.deepEqual(elf, { bytes, starts, pins });
  // its program's words given: the same run
  assert.deepEqual(runNode(new AvrNode({ firmware: { program: echoProgram() } }), 4e9), { bytes, starts, pins });
});

test('D0\'s frames received at the USART\'s baud: each byte on port B and sent back plus one; a wrong baud, garbage', () => {
  const sendOn = (bytes, from, bit = BIT) => (n, take) => {
    take(n.advanceTo(from));
    for (const s of uartFrames(bytes, bit)) { take(n.advanceTo(from + s.dt)); n.setPin('D0', s.level); }
  };
  const n = hexNode();
  n.setPin('D0', 1);
  const r = runNode(n, 9e9, sendOn([0x41, 0x2a], 3e9));
  assert.deepEqual(r.bytes.map((b) => b.byte), [72, 105, 0x42, 0x2b]);
  assert.equal(r.bytes.some((b) => b.error), false);
  assert.deepEqual(['D8', 'D9', 'D10', 'D11', 'D12', 'D13'].map((p) => n.value(p)), [0, 1, 0, 1, 0, 1], '0x2a on D8..D13');
  assert.deepEqual(n.messages(), [], 'no warnings');
  // at 19200 baud the node, at 9600, receives garbage, as a real board
  const w = hexNode();
  w.setPin('D0', 1);
  const g = runNode(w, 9e9, sendOn([0x41], 3e9, BIT / 2));
  assert.notDeepEqual(g.bytes.slice(2).map((b) => b.byte), [0x42]);
});

test('a framing error, a byte not read: their warnings', () => {
  const n = hexNode();
  n.setPin('D0', 1);
  n.advanceTo(3e9);
  for (const [i, v] of [0, 1, 0, 0, 0, 0, 0, 1, 0, 0].entries()) { n.advanceTo(3e9 + i * BIT); n.setPin('D0', v); }   // (its stop bit at 0)
  n.advanceTo(3e9 + 12 * BIT);
  n.setPin('D0', 1);
  n.advanceTo(5e9);
  assert.deepEqual(n.messages().map((m) => [m.kind, m.text]), [['warning', 'D0 (RX): a framing error (no stop bit) at 9615 baud']]);   // (16 MHz / (16 × 104): UBRR 103's rate)
  // a program that never reads UDR0: the second byte loses the first
  const deaf = new AvrNode({ firmware: { program: Uint16Array.from([...echoProgram().slice(0, 18), 0xcfff]) } });   // (the USART and the ports set, then rjmp to itself)
  deaf.setPin('D0', 1);
  runNode(deaf, 9e9, (x, take) => { take(x.advanceTo(1e9)); for (const s of uartFrames([1, 2], BIT)) { take(x.advanceTo(1e9 + s.dt)); x.setPin('D0', s.level); } });
  assert.deepEqual(deaf.messages().map((m) => m.text), ['D0 (RX): a byte lost (the one before it not read)']);
});

test('#6263 D0\'s parity checked: UPE0 set with a byte of the wrong parity, said, cleared with one of the right; D1\'s frames sent with its parity', () => {
  const n = hexNode();
  n.setPin('D0', 1);
  n.advanceTo(3e9);
  // (the program's USART set to 8E1, its UCSR0C's UPM01, after its own set-up)
  n.cpu.data[usart0Config.UCSRC] |= 0x20;
  const out = [0, 1];
  const send = (from, byte, wrong) => {
    const data = Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), even = data.reduce((a, x) => a ^ x, 0);
    for (const [i, v] of [0, ...data, wrong ? 1 - even : even, 1].entries()) { for (const c of n.advanceTo(from + i * BIT)) if (c.pin === 'D1') out.push(c.t, c.value); n.setPin('D0', v); }
  };
  const upe = () => n.cpu.data[usart0Config.UCSRA] & 0x04;
  send(3e9, 0x41, false);
  for (const c of n.advanceTo(5e9)) if (c.pin === 'D1') out.push(c.t, c.value);
  assert.deepEqual([upe(), n.messages()], [0, []]);
  send(5e9, 0x43, true);   // (three ones, its parity bit 0: odd)
  for (const c of n.advanceTo(7e9)) if (c.pin === 'D1') out.push(c.t, c.value);
  assert.equal(upe(), 0x04);
  assert.deepEqual(n.messages().map((m) => [m.kind, m.text]), [['warning', 'D0 (RX): a parity error (even parity) at 9615 baud: 0x43 received']]);
  send(7e9, 0x07, false);
  for (const c of n.advanceTo(11e9)) if (c.pin === 'D1') out.push(c.t, c.value);
  assert.deepEqual([upe(), n.messages()], [0, []]);
  // (each byte echoed plus one in 8E1, its parity right: the decoder finds no error)
  const got = decodeUart(out, { baud: 9615, frame: '8E1', now: 11e9 }).filter((b) => b.t > 3e9);
  assert.deepEqual(got.map((b) => [b.byte, b.error]), [[0x42, null], [0x44, null], [0x08, null]]);
});

test('the pins: the board\'s, each an input and an output (its ADC\'s voltage pins inputs too, #9268); a pull-up, a floating input, an input copied', () => {
  const n = hexNode();
  assert.deepEqual(n.outputs, ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5']);
  assert.deepEqual(n.inputs, [...n.outputs, '~A0', '~A1', '~A2', '~A3', '~A4', '~A5']);
  assert.deepEqual(new AvrNode({ board: 'arduino-nano', firmware: { program: echoProgram() } }).outputs, n.outputs, 'the Nano\'s A6, A7: analog inputs only');
  assert.deepEqual([avrPin('D7'), avrPin('d8'), avrPin('A5'), avrPin('D14'), avrPin('A6'), avrPin('x')], [{ port: 'D', bit: 7 }, { port: 'B', bit: 0 }, { port: 'C', bit: 5 }, null, null, null]);
  assert.equal(n.value('D2'), null, 'an input floating before the program sets its pull-up');
  assert.equal(n.value('D1'), null, 'D1 floating before the USART is enabled');
  n.advanceTo(0.7e6);
  assert.equal(n.value('D1'), 1, 'the USART\'s TX idle once enabled (its 12th cycle)');
  n.advanceTo(2e6);
  assert.equal(n.value('D2'), 1, 'its pull-up');
  n.advanceTo(3e9);   // ('Hi' sent: the program's loop)
  assert.equal(n.value('D7'), 1, 'D2 floating: its pull-up, 1, copied on D7');
  n.setPin('D2', 0); n.advanceTo(3.001e9);
  assert.equal(n.value('D7'), 0, 'D2 low: D7 low');
  assert.equal(n.value('D2'), 1, 'D2\'s value: its pull-up (what the AVR drives), not the other end\'s');
  n.setPin('D2', 1); n.advanceTo(3.002e9);
  assert.equal(n.value('D7'), 1);
  n.setPin('D2', null); n.advanceTo(3.003e9);
  assert.equal(n.value('D7'), 1, 'floating again: its pull-up');
  assert.equal(n.value('A0'), null);
  n.setPin('A0', 1);
  assert.equal(n.value('A0'), 1, 'an input: the value set');
  assert.throws(() => n.setPin('D14', 1), /'D14' is not a pin of the Arduino Uno/);
  assert.throws(() => n.value('B3'), /no pin 'B3'/);
  assert.throws(() => n.advanceTo(1e6), /the node is at 3003000000 ps, not back at 1000000/);
  assert.throws(() => new AvrNode({ board: 'esp32', firmware: { program: echoProgram() } }), /no microcontroller board 'esp32'/);
  let fired = null;
  n.at(4e9, (x) => { fired = x.now; });
  assert.equal(n.nextEventTime(), 4e9);
  n.advanceTo(5e9);
  assert.equal(fired, 4e9);
  assert.equal(n.nextEventTime(), Infinity);
});

test('a firmware in error: the node stops at once, its message the console\'s', () => {
  const n = new AvrNode({ firmware: { name: 'fw/sketch.bin', data: 'x' } });
  assert.equal(n.finished, 'error');
  assert.deepEqual(n.messages(), [{ kind: 'error', time: 0, text: 'fw/sketch.bin: a firmware is a .hex or an .elf' }]);
  assert.deepEqual(n.advanceTo(1e9), []);
  const sys = new SystemSim();
  sys.addNode('uno', new AvrNode({ firmware: { name: 'fw/echo.hex', data: ':00000001FF\n' } }));
  assert.deepEqual(sys.run(1e9).finished, { node: 'uno', why: 'error' });
  assert.deepEqual(sys.messages('error'), ['uno: fw/echo.hex: no program in it (no data record)']);
});

test('an AVR and the uart example\'s FPGA by UART: each byte echoed and answered plus one, the same at every run, no warnings', async () => {
  const run = async () => {
    const sys = new SystemSim();
    sys.addNode('uno', hexNode());
    sys.addNode('fpga', await uartNode('compiled', { hz: 50e6, baud: 9600 }));
    // (a fixed latency, the default of docs/SPECIFICATION.md: exact at every quantum)
    sys.link({ name: 'tx', from: 'uno.D1', to: 'fpga.rx', kind: 'uart', baud: 9600, latency: 1e6 });
    sys.link({ name: 'rx', from: 'fpga.tx', to: 'uno.D0', kind: 'uart', baud: 9600, latency: 1e6 });
    const end = 8e9;
    sys.run(end);
    const l = sys.links;
    return { avr: bytesOf(l.get('tx').sent, 9600, end), fpga: bytesOf(l.get('rx').sent, 9600, end), warnings: sys.messages('warning'), errors: sys.messages('error') };
  };
  const a = await run();
  // the AVR: H, i, then each byte the FPGA echoes plus one; the FPGA: the AVR's bytes back
  assert.deepEqual(a.avr.slice(0, 6).map((b) => String.fromCharCode(b.byte)).join(''), 'HiIjJk');
  assert.deepEqual(a.fpga.slice(0, 5).map((b) => String.fromCharCode(b.byte)).join(''), 'HiIjJ');
  assert.equal([...a.avr, ...a.fpga].some((b) => b.error), false);
  assert.deepEqual(a.warnings, []);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(await run(), a, 'deterministic');
});

test('#5130 an AVR and the uart example\'s FPGA with the adaptive quantum: the same bytes as with a fixed latency (the AVR\'s D1 floating at the start, the first window a fine one)', async () => {
  const run = async (latency) => {
    const sys = new SystemSim();
    sys.addNode('uno', hexNode());
    sys.addNode('fpga', await uartNode('compiled', { hz: 50e6, baud: 9600 }));
    sys.link({ name: 'tx', from: 'uno.D1', to: 'fpga.rx', kind: 'uart', baud: 9600, latency });
    sys.link({ name: 'rx', from: 'fpga.tx', to: 'uno.D0', kind: 'uart', baud: 9600, latency });
    const end = 8e9;
    sys.run(end);
    const text = (name) => bytesOf(sys.links.get(name).sent, 9600, end).map((b) => (b.error ? '?' : String.fromCharCode(b.byte))).join('');
    return { avr: text('tx'), fpga: text('rx'), warnings: sys.messages('warning'), errors: sys.messages('error'), windows: sys.stats.windows };
  };
  const fixed = await run(1e6), adaptive = await run(null);
  assert.equal(adaptive.avr.slice(0, 6), 'HiIjJk');
  assert.equal(adaptive.fpga.slice(0, 5), 'HiIjJ');
  assert.deepEqual([adaptive.avr, adaptive.fpga, adaptive.warnings, adaptive.errors], [fixed.avr, fixed.fpga, [], []]);
  // (still the wide quantum while the links are idle: fewer windows than the fixed latency's)
  assert.ok(adaptive.windows < fixed.windows, `${adaptive.windows} windows, ${fixed.windows} with a fixed latency`);
});

// (#6258: assembled by Silinx's AVR assembler, its addresses the ATmega328P's data space: ADCSRA 0x7A, ADMUX 0x7C, ADCL/H
// 0x78/0x79; EECR 0x3F, EEDR 0x40, EEARL 0x41 (I/O 0x1F, 0x20, 0x21); WDTCSR 0x60)
const asmNode = async (src, board = 'arduino-uno') => {
  const { avrAssemble } = await import('../core/avr-asm.js');
  const a = avrAssemble(src, { file: 'p.asm' });
  assert.deepEqual(a.errors, []);
  return new AvrNode({ board, firmware: { name: 'p.hex', data: a.hex } });
};
// analogRead(A<ch>) as the Arduino core does (AVCC reference, prescaler 128), its 10 bits to r24:r25, then D13 high
const analogRead = ch => `
 ldi r16, 0x40 | ${ch}
 sts 0x7C, r16
 ldi r16, 0xC7
 sts 0x7A, r16
wait: lds r17, 0x7A
 sbrc r17, 6
 rjmp wait
 lds r24, 0x78
 lds r25, 0x79
 sbi 0x04, 5
 sbi 0x05, 5
done: rjmp done
`;

test('#6258 regression: the ADC: analogRead() returns (it waited for ever), A0..A5 at their pins\' levels, 0 V or VCC (1023 or 0), a floating one 0', async () => {
  await loadAvr8js();
  for (const [ch, level, want] of [[0, 1, 1023], [0, 0, 0], [3, 1, 1023], [5, null, 0]]) {
    const n = await asmNode(analogRead(ch));
    if (level != null) n.setPin(`A${ch}`, level);
    n.advanceTo(2e9);   // (a conversion: 13 ADC clocks of 8 µs, 104 µs)
    assert.equal(n.value('D13'), 1, `A${ch}: the conversion done`);
    assert.equal(n.cpu.data[24] | (n.cpu.data[25] << 8), want, `A${ch} at ${level}`);
    assert.deepEqual(n.messages(), []);
  }
});

test('#6258 regression: the EEPROM: two writes as avr-libc\'s eeprom_write_byte (the second waited for ever on EEPE), then read back', async () => {
  await loadAvr8js();
  const write = (k, addr, v) => `
w${k}: sbic 0x1F, 1
 rjmp w${k}
 ldi r16, ${addr}
 out 0x21, r16
 ldi r16, ${v}
 out 0x20, r16
 sbi 0x1F, 2
 sbi 0x1F, 1`;
  const n = await asmNode(`${write(1, 5, 0x41)}${write(2, 6, 0x42)}
r: sbic 0x1F, 1
 rjmp r
 ldi r16, 6
 out 0x21, r16
 sbi 0x1F, 0
 in r24, 0x20
 sbi 0x04, 5
 sbi 0x05, 5
done: rjmp done
`);
  n.advanceTo(20e9);   // (two writes of 3.4 ms)
  assert.deepEqual([n.value('D13'), n.cpu.data[24]], [1, 0x42]);
  assert.deepEqual(n.messages(), []);
});

test('#6258 the watchdog, not modelled: said once when the program enables it (wdt_enable), not when it disables it (wdt_disable\'s change-enable write)', async () => {
  await loadAvr8js();
  const off = await asmNode(' ldi r16, 0x18\n sts 0x60, r16\n ldi r16, 0\n sts 0x60, r16\ndone: rjmp done\n');
  off.advanceTo(1e9);
  assert.deepEqual(off.messages(), []);
  const on = await asmNode(' ldi r16, 0x18\n sts 0x60, r16\n ldi r16, 0x0e\n sts 0x60, r16\n sts 0x60, r16\ndone: rjmp done\n');
  on.advanceTo(1e9);
  assert.deepEqual(on.messages().map(m => [m.kind, m.text]), [['warning', 'the program enables the watchdog (WDTCSR 0x0e): it is not modelled, the program is neither reset, interrupted nor woken from sleep when it expires']]);
});

test('#6251 regression: D12 and SDA (A4) toggled as inputs, SPI and TWI off: their histories stay short (the last levels only)', () => {
  const n = hexNode();
  n.advanceTo(1e6);
  const N = 20000;
  for (let i = 0; i < N; i++) {
    n.setPin('D12', i & 1); n.setPin('A4', 1 - (i & 1));
    n.advanceTo(1e6 + (i + 1) * 1e4);
  }
  assert.equal([n.spi.on, n.twi.on].join(), 'false,false');
  assert.ok(n.spi.miso.length <= 2, `MISO's history: ${n.spi.miso.length} levels`);
  assert.ok(n.twi.sdaIn.length <= 2, `SDA's history: ${n.twi.sdaIn.length} levels`);
  // (their last level kept: what a transfer to come starts from)
  assert.deepEqual([n.spi.misoAt(n.time), n.twi.sdaAt(n.time)], [(N - 1) & 1, 1 - ((N - 1) & 1)]);
  assert.deepEqual(n.log.filter(l => l.kind === 'warning'), [], 'no warnings');
});

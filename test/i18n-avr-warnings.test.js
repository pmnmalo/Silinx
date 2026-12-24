// An Arduino's warnings on the bench in Portuguese (#10192, web/js/i18n-bench-errors.js): programs run until the engine
// (core/bench-sim-avr*.js) says each one, and what it said translated as the console says it: its USART's framing error,
// byte lost and parity errors, an edge that does not wake it, its watchdog's reset; a UART cable's framing and parity
// errors (core/bench-decode.js). Every warning those modules write is one the runs have given.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { AvrNode, CYCLE_PS, loadAvr8js } from '../core/bench-sim-avr.js';
import { avrAssemble } from '../core/avr-asm.js';
import { uartFrameBits, uartWarnings } from '../core/bench-decode.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
before(() => loadAvr8js());

const ms = 1e9;
function node(text, o = {}) {
  const r = avrAssemble(text);
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []]);
  const n = new AvrNode({ ...o, firmware: { name: 'x.hex', program: r.words } });
  n.setPin('D0', 1); n.setPin('D2', 1); n.setPin('D3', 1);
  n.advanceTo(ms / 10);
  return n;
}
const said = (n) => n.messages().map((m) => { assert.equal(m.kind, 'warning'); return m.text; });
// the receiver on at 9600 baud, 8 bits, `c` its UCSR0C; frames' bits given on D0
const rx = (c) => node(`ldi r16, 103\n sts UBRR0L, r16\n ldi r16, ${c}\n sts UCSR0C, r16\n ldi r16, 0x10\n sts UCSR0B, r16\nh: rjmp h`);
const give = (n, bits) => { let at = n.now; for (const b of bits) { n.setPin('D0', b); at += 1664 * CYCLE_PS; n.advanceTo(at); } n.setPin('D0', 1); n.advanceTo(at + ms); return n; };
const A = { bits: 8, parity: 'N', stop: 1 };
// a program asleep in the mode SM, an edge on INT0 or INT1
const sleeps = (sm, pin) => {
  const n = node(`ldi r16, 0x0a\n sts EICRA, r16\n ldi r16, 3\n out EIMSK, r16\n ldi r16, ${(sm << 1) | 1}\n out SMCR, r16\n sei\n sleep\nh: rjmp h\n.org 0x40\n reti`);
  n.setPin(pin, 0); n.advanceTo(n.now + 1000 * CYCLE_PS); n.setPin(pin, 1); n.advanceTo(n.now + ms);
  return n;
};

const RX9615 = 'at 9615 baud';
const CASES = [
  [() => give(rx(6), [0, 1, 0, 0, 0, 0, 0, 1, 0, 0]), [`D0 (RX): a framing error (no stop bit) ${RX9615}`], ['D0 (RX): um erro de trama (sem bit de paragem) a 9615 baud']],
  [() => give(rx(6), [...uartFrameBits(0x41, A), ...uartFrameBits(0x42, A)]), ['D0 (RX): a byte lost (the one before it not read)'], ['D0 (RX): um byte perdido (o anterior não foi lido)']],
  [() => give(rx(0x26), uartFrameBits(0x43, { ...A, parity: 'O' })), [`D0 (RX): a parity error (even parity) ${RX9615}: 0x43 received`], ['D0 (RX): um erro de paridade (paridade par) a 9615 baud: recebido 0x43']],
  [() => give(rx(0x36), uartFrameBits(0x4a, { ...A, parity: 'E' })), [`D0 (RX): a parity error (odd parity) ${RX9615}: 0x4A received`], ['D0 (RX): um erro de paridade (paridade ímpar) a 9615 baud: recebido 0x4A']],
  ...[[1, 'ADC noise reduction', 'D3', 1], [2, 'power-down', 'D2', 0], [3, 'power-save', 'D3', 1], [6, 'standby', 'D2', 0], [7, 'extended standby', 'D2', 0]].map(([sm, mode, pin, i]) => [() => sleeps(sm, pin),
    [`${pin} (INT${i}): an edge does not wake the ATmega328P from ${mode} (its datasheet: only a low level, or a pin change interrupt)`],
    [`${pin} (INT${i}): um flanco não acorda o ATmega328P do modo ${mode} (a sua folha de dados: só um nível baixo, ou uma interrupção de mudança de pino)`]]),
  ...[[true, 'the watchdog off and MCUSR 0, as the board\'s bootloader leaves them', 'com o watchdog desligado e MCUSR a 0, como o bootloader da placa os deixa'],
    [false, 'the watchdog on at 16 ms until it clears WDRF and turns it off', 'com o watchdog ligado a 16 ms até limpar WDRF e o desligar']].map(([bootloader, en, pt]) => [
    () => { const n = node('ldi r16, 0x08\n sts WDTCSR, r16\nh: rjmp h', { bootloader }); n.advanceTo(20 * ms); return n; },
    [`the watchdog reset the program (no wdr within 16 ms): it starts again, ${en} (said once)`],
    [`o watchdog reiniciou o programa (nenhum wdr em 16 ms): começa de novo, ${pt} (dito uma vez)`]]),
];

test('#10192 each warning an Arduino\'s engine gives, given by a run: its Portuguese, as the console says it', () => {
  for (const [run, en, pt] of CASES) {
    const got = said(run());
    assert.deepEqual(got, en);
    assert.deepEqual(got.map((x) => t(`uno: ${x}`)), pt.map((x) => `uno: ${x}`));
    assert.deepEqual(got.map((x) => t(`WARNING: Simulate Bench: uno: ${x}`)), pt.map((x) => `WARNING: Simular a Bancada: uno: ${x}`));
  }
});

test('#10192 no warning of the AVR\'s modules without a run above: as many as they write', () => {
  const core = new URL('../core/', import.meta.url);
  const n = fs.readdirSync(core).filter((f) => /^bench-sim-avr.*\.js$/.test(f) && !/-omits/.test(f))
    .reduce((k, f) => k + [...fs.readFileSync(new URL(f, core), 'utf8').matchAll(/kind: 'warning'/g)].length, 0);
  assert.equal(n, 6, 'framing, byte lost, parity, the edge, the watchdog\'s reset; a Leonardo\'s USB\'s (test/arduino-leonardo.test.js) (what it leaves out: test/i18n-fidelity.test.js)');
});

test('#10192 a UART cable\'s framing and parity errors in Portuguese', () => {
  const w = uartWarnings('serial', [{ t: 12.5e6, byte: 0x41, error: 'framing' }, { t: 2 * ms, byte: 0xff, error: 'parity' }, { t: 0, byte: 1 }], { baud: 9600, frame: '8E1' });
  assert.deepEqual(w, ['serial: a framing error at 12.500 µs (no stop bit at 9600 baud, 8E1): 0x41 received', 'serial: a parity error at 2000.000 µs (8E1): 0xFF received']);
  assert.deepEqual(w.map((x) => t(`WARNING: Simulate Bench: ${x}`)), ['WARNING: Simular a Bancada: serial: um erro de trama aos 12.500 µs (sem bit de paragem a 9600 baud, 8E1): recebido 0x41',
    'WARNING: Simular a Bancada: serial: um erro de paridade aos 2000.000 µs (8E1): recebido 0xFF']);
});

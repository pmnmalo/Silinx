// The analog/digital boundary at a device's analog input (#9268, roadmap #5387): a circuit's pin on a board's ADC channel
// carries the net's voltage on its voltage pin (~<pin>, core/bench-analog.js), sent by the circuit's node when it moves
// by 1 mV or more, at most once a microsecond; each device's ADC converts it. A potentiometer between a board's supply
// and its ground, its wiper on the ADC's pin: the code against the voltage the circuit solves (its wiper pos % of the
// way from pin 1 to pin 3: 5 V × (1 − pos / 100)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSystem } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { PARTS } from '../core/circuit-parts.js';
import { adcPins, analogPin, isAnalogPin, pinOfAnalog, fpgaAdc } from '../core/bench-analog.js';
import { systemPlan } from '../core/bench-build.js';
import { systemInputs, systemFromInputs } from '../core/bench-run.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { intelHex, avrAssemble } from './avr-asm.mjs';
import { engineOf } from '../core/bench-contract.js';

await loadAvr8js();

const at = (type, name) => { const q = PARTS[type].pins.find((x) => x.name === name); return { n: q.n, xy: [q.dx, q.dy] }; };
// (a potentiometer R1 at (20, 25): its pin 1 on the Uno's 5V, its wiper on `pin`, its pin 3 on GND)
function unoPot(pin = 'A0', pos = 50, more = {}) {
  const [v, w, g] = [at('arduino-uno', '5V').xy, at('arduino-uno', pin).xy, at('arduino-uno', 'GND').xy];
  return normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'R1', type: 'potentiometer', x: 20, y: 25, pos, ...more }],
    wires: [{ id: 'a', points: [v, [v[0], 22], [20, 22], [20, 25]] }, { id: 'b', points: [w, [w[0], 23], [21, 23], [21, 25]] }, { id: 'c', points: [g, [g[0], 27], [22, 27], [22, 25]] }] });
}
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/p.hex', interfaces: [] };
const BENCH = { id: 'bench', kind: 'circuit', circuit: 'src/bench.circ.json', interfaces: [] };
const system = () => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [UNO, BENCH], links: [] });
// analogRead(A<ch>) for ever, as the Arduino core does (AVCC, prescaler 128): its last code in r24:r25
const READ = (ch) => `
loop: ldi r16, 0x40 | ${ch}
 sts 0x7C, r16
 ldi r16, 0xC7
 sts 0x7A, r16
wait: lds r17, 0x7A
 sbrc r17, 6
 rjmp wait
 lds r24, 0x78
 lds r25, 0x79
 rjmp loop
`;

test('#9268 the ADC pins of each kind of node, its voltage pins\' names', () => {
  const of = (board) => adcPins({ kind: 'mcu', board });
  assert.deepEqual(of('arduino-uno'), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5']);
  assert.deepEqual(of('arduino-nano'), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']);
  assert.deepEqual(of('arduino-pro-mini'), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']);
  assert.deepEqual(of('arduino-mega'), Array.from({ length: 16 }, (_, k) => `A${k}`));
  assert.deepEqual(of('arduino-leonardo'), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D4', 'D6', 'D8', 'D9', 'D10', 'D12']);
  assert.deepEqual(of('pro-micro'), ['A0', 'A1', 'A2', 'A3', 'D4', 'D6', 'D8', 'D9', 'D10']);
  assert.deepEqual(of('pico'), ['GP26', 'GP27', 'GP28']);
  assert.deepEqual(of('esp32-c3-devkitm'), ['GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5']);
  assert.deepEqual(of('microbit-v2'), ['P0', 'P1', 'P2', 'P3', 'P4', 'P10']);
  assert.deepEqual(of('bluepill'), ['PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1']);
  assert.deepEqual(of('msp-exp430g2et'), ['P1_0', 'P1_1', 'P1_2', 'P1_3', 'P1_4', 'P1_5', 'P1_6', 'P1_7']);
  assert.equal(of('explorer-1632').length, 16);
  assert.deepEqual([of('explorer-1632-pic32').length, of('explorer-1632-pic32')[0], of('explorer-1632-pic32')[15]], [16, 'RB0', 'RB15']);   // (#5506)
  assert.deepEqual([of('explorer-1632-dspic33').length, of('explorer-1632-dspic33')[16], of('explorer-1632-dspic33')[20], of('explorer-1632-dspic33')[31]], [32, 'RC1', 'RE8', 'RE7']);   // (AN0 to AN31, #5506)
  assert.deepEqual(of('picdem4'), ['RA0', 'RA1', 'RA2', 'RA3']);   // (its comparators', #10068)
  assert.deepEqual(of('picdem2plus'), ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2']);
  assert.deepEqual(adcPins({ kind: 'fpga', board: 'basys3' }), ['J3', 'K3', 'L3', 'M3', 'M2', 'M1', 'N2', 'N1']);
  assert.deepEqual(fpgaAdc('basys3').J3, { ch: 6, side: 'p' });
  assert.deepEqual([adcPins({ kind: 'fpga', board: 'basys2' }), adcPins({ kind: 'mcu', board: 'nope' }), adcPins({ kind: 'terminal' })], [[], [], []]);
  assert.deepEqual([analogPin('A0'), isAnalogPin('~A0'), isAnalogPin('A0'), pinOfAnalog('~A0')], ['~A0', true, false, 'A0']);
});

test('#9268 a circuit\'s pin on an ADC: marked analog, its voltage wired to the node\'s voltage pin; a digital pin not', () => {
  const m = unoPot();
  const plan = systemPlan(system(), { circuits: { bench: m } });
  assert.deepEqual(plan.wires.filter((w) => w.kind === 'analog').map((w) => [w.from, w.to]), [['bench.~A1:A0', 'uno.~A0']]);
  assert.deepEqual(plan.circuits[0].pins.filter((p) => p.analog).map((p) => p.name), ['A1:A0']);
  // (on D2, no ADC: no voltage)
  assert.deepEqual(systemPlan(system(), { circuits: { bench: unoPot('D2') } }).wires.filter((w) => w.kind === 'analog'), []);
});

test('#9268 the circuit\'s node: its analog pin\'s voltage an output, sent when it moves by 1 mV, once a microsecond at most', () => {
  const c = new CircuitNode({ model: unoPot('A0', 75), pins: [{ name: 'A1:A0', part: 'A1', n: at('arduino-uno', 'A0').n, analog: true }] });
  assert.deepEqual(c.outputs, ['A1:A0', '~A1:A0']);
  assert.equal(c.value('~A1:A0'), 1.25, '75 % of the way to GND: 1.25 V');
  c.setSensed('R1', 'pos', 25);
  assert.deepEqual(c.advanceTo(5e6).filter((e) => e.pin === '~A1:A0'), [{ pin: '~A1:A0', t: 0, value: 3.75 }]);
  assert.equal(c.value('~A1:A0'), 3.75);
  assert.deepEqual(c.advanceTo(10e6), [], 'still: nothing sent');
  c.setSensed('R1', 'pos', 24);
  assert.deepEqual(c.advanceTo(11e6), [{ pin: '~A1:A0', t: 10e6, value: 3.8 }]);
  // (a move within a microsecond of the last sent: held to the window's end)
  c.setSensed('R1', 'pos', 20);
  assert.deepEqual(c.advanceTo(11.5e6), [{ pin: '~A1:A0', t: 11e6, value: 4 }]);
  c.setSensed('R1', 'pos', 10);
  assert.deepEqual(c.advanceTo(11.8e6), [], 'within its microsecond: held');
  assert.deepEqual(c.advanceTo(13e6), [{ pin: '~A1:A0', t: 13e6, value: 4.5 }]);
  // (less than a millivolt: not sent; a floating pin: null)
  const v = { now: 4.5004 };
  c.sim.pinVolts = () => v.now;
  assert.deepEqual(c.advanceTo(14e6), []);
  v.now = 4.5012;
  assert.deepEqual(c.advanceTo(15e6), [{ pin: '~A1:A0', t: 15e6, value: 4.501 }]);
  v.now = NaN;
  assert.deepEqual(c.advanceTo(17e6), [{ pin: '~A1:A0', t: 17e6, value: null }]);
  v.now = 4.5;
  assert.deepEqual(c.advanceTo(18e6), [{ pin: '~A1:A0', t: 18e6, value: 4.5 }]);
  assert.equal(c.value('~A1:A0'), 4.5);
});

test('#9268 an AVR\'s voltage pins: its ADC converts the voltage given (10 bits of AVCC), else its pin\'s level; A6 a Nano\'s', async () => {
  const n = new AvrNode({ board: 'arduino-uno', firmware: { name: 'p.hex', data: intelHex(avrAssemble(READ(0))) } });
  assert.ok(n.inputs.includes('~A0') && !n.outputs.includes('~A0'));
  const code = () => n.cpu.data[24] | (n.cpu.data[25] << 8);
  n.setPin('A0', 1);
  n.advanceTo(1e9);
  assert.equal(code(), 1023, 'no voltage: its level, VCC');
  n.setPin('~A0', 1.25);
  n.advanceTo(2e9);
  assert.equal(code(), Math.floor(1.25 / 5 * 1024));
  n.setPin('~A0', 7);
  n.advanceTo(3e9);
  assert.equal(code(), 1023, 'above AVCC: full scale');
  n.setPin('~A0', null);
  n.advanceTo(4e9);
  assert.equal(code(), 1023, 'floating again: its level');
  const nano = new AvrNode({ board: 'arduino-nano', firmware: { name: 'p.hex', data: intelHex(avrAssemble(READ(6))) } });
  nano.setPin('~A6', 2.5);
  nano.advanceTo(1e9);
  assert.equal(nano.cpu.data[24] | (nano.cpu.data[25] << 8), 512, 'a Nano\'s A6, analog only');
  assert.deepEqual([n.messages(), nano.messages()], [[], []]);
});

test('#9268 on the bench: a potentiometer on an Uno\'s A0, analogRead() its voltage; moved, the new one', async () => {
  const sys = system();
  const inputs = await systemInputs(sys, { firmware: async () => intelHex(avrAssemble(READ(0))), circuit: async () => JSON.stringify(unoPot('A0', 30)) });
  assert.equal(inputs.error, undefined);
  const r = systemFromInputs(sys, inputs);
  assert.equal(r.error, undefined);
  const avr = () => engineOf(r.sim.nodes.get('uno')), code = () => avr().cpu.data[24] | (avr().cpu.data[25] << 8);
  r.sim.run(2e9);
  assert.equal(code(), Math.floor(3.5 / 5 * 1024), '30 %: 3.5 V');
  engineOf(r.sim.nodes.get('bench')).setSensed('R1', 'pos', 80);
  r.sim.run(4e9);
  assert.equal(code(), Math.floor(1 / 5 * 1024), '80 %: 1 V');
});

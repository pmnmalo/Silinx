// The step a bench's wires take for an SPI clock (#10759, core/bench-circuit.js circuitLatency): 20 ns where an SCK or SCLK
// pin has something wired to it, an SPI part's or a board's own (a Leonardo's ICSP header, an OrangeCrab's SCK); a wire's
// 1 µs where nothing is, the board alone or with other parts, so that its bench runs in as many windows as an Uno's. The
// step is asserted, by the wires' latency and by the count of windows, never the time taken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circuitLatency } from '../core/bench-circuit.js';
import { PARTS } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { systemInputs, systemFromInputs, systemReport } from '../core/bench-run.js';
import { loadAvr8js } from '../core/bench-sim-avr.js';
import { engineOf } from '../core/bench-contract.js';
import { crc7 } from '../core/circuit-sd.js';
import { avrAssemble, avrNames } from '../core/avr-asm.js';

await loadAvr8js();
const BENCH = { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [] };
// a circuit of `parts` ([id, type, label?], 100 columns apart), its wires between pins by their names ('A1.SCK', 'SD1.5')
function circuit(parts, joins = []) {
  const ps = parts.map(([id, type, label], i) => ({ id, type, x: i * 100, y: 0, ...(label ? { label } : {}) }));
  const at = (ref) => { const [id, n] = ref.split('.'), p = ps.find((x) => x.id === id), q = PARTS[p.type].pins.find((x) => x.name === n || String(x.n) === n); return [p.x + q.dx, p.y + q.dy]; };
  return normalizeCircuit({ name: 'bench', parts: ps, wires: joins.map(([a, b], i) => ({ id: `w${i}`, points: [at(a), at(b)] })) });
}
const latency = (c, n = {}) => { const { latency: ps, parts, said } = circuitLatency({ ...BENCH, ...n }, c); return [ps, parts, said]; };
const NONE = [null, [], undefined];
const said = (whose) => `bench: its wires answer in 20 ns, a sixteenth of an SPI clock of 3.125 MHz, for ${whose}: a faster one, its SPI clock in its Properties`;

test('#10759 every board alone on a bench keeps a wire\'s 1 µs, those with a pin SCK too', () => {
  const boards = Object.keys(PARTS).filter((k) => PARTS[k].board), withSck = boards.filter((k) => PARTS[k].pins.some((q) => /^(SCK|SCLK)$/.test(q.name)));
  for (const b of ['arduino-leonardo', 'fpga-orangecrab']) assert.ok(withSck.includes(b), b);
  for (const b of boards) assert.deepEqual(latency(circuit([['A1', b, 'dev']])), NONE, b);
});

test('#10759 the board\'s other pins wired, or its SCK to a probe alone: 1 µs; its SPI clock set: that one\'s', () => {
  assert.deepEqual(latency(circuit([['A1', 'arduino-leonardo', 'leo'], ['D1', 'led']], [['A1.D13', 'D1.1'], ['A1.GND', 'D1.2']])), NONE);
  assert.deepEqual(latency(circuit([['A1', 'arduino-leonardo', 'leo'], ['P1', 'probe']], [['A1.SCK', 'P1.1']])), NONE);
  assert.deepEqual(latency(circuit([['A1', 'arduino-leonardo', 'leo']]), { spiHz: 1e6 }).slice(0, 2), [62500, []]);
});

test('#10759 an SPI part: 20 ns with its clock wired, by any pin of a device; 1 µs with nothing on its clock', () => {
  for (const [type, clock] of [['sd-card', 'SCK'], ['pmod-ad1', 'SCK'], ['pmod-da2', 'SCLK']]) {
    assert.deepEqual(latency(circuit([['A1', 'arduino-uno', 'uno'], ['S1', type]])), NONE, `${type} not wired`);
    // (D13 the Uno's own SCK, D7 a bit-banged one)
    for (const pin of ['D13', 'D7']) assert.deepEqual(latency(circuit([['A1', 'arduino-uno', 'uno'], ['S1', type]], [[`A1.${pin}`, `S1.${clock}`]])), [20000, ['S1'], said('its SPI part S1')], `${type} on ${pin}`);
  }
});

test('#10759 a board\'s own SCK wired to another device or to a chip: 20 ns, the board named', () => {
  const two = [['A1', 'arduino-leonardo', 'leo'], ['A2', 'arduino-uno', 'uno']];
  assert.deepEqual(latency(circuit(two)), NONE);
  assert.deepEqual(latency(circuit(two, [['A1.SCK', 'A2.D13']])), [20000, ['A1'], said('the SCK wired on leo')]);
  assert.deepEqual(latency(circuit([['A1', 'arduino-leonardo', 'leo'], ['A2', 'arduino-leonardo', 'too']], [['A1.SCK', 'A2.SCK']])), [20000, ['A1', 'A2'], said('the SCK wired on leo, too')]);
  assert.deepEqual(latency(circuit([['A1', 'fpga-orangecrab', 'fpga'], ['U1', '74164']], [['A1.SCK', 'U1.CLK']])), [20000, ['A1'], said('the SCK wired on fpga')]);
  assert.deepEqual(latency(circuit([['A1', 'arduino-leonardo', 'leo'], ['S1', 'sd-card']], [['A1.SCK', 'S1.SCK']])), [20000, ['A1', 'S1'], said('its SPI part S1')]);
});

// a bench of one Arduino running `src`, its run
async function run(board, c, src, ms) {
  const chip = board === 'arduino-leonardo' ? 'ATmega32U4' : 'ATmega328P', a = avrAssemble(src, { file: 'p.asm', names: await avrNames(chip) });
  assert.deepEqual([a.errors, a.warnings], [[], []]);
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'dev', kind: 'mcu', board, firmware: 'p.hex', interfaces: [] }, BENCH], links: [] });
  const r = systemFromInputs(sys, await systemInputs(sys, { firmware: async () => a.hex, circuit: async () => JSON.stringify(c), netlist: () => null }));
  assert.equal(r.error, undefined);
  r.sim.run(ms * 1e9);
  return { sim: r.sim, rep: systemReport(r) };
}

test('#10759 an LED blinking on the Leonardo\'s D13 runs in the Uno\'s windows, one a µs, no warnings', async () => {
  // (D13: the Uno's PB5, the Leonardo's PC7; its watchdog fed by nothing)
  const blink = (port, bit) => `sbi DDR${port}, ${bit}\nloop: sbi PIN${port}, ${bit}\nldi r17, 20\nagain: dec r16\nbrne again\ndec r17\nbrne again\nrjmp loop\n`;
  const seen = {};
  for (const [board, port, bit] of [['arduino-uno', 'B', 5], ['arduino-leonardo', 'C', 7]]) {
    const c = circuit([['A1', board, 'dev'], ['D1', 'led']], [['A1.D13', 'D1.1'], ['A1.GND', 'D1.2']]);
    const { sim, rep } = await run(board, c, blink(port, bit), 5);
    assert.ok(sim.stats.changes > 5, `${board}: ${sim.stats.changes} changes`);
    assert.deepEqual([rep.warnings, rep.errors, rep.lines.filter((l) => /its wires answer/.test(l))], [[], [], []], board);
    seen[board] = sim.stats.windows;
  }
  for (const [board, n] of Object.entries(seen)) assert.ok(n >= 5000 && n < 5100, `${board}: ${n} windows in 5 ms`);
});

test('#10759 an SD card on the Leonardo\'s ICSP header: 20 ns, the card answers its SPI at 8 MHz, no warnings', async () => {
  const c = circuit([['A1', 'arduino-leonardo', 'dev'], ['SD1', 'sd-card']], [['A1.GND', 'SD1.GND'], ['A1.5V', 'SD1.VCC'], ['A1.MISO', 'SD1.MISO'], ['A1.MOSI', 'SD1.MOSI'], ['A1.SCK', 'SD1.SCK'], ['A1.D10', 'SD1.CS']]);
  const send = (v) => `ldi r16, ${v}\nrcall spi\n`, cmd0 = [0x40, 0, 0, 0, 0];
  // (CS D10 is PB6; SS PB0, SCK PB1, MOSI PB2 outputs; clk/2: its half period 62.5 ns; 80 clocks, CMD0, then its R1 among 8 bytes)
  const src = `ldi r16, 0x47\nout DDRB, r16\nldi r16, 0x40\nout PORTB, r16\nldi r16, 0x50\nout SPCR, r16\nldi r16, 1\nout SPSR, r16\n${send(0xff).repeat(10)}cbi PORTB, 6\n`
    + `${[...cmd0, crc7(cmd0)].map(send).join('')}ldi r26, 0\nldi r27, 2\nldi r18, 8\nmore: ${send(0xff)}in r16, SPDR\nst X+, r16\ndec r18\nbrne more\nend: rjmp end\nspi: out SPDR, r16\nwait: in r16, SPSR\nsbrs r16, 7\nrjmp wait\nret\n`;
  const { sim, rep } = await run('arduino-leonardo', c, src, 1);
  const got = [...engineOf(sim.nodes.get('dev')).cpu.data.slice(0x200, 0x208)];
  assert.ok(got.includes(0x01), `R1 idle among ${got.map((b) => b.toString(16)).join(' ')}`);
  assert.deepEqual(got.filter((b) => b !== 0x01 && b !== 0xff), []);
  assert.deepEqual(rep.lines.filter((l) => /its wires answer/.test(l)), [`circuit ${said('its SPI part SD1')}`]);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
});

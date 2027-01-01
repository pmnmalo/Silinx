// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An empty project of Circuit Type Analog (#12125, core/analog-bench.js): the bench of any new circuit with a function
// generator and an oscilloscope, not wired; its exact warnings in Check Circuit, none in its run; once wired, none at all;
// Digital's bench as it was, and nothing of the type kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analogBench } from '../core/analog-bench.js';
import { emptyProject } from '../core/project-create.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim, runMessages } from '../core/circuit-sim.js';

const BENCH = 'bench.circ.json';
const made = (circuitType, more = {}) => emptyProject({ name: 'C', start: 'circuit', circuitType, ...more });
const said = (m) => checkCircuit(m).map((d) => `${d.severity}: ${d.message}`);
const ran = (m) => { const s = createCircuitSim(m), r = [s.run(), s.advance(5e6)]; return { analog: s.analog, messages: r.flatMap((x) => runMessages(s, x)) }; };

test('#12125 Analog: the digital bench, its breadboard, supply and wires the same, and the two instruments, not wired', async () => {
  const digital = JSON.parse((await made('digital')).files[BENCH]), text = (await made('analog')).files[BENCH], analog = JSON.parse(text);
  assert.deepEqual(digital.parts.map((p) => p.type), ['supply', 'breadboard-full']);
  assert.deepEqual(analog.parts.slice(0, 2), digital.parts);
  assert.deepEqual(analog.wires, digital.wires);
  assert.deepEqual(analog.parts.slice(2).map((p) => [p.id, p.type]), [['FG1', 'function-generator'], ['OSC1', 'oscilloscope']]);
  assert.equal(text, analogBench(`${JSON.stringify(digital)}`));
  assert.deepEqual(normalizeCircuit(analog), analog, 'saved as the editor saves it');
});

test('#12125 no type asked: Digital\'s; the type not kept: the two projects\' descriptions the same; an import\'s, no bench made', async () => {
  const [none, digital, analog] = [await made(null), await made('digital'), await made('analog')];
  assert.deepEqual(none, digital);
  assert.deepEqual([analog.json, analog.dirs], [digital.json, digital.dirs]);
  assert.deepEqual((await made('analog', { asGiven: true })).files, {});
});

test('#12125 the empty Analog bench: Check Circuit says its two instruments join nothing yet, its run nothing; Digital\'s, no warnings', async () => {
  const analog = normalizeCircuit(JSON.parse((await made('analog')).files[BENCH])), digital = normalizeCircuit(JSON.parse((await made('digital')).files[BENCH]));
  assert.deepEqual(said(analog), ['warning: FG1 (Function generator) joins nothing', 'warning: OSC1 (Oscilloscope) joins nothing']);
  assert.deepEqual(ran(analog), { analog: true, messages: [] });
  assert.deepEqual([said(digital), ran(digital)], [[], { analog: false, messages: [] }]);
});

test('#12125 wired, the generator on CH1 and its COM on the − rail: no warnings', async () => {
  const m = JSON.parse((await made('analog')).files[BENCH]);
  const wired = normalizeCircuit({ ...m, wires: [...m.wires, { id: 'x1', points: [[2, -7], [2, -9], [15, -9], [15, -7]], color: 'yellow' }, { id: 'x2', points: [[3, -7], [3, -3]], color: 'black' }] });
  assert.deepEqual(said(wired), []);
  assert.deepEqual(ran(wired), { analog: true, messages: [] });
});

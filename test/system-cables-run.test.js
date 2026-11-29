// A bench's cables in the System's run (#6328's second step, core/circuit-cables.js withCableLinks, core/system-run.js):
// two Arduino Unos on a bench, joined by a UART cable alone (no stored link), each running the echo program (it sends
// `Hi`, then sends back what it gets): the run takes the cable as the System's link, its traffic decoded as a stored
// link's is (the reference: the same System with the link stored instead, its traffic the same); a cable refused (an
// interface of no node) left out of the run, not a link; a bench with no cable, the System as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemInputs, systemReport } from '../core/system-run.js';
import { withCableLinks } from '../core/circuit-cables.js';
import { partDef } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { echoProgram, intelHex } from './avr-asm.mjs';

const HEX = intelHex(echoProgram());
const uno = (id, x) => ({ id, kind: 'mcu', board: 'arduino-uno', firmware: `${id}/echo.hex`, lang: 'c', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x, y: 0 });
const bench = (cables) => ({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'u1' }, { id: 'A2', type: 'arduino-uno', x: 40, y: 0, label: 'u2' }], wires: [], cables });
const SYS = (links = []) => ({ format: 'silinx-system', version: 2, name: 'two', nodes: [uno('u1', 0), uno('u2', 300), { id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json', interfaces: [], x: 0, y: 300 }], links });
const isBoard = (t) => partDef(t)?.kind === 'board';
// the run for 30 ms (each Uno's `Hi` at 9600 baud, echoed back), its traffic by link: [link, from, to, text]
async function run(sys, cables) {
  const r = await prepareSystem(sys, { firmware: async () => HEX, circuit: async () => JSON.stringify(bench(cables)) });
  assert.ok(!r.error, r.error);
  r.sim.run(30e9);
  const rep = systemReport(r);
  return { rep, traffic: rep.traffic.map((t) => [t.link, t.from, t.to, t.bytes.map((b) => String.fromCharCode(b.byte)).join('')]) };
}

test('#6328 a UART cable runs as the System\'s link: its traffic decoded, as the same link stored', async () => {
  const cabled = await run(SYS(), [{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }]);
  const stored = await run(SYS([{ id: 'c1', kind: 'uart', a: 'u1.Serial', b: 'u2.Serial' }]), []);
  assert.deepEqual(cabled.traffic, stored.traffic);
  assert.ok(cabled.traffic.length >= 2 && cabled.traffic.every(([l]) => l === 'c1'), JSON.stringify(cabled.traffic));
  assert.ok(cabled.traffic.some(([, , , text]) => text.startsWith('Hi')), JSON.stringify(cabled.traffic));
  assert.deepEqual([cabled.rep.warnings, cabled.rep.errors], [stored.rep.warnings, stored.rep.errors]);
});

test('#6328 the run\'s System: its cables among its links; a refused cable left out; no cable, the System itself', async () => {
  const inputs = await systemInputs(SYS(), { firmware: async () => HEX, netlist: async () => null, circuit: async () => JSON.stringify(bench([{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }])) });
  assert.deepEqual(inputs.system.links, [{ id: 'c1', kind: 'uart', a: 'u1.Serial', b: 'u2.Serial' }]);
  const circuits = (cables) => ({ bench: normalizeCircuit(bench(cables)) });
  const sys = SYS();
  assert.equal(withCableLinks(sys, circuits([]), { isBoard }), sys);
  assert.deepEqual(withCableLinks(sys, circuits([{ id: 'c1', a: 'u1.Serial', b: 'u2.Nope' }]), { isBoard }).links ?? [], []);
  // (a cable whose id is a stored link's: the stored one only)
  const linked = SYS([{ id: 'c1', kind: 'uart', a: 'u1.Serial', b: 'u2.Serial' }]);
  assert.equal(withCableLinks(linked, circuits([{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }]), { isBoard }), linked);
});

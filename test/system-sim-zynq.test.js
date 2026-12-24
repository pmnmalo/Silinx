// A System's Zynq PS in the scheduler (#4689, part 5b of #4688): core/bench-sim-zynq.js's ZynqPsNode, its program in a
// Worker (core/zynq-ps-engine.js, Node's: server/zynq-ps-spawn.js) in lockstep with the scheduler. Against the PS's
// model run alone (core/zynq-ps-sim.js runPs, the reference): the same bytes, each frame's start bit at its byte's time
// on its TX, decoded by a terminal; LD4's changes at the model's times; the same run twice. The program's end and its
// errors said; the plan's PS node and its UART's wires (core/bench-build.js); where it cannot run, said.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../server/zynq-ps-spawn.js';
import { prepareZynqPs, ZynqPsNode, zynqPsProblem } from '../core/bench-sim-zynq.js';
import { runPs } from '../core/zynq-ps-sim.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { systemPlan, psNodeId } from '../core/bench-build.js';
import { readBenchModel } from '../core/bench-doc.js';
import { fidelityProblem } from '../core/bench-contract.js';
import { normalizeCircuit } from '../core/circuit.js';
import { withCableLinks } from '../core/circuit-cables.js';
import { partDef } from '../core/circuit-parts.js';
import { isNodePart } from '../core/bench-doc.js';
import { exampleSystemText } from './example-system.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PS = psOfBoard('zybo-z7', '20');
// (uart-zynq's program, its blink's delay shortened: 20 000 000 iterations are seconds of the A9's time)
const HELLO = fs.readFileSync(path.join(ROOT, 'examples/uart-zynq/zybo/ps/main.c'), 'utf8').replace(/20000000u/g, '20000u');
const made = [];
after(() => { for (const n of made) n.dispose(); });

async function run(source, until, { name = 'zybo/ps/main.c', terminal = true } = {}) {
  await prepareZynqPs(['zybo_ps']);
  const sim = new SystemSim();
  const ps = sim.addNode('zybo_ps', new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name, data: source } }));
  made.push(ps);
  const term = terminal ? sim.addNode('term', new TerminalNode({ baud: 115200, frame: '8N1' })) : null;
  if (term) sim.link({ from: 'zybo_ps.tx', to: 'term.rx', kind: 'uart', baud: 115200 });
  sim.run(until);
  return { sim, ps, term };
}

test('#4689 the PS in the scheduler: uart-zynq\'s hello on a terminal, the bytes and their times the PS\'s model\'s; LD4\'s changes; the same run twice', async () => {
  const until = 6e9;   // (6 ms: the hello's 46 bytes at 115200 baud, 4 ms; LD4's first changes)
  const ref = runPs(HELLO, { ps: PS, untilNs: until / 1000 });
  const a = await run(HELLO, until);
  const text = String.fromCharCode(...a.term.received.map((b) => b.byte));
  assert.equal(text, 'Hello from the Cortex-A9 of Digilent Zybo Z7\r\n');
  assert.deepEqual(a.term.received.map((b) => b.byte), ref.uart.bytes.map((b) => b.byte));
  assert.ok(a.term.received.every((b) => !b.error));
  assert.deepEqual(a.sim.log, []);
  assert.equal(a.ps.finished, null);
  // (each frame: its start bit's fall at its byte's time, as the model sent it; its stop bit back to 1)
  const tx = [];
  await prepareZynqPs(['zybo_ps']);
  const node = new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo/ps/main.c', data: HELLO } });
  made.push(node);
  for (let t = 1e8; t <= until; t += 1e8) tx.push(...node.advanceTo(t));
  const falls = tx.filter((c) => c.pin === 'tx' && c.value === 0);
  // (a fall per byte at least: its start bit; the first of each the byte's own time)
  for (const r of ref.uart.bytes) assert.ok(falls.some((f) => f.t === r.t), `the start bit of a byte at ${r.t}`);
  assert.ok(tx.every((c, i) => i === 0 || c.t >= tx[i - 1].t), 'in time order');
  // (LD4: MIO 7's changes, at the model's times)
  const ld4 = tx.filter((c) => c.pin === 'LD4');
  assert.deepEqual(ld4.map((c) => [c.t, c.value]), ref.gpio.filter((g) => g.t <= until).map((g) => [g.t, g.value]));
  assert.ok(ld4.length >= 2, JSON.stringify(ld4));
  // (the same run twice: deterministic)
  const again = await run(HELLO, until);
  assert.deepEqual(again.term.received, a.term.received);
});

test('#10347 a byte\'s frame at the baud it was sent at, another set right after it: each bit\'s time, the terminal reads it', async () => {
  const src = `#include <stdint.h>
#define U(o) (*(volatile uint32_t *)(0xE0001000u + (o)))
int main(void) { U(0) = 0x28; U(4) = 0x20; U(0x18) = 124; U(0x34) = 6; U(0) = 0x14; U(0x30) = 0x55; U(0x18) = 62; U(0x30) = 0x55; for (;;) { } }
`;
  await prepareZynqPs(['zybo_ps']);
  const node = new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo/ps/main.c', data: src } }), tx = [];
  made.push(node);
  for (let t = 1e6; t <= 2e8; t += 1e6) tx.push(...node.advanceTo(t));
  // (0x55: a change at every bit; the UART's clock 100 MHz, over 124 x 7 and then 62 x 7)
  const at = tx.filter((c) => c.pin === 'tx').map((c) => c.t - tx[0].t);
  const expected = [...Array.from({ length: 10 }, (_, i) => i * 8680000), ...Array.from({ length: 10 }, (_, i) => 86800000 + i * 4340000)];
  assert.equal(at.length, 20);
  assert.ok(at.every((t, i) => Math.abs(t - expected[i]) <= 1), at.join(' '));
  assert.deepEqual((await run(src, 80e6)).term.received.map((b) => [b.byte, !b.error]), []);
  assert.deepEqual((await run(src, 86e6)).term.received.map((b) => [b.byte, !b.error]), [[0x55, true]]);
});

test('#9245 a program on GPIO banks 2 and 3 with no EMIO line set, in the scheduler: it runs on; its registers keep what it writes, its inputs read 0', async () => {
  // (both banks driven, every register read back: 0 returned when each is as UG585 says, else the number of the one that is not)
  const src = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(0xE000A000 + (a)))
int main(void) {
  for (int b = 2; b < 4; b++) {
    uint32_t data = 0x40 + 4 * b, ro = 0x60 + 4 * b, dirm = 0x204 + 0x40 * b, oen = 0x208 + 0x40 * b, lsw = 8 * b;
    if (REG(data) || REG(ro) || REG(dirm) || REG(oen)) return 10 * b + 1;
    REG(dirm) = 0xF0u; REG(oen) = 0x30u; REG(data) = 0xA5A5A5A5u; REG(lsw) = 0xFF000011u;
    if (REG(data) != 0xA5A5A511u) return 10 * b + 2;
    if (REG(dirm) != 0xF0u || REG(oen) != 0x30u) return 10 * b + 3;
    if (REG(ro) != 0u) return 10 * b + 4;
  }
  return 0;
}`;
  const r = await run(src, 1e8, { terminal: false });
  assert.deepEqual([r.ps.finished, r.sim.log.map((m) => [m.node, m.kind, m.text])], [null, [['zybo_ps', 'info', 'its program returned 0']]]);
});

test('#4689 the PS\'s program\'s end and errors: returned (info), an address with no register (error, the node stopped), not a .c', async () => {
  const ret = await run('int main(void) { return 3; }', 1e8, { terminal: false });
  assert.deepEqual(ret.sim.log.map((m) => [m.node, m.kind, m.text]), [['zybo_ps', 'info', 'its program returned 3']]);
  const bad = await run('#include <stdint.h>\nint main(void) { return (int)*(volatile uint32_t *)0xF8000100; }', 1e8, { terminal: false });
  assert.deepEqual([bad.ps.finished, bad.sim.log.map((m) => [m.kind, m.text])], ['error', [['error', 'its program: the program reads 0xF8000100, where the PS\'s model has no register (its UART1, GPIO banks 0, 2 and 3 and M_AXI_GP0\'s window 0x40000000 to 0x7FFFFFFF are simulated)']]]);
  const syntax = await run('int main(void) { return }', 1e8, { terminal: false });
  assert.equal(syntax.ps.finished, 'error');
  assert.match(syntax.sim.log[0].text, /^its program: line 1: /);
  await prepareZynqPs(['zybo_ps']);
  const py = new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo/ps/main.py', data: '' } });
  made.push(py);
  assert.deepEqual([py.finished, py.messages().map((m) => m.text)], ['error', ['its program zybo/ps/main.py is not a .c']]);
  // (its fidelity notes, the node contract's: what it models, approximates and omits, #5499)
  assert.deepEqual([fidelityProblem(py.fidelity), py.fidelity.map((f) => f.kind)], [null, ['models', 'approximates', 'omits']]);
  assert.throws(() => new ZynqPsNode({ id: 'other_ps', ps: PS, program: { name: 'a.c', data: '' } }), /other_ps: its PS's engine not started \(prepareZynqPs first\)/);
});

test('#4689 the plan: a Zynq node with a PS program, its PS a node of its own (<id>_ps), its UART\'s wires to the terminal; with none, no PS, no wires', () => {
  // (its bench a node of its System, #6477: its circuit read, its cables its links as the run takes them, core/bench-run.js)
  const circuits = { bench: normalizeCircuit(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/uart-zynq/bench/bench.circ.json'), 'utf8'))) };
  const sys = withCableLinks(readBenchModel(exampleSystemText('uart-zynq')).system, circuits, { isBoard: (t) => isNodePart(partDef(t)) });
  const ports = { leds: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'sw', dir: 'in', width: 3 }, { name: 'led', dir: 'out', width: 4 }] };
  const p = systemPlan(sys, { ports, circuits });
  assert.equal(psNodeId('zybo'), 'zybo_ps');
  assert.deepEqual([p.errors, p.ps], [[], [{ id: 'zybo_ps', node: 'zybo', program: 'zybo/ps/main.c' }]]);
  assert.deepEqual(p.wires.map((w) => [w.from, w.to, w.kind, w.baud]), [['zybo_ps.tx', 'term.rx', 'uart', 115200], ['term.tx', 'zybo_ps.rx', 'uart', 115200]]);
  const none = systemPlan({ ...sys, nodes: [{ ...sys.nodes[0], ps: undefined }, sys.nodes[1]] }, { ports });
  assert.deepEqual([none.ps, none.wires], [[], []]);
});

test('#4689 where a Zynq\'s PS cannot run: no SharedArrayBuffer, or a page not cross-origin isolated, said', () => {
  assert.equal(zynqPsProblem({ SharedArrayBuffer }, true), null);
  assert.equal(zynqPsProblem({ SharedArrayBuffer, crossOriginIsolated: true }, false), null);
  assert.equal(zynqPsProblem({}, false), 'a Zynq\'s PS runs in a page cross-origin isolated: the page is not cross-origin isolated: its server sent no Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy, or the browser refused them');
  assert.equal(zynqPsProblem({ SharedArrayBuffer, location: { protocol: 'file:' } }, false), 'a Zynq\'s PS runs in a page cross-origin isolated: the page is opened from a file, which cannot be cross-origin isolated: open the site or the local server');
});

test('#4689 the PS as the map\'s slave (part 5c): a write its register\'s pins at its time, a strobe one FCLK0 clock; reads rw as written, wo 0, ro the module\'s pins; a word with no register said', async () => {
  const regs = [{ name: 'enable', addr: 0, width: 1, access: 'rw', reset: 0 }, { name: 'period', addr: 4, width: 32, access: 'rw', reset: 5 },
    { name: 'count', addr: 8, width: 16, access: 'ro' }, { name: 'clear', addr: 12, width: 1, access: 'wo', reset: 0, strobe: true }];
  const src = ['#include <stdint.h>', '#define R(o) (*(volatile uint32_t *)(0x40000000u + (o)))',
    'int main(void) { uint32_t p0 = R(4); R(12) = 1; R(4) = 10; R(0) = 1; uint32_t c = R(8), p = R(4), w = R(12), u = R(0x100); R(0x104) = 1;',
    '  R(4) = c * 100000 + p * 1000 + w * 100 + u * 10 + p0; return 0; }'].join('\n');
  await prepareZynqPs(['zybo_ps']);
  const node = new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo/ps/main.c', data: src }, pl: { regs, fclkHz: 50e6 } });
  made.push(node);
  assert.deepEqual([node.inputs, node.outputs.length], [['rx', ...Array.from({ length: 16 }, (_, i) => `count[${i}]`)], 1 + 1 + 1 + 32 + 1 + 1]);
  // (the module's count, 7, on the node's inputs)
  for (let i = 0; i < 16; i++) node.setPin(`count[${i}]`, (7 >> i) & 1);
  const out = node.advanceTo(1e8);
  const bits = (pin) => out.filter((c) => c.pin === pin);
  const period = Array.from({ length: 32 }, (_, i) => `period[${i}]`);
  // (period's reset, 5, on its pins from 0; then 10; then the reads' sum)
  const valueAt = (t) => period.reduce((v, p, i) => { const c = out.filter((x) => x.pin === p && x.t <= t).at(-1); return v + (c?.value ? 2 ** i : 0); }, 0);
  assert.equal(valueAt(0), 5);
  const last = out.at(-1).t;
  assert.equal(valueAt(last), 7 * 100000 + 10 * 1000 + 0 + 0 + 5);
  assert.deepEqual(bits('enable').map((c) => c.value), [1]);
  // (the strobe: clear_wr high one clock of FCLK0, 20 ns, with clear's bit)
  const wr = bits('clear_wr');
  assert.deepEqual([wr.map((c) => c.value), wr[1].t - wr[0].t, bits('clear').map((c) => [c.t, c.value])], [[1, 0], 20000, [[wr[0].t, 1]]]);
  assert.ok(out.every((c, i) => i === 0 || c.t >= out[i - 1].t), 'in time order');
  assert.deepEqual(node.messages().map((m) => [m.kind, m.text]), [
    ['warning', 'its program reads 0x40000100, where the PS–PL register map has no register: read as 0'],
    ['warning', 'its program writes 0x40000104, where the PS–PL register map has no register: written to nothing'],
    ['info', 'its program returned 0']]);
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Benches of a Zynq's PS program run whole, all they gave as data (#10198, test/zynq-run-ahead.test.js): every pin's changes
// and their times, what the terminal received, every message, every stop. `loopBench`: a program beside a stub of the PL and an
// Arduino whose interrupt answers it, a breakpoint in its routine when asked; `folderBench`: a project's folder, its PL
// compiled; `randomProgram`: a program of the PS's registers, by its seed.
import fs from 'node:fs';
import path from 'node:path';
import '../server/zynq-ps-spawn.js';
import { prepareZynqPs, ZynqPsNode } from '../core/bench-sim-zynq.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { avrAssemble } from '../core/avr-asm.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { readBench } from '../core/grade-bench-format.js';
import { withNodePins } from '../core/bench-constraints.js';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { netlistOf } from '../core/compiled-sim.js';
import { compile, elaborate } from '../core/compile.js';
import { ucfPort } from '../core/board-constraints.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';

const PS = psOfBoard('zybo-z7', '20');
export const REGS = [{ name: 'level', addr: 0, width: 4, access: 'rw', reset: 5 }, { name: 'count', addr: 4, width: 16, access: 'ro' }, { name: 'clear', addr: 8, width: 1, access: 'wo', reset: 0, strobe: true }];

// the PL's stub: a counter of 1 µs, cleared by its strobe, its bits on the ro register's pins; the level's bits given back late
class PlStub {
  constructor() { this.inputs = ['clear_wr', 'level[0]', 'level[1]']; this.outputs = [...Array.from({ length: 16 }, (_, i) => `count[${i}]`), 'echo']; this.now = 0; this.n = 0; this.next = 1e6; this.v = new Map(); this.later = []; this.finished = null; }
  value(p) { return this.v.get(p) ?? 0; }
  setPin(p, x) { if (p === 'clear_wr' && x) this.n = 0; if (p === 'level[0]') this.later.push({ t: this.now + 700e3, x: x ? 1 : 0 }); }
  nextEventTime() { return Math.min(this.next, this.later[0]?.t ?? Infinity); }
  advanceTo(t) {
    const out = [], put = (pin, at, value) => { if (this.value(pin) !== value) { this.v.set(pin, value); out.push({ pin, t: at, value }); } };
    while (this.nextEventTime() <= t) {
      const at = this.nextEventTime();
      if (this.later[0]?.t === at) put('echo', at, this.later.shift().x);
      else { this.n = (this.n + 1) & 0xffff; this.next += 1e6; for (let i = 0; i < 16; i++) put(`count[${i}]`, at, (this.n >> i) & 1); }
    }
    this.now = t;
    return out;
  }
  messages() { return []; }
}

// the Arduino: an interrupt at each change of D2 (the PS's EMIO line 0) inverts D8, which the PS reads (its line 1)
const ISR = `rjmp main
.org PCINT2addr
 rjmp isr
.org 0x40
isr: inc r20
 sbi PINB, 0
 reti
main: ldi r16, 4
 sts PCMSK2, r16
 sts PCICR, r16
 sbi DDRB, 0
 sei
loop: rjmp loop`;

/** The run of `source` to `until` (ps), the engine `ahead` ps ahead (or the PS's node `make` gives, #4690): { levels, received, log, stops, now, finished }. */
export async function loopBench(source, until, { ahead = ZynqPsNode.ahead, breaks = false, name = 'zybo/ps/main.c', make = (o) => new ZynqPsNode(o) } = {}) {
  const was = ZynqPsNode.ahead;
  ZynqPsNode.ahead = ahead;
  let ps = null;
  try {
    await Promise.all([prepareZynqPs(['ps']), loadAvr8js()]);
    const sim = new SystemSim(), a = avrAssemble(ISR, { file: 'p.asm' });
    if (a.errors.length) throw new Error(JSON.stringify(a.errors));
    const emio = [{ line: 0, dir: 'out' }, { line: 1, dir: 'in' }, { line: 33, dir: 'in' }, { line: 5, dir: 'inout' }];
    ps = sim.addNode('ps', make({ id: 'ps', ps: PS, program: { name, data: source }, pl: { regs: REGS, fclkHz: 50e6 }, emio }));
    sim.addNode('pl', new PlStub());
    sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: a.hex, breaks: breaks ? [{ addr: a.labels.isr, file: 'p.asm', line: 5 }] : [] } }));
    const term = sim.addNode('term', new TerminalNode({ baud: 115200, frame: '8N1' }));
    sim.link({ from: 'ps.tx', to: 'term.rx', kind: 'uart', baud: 115200 });
    for (const p of ['clear_wr', 'level[0]', 'level[1]']) sim.link({ from: `ps.${p}`, to: `pl.${p}` });
    for (let i = 0; i < 16; i++) sim.link({ from: `pl.count[${i}]`, to: `ps.count[${i}]` });
    sim.link({ from: 'pl.echo', to: 'ps.emio_33' });
    sim.link({ from: 'ps.emio_0', to: 'uno.D2' });
    sim.link({ from: 'uno.D8', to: 'ps.emio_1' });
    for (const n of ['ps', 'pl', 'uno']) sim.record(n);
    const stops = [];
    for (sim.run(until); sim.stopped && stops.length < 200; sim.run(until)) { stops.push([sim.stopped.t, sim.stopped.pc, sim.now]); sim.resume(); }
    return { levels: Object.fromEntries(sim.recorded), received: term.received, log: sim.log, stops, now: sim.now, finished: sim.finished, windows: sim.stats };
  } finally { ps?.dispose(); ZynqPsNode.ahead = was; }
}

const HEAD = `#include <stdint.h>
#define R(a) (*(volatile uint32_t *)(a))
#define UART(o) R(0xE0001000u + (o))
#define PL(o) R(0x40000000u + (o))
#define GPIO(o) R(0xE000A000u + (o))
static uint32_t s = 1;
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
static void hex(uint32_t v) { for (int i = 12; i >= 0; i -= 4) put("0123456789abcdef"[(v >> i) & 15]); put('\\n'); }
static void wait(int n) { for (volatile int i = 0; i < n; i++) { } }
int main(void) {
  UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 0x14;
  GPIO(0x204) = 0x80; GPIO(0x208) = 0x80; GPIO(0x284) = 0x21; GPIO(0x288) = 0x21;
`;
/** A program of the PS's pins, its UART, its registers in the PL and its EMIO lines, by its `seed`: some end, some stop at an
 *  address with no register. */
export function randomProgram(seed) {
  let x = seed * 2654435761 >>> 0 || 1;
  const rnd = (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
  const one = [
    () => 'GPIO(0x40) ^= 0x80;', () => 'GPIO(0x48) ^= 1;', () => `GPIO(0x48) = ${rnd(64)};`, () => 'GPIO(0x288) ^= 0x20;',
    () => `PL(0) = ${rnd(16)};`, () => 'PL(8) = 1;', () => 's += PL(4);', () => 's = s * 3 + PL(0);', () => 's += GPIO(0x68) * 7;', () => 's ^= GPIO(0x6C);',
    () => 'hex(s);', () => `put('${'abcdef'[rnd(6)]}');`, () => `wait(${1 + rnd(rnd(3) ? 60 : 3000)});`, () => `s += PL(${4 * (3 + rnd(4))});`,
    () => `{ uint32_t c = PL(4); while (PL(4) == c) { } }`, () => `for (int k = 0; k < ${2 + rnd(20)}; k++) { GPIO(0x48) ^= 1; s += GPIO(0x68); }`,
    () => `if (s & ${1 << rnd(4)}) { PL(0) = s; } else { GPIO(0x40) ^= 0x80; }`, () => `UART(0x18) = ${rnd(2) ? 124 : 62};`,
  ];
  const body = Array.from({ length: 6 + rnd(14) }, () => `    ${one[rnd(one.length)]()}`).join('\n');
  const end = [`return ${rnd(9)};`, 'R(0xF8000000u) = 1;', 'for (;;) { }', 'for (;;) { GPIO(0x48) ^= 1; wait(40); }'][rnd(4)];
  return `${HEAD}  for (int i = 0; i < ${1 + rnd(12)}; i++) {\n${body}\n  }\n  ${end}\n}\n`;
}

/** The bench of the project in `dir` run for `ms`, its PS's program changed by `edit`, its device by `node`, an input driven at a time in ms (`drive`): { levels, received, report }. */
export async function folderBench(dir, ms, { ahead = ZynqPsNode.ahead, edit = (s) => s, node: more = {}, files: extra = {}, drive = [] } = {}) {
  const was = ZynqPsNode.ahead;
  ZynqPsNode.ahead = ahead;
  let r = null;
  try {
    const files = Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
    Object.assign(files, extra);
    const file = 'bench/bench.circ.json', sys = withNodePins(readBench(files[file], file, new Map(Object.entries(files))).system, files).system;
    Object.assign(sys.nodes.find((n) => n.ps), more);
    const ps = sys.nodes.find((n) => n.ps).ps, tops = {};
    files[ps] = edit(files[ps]);
    for (const n of sys.nodes.filter((x) => x.kind === 'fpga')) tops[n.module] = elaborate(compile(Object.entries(files).filter(([f]) => f.startsWith(`${n.id}/`) && /\.(vhd|v)$/.test(f)).map(([f, text]) => ({ path: f, lang: /\.v$/.test(f) ? 'verilog' : 'vhdl', text }))), n.module);
    r = await prepareSystem(sys, { ports: Object.fromEntries(Object.entries(tops).map(([m, d]) => [m, d.top.ports.map(ucfPort).map((p) => ({ name: p.name, dir: p.dir, width: p.width }))])),
      yosys: yosysNode, firmware: async (p) => files[p], circuit: async () => files[file], nodeFiles: async () => Object.keys(files), netlist: async (n) => netlistOf(tops[typeof n === 'string' && tops[n] ? n : Object.keys(tops)[0]], { run: yosysNode }) });
    if (r.error) throw new Error(r.error);
    for (const n of r.sim.nodes.keys()) r.sim.record(n);
    for (const [at, node, pin, value] of drive) r.sim.at(at * 1e9, () => r.sim.nodes.get(node).setPin(pin, value));
    r.sim.run(ms * 1e9);
    return { levels: Object.fromEntries(r.sim.recorded), received: Object.fromEntries([...r.terminals].map(([id, t]) => [id, t.received])), log: r.sim.log, now: r.sim.now, report: systemReport(r) };
  } finally { if (r?.sim) disposeSystem(r); ZynqPsNode.ahead = was; }
}

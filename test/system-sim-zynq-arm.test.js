// A System's Zynq PS run instruction by instruction in the scheduler (#4690, core/bench-sim-zynq-arm.js): the device's
// `psEngine: 'arm'`. Its pins against the C interpreter's node on the same source (core/bench-sim-zynq.js): the bytes a
// terminal decodes, LD4's changes, a register map's pins, the EMIO lines; the run the same in any windows and after a
// restore; its end, its exceptions and its errors said. The setting: read, kept, set and refused, in the plan and the
// summary; its translations. The compiled program checked against its sources: never one of other sources run.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../server/zynq-ps-spawn.js';
import './ui/core-hooks.js';
import { ZynqPsArmNode } from '../core/bench-sim-zynq-arm.js';
import { prepareZynqPs, ZynqPsNode } from '../core/bench-sim-zynq.js';
import { fidelityProblem } from '../core/bench-contract.js';
import { loadKinds, nodeKind } from '../core/bench-kinds.js';
import { systemPlan } from '../core/bench-build.js';
import { psBuilt, psRecord, psProgram } from '../core/zynq-ps-compile.js';
import { psOfBoard, psSummary } from '../core/zynq-ps.js';
import { NODE_FIELDS, setNodeProps } from '../core/bench-node.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';
import { build as assemble } from './cortexa-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;

const PS = psOfBoard('zybo-z7', '20');
const HELLO = fs.readFileSync(new URL('../examples/uart-zynq/zybo/ps/main.c', import.meta.url), 'utf8').replace(/20000000u/g, '2000u');
const made = [];
after(() => { for (const n of made) n.dispose(); });
const arm = (data, o = {}) => new ZynqPsArmNode({ id: 'zybo_ps', ps: PS, program: { name: 'out/zybo.elf', data }, ...o });
async function interpreted(data, o = {}) {
  await prepareZynqPs(['zybo_ps']);
  const n = new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo/ps/main.c', data }, ...o });
  made.push(n);
  return n;
}
// a node run to `until` (ps) by windows of `step`: its changes, its messages
function run(node, until, step = 1e6) {
  const out = [];
  for (let at = step; at < until + step; at += step) out.push(...node.advanceTo(Math.min(at, until)));
  return { out, said: node.messages().map((m) => [m.kind, m.text]) };
}
const values = (out, pin) => out.filter((c) => c.pin === pin).map((c) => c.value);

test('#4690 the ARM engine in the scheduler: uart-zynq\'s hello on a terminal and LD4\'s changes, the interpreter\'s; no message', async () => {
  const elf = await compilePs(HELLO), seen = [];
  for (const node of [arm(elf), await interpreted(HELLO)]) {
    const sim = new SystemSim();
    sim.addNode('zybo_ps', node);
    const term = sim.addNode('term', new TerminalNode({ baud: 115200, frame: '8N1' }));
    sim.link({ from: 'zybo_ps.tx', to: 'term.rx', kind: 'uart', baud: 115200 });
    sim.run(6e9);
    assert.deepEqual([sim.log, node.finished, term.received.some((b) => b.error)], [[], null, false]);
    seen.push(String.fromCharCode(...term.received.map((b) => b.byte)));
  }
  assert.deepEqual(seen, Array(2).fill('Hello from the Cortex-A9 of Digilent Zybo Z7\r\n'));
  const a = run(arm(elf), 1e9), c = run(await interpreted(HELLO), 1e9), n = 6;
  assert.deepEqual([values(a.out, 'LD4').slice(0, n), a.said, c.said], [[1, 0, 1, 0, 1, 0], [], []]);
  assert.deepEqual(values(a.out, 'LD4').slice(0, n), values(c.out, 'LD4').slice(0, n));
  assert.ok(a.out.every((x, i) => !i || x.t >= a.out[i - 1].t), 'in time order');
});

const REGS = [{ name: 'enable', addr: 0, width: 1, access: 'rw', reset: 0 }, { name: 'period', addr: 4, width: 32, access: 'rw', reset: 5 },
  { name: 'count', addr: 8, width: 16, access: 'ro' }, { name: 'clear', addr: 12, width: 1, access: 'wo', reset: 0, strobe: true }];
const REG_PROGRAM = `#include <stdint.h>
#define R(o) (*(volatile uint32_t *)(0x40000000u + (o)))
int main(void) { uint32_t p0 = R(4); R(12) = 1; R(4) = 10; R(0) = 1; uint32_t c = R(8), p = R(4), w = R(12), u = R(0x100); R(0x104) = 1;
  R(4) = c * 100000 + p * 1000 + w * 100 + u * 10 + p0; return 0; }
`;
test('#4690 the PS–PL registers: each pin\'s changes, the reads and the two warnings the interpreter\'s; a strobe one FCLK0 clock', async () => {
  const pl = { regs: REGS, fclkHz: 50e6 }, got = [];
  for (const node of [arm(await compilePs(REG_PROGRAM), { pl }), await interpreted(REG_PROGRAM, { pl })]) {
    for (let i = 0; i < 16; i++) node.setPin(`count[${i}]`, (7 >> i) & 1);
    const { out, said } = run(node, 1e8);
    const up = out.filter((c) => c.pin === 'clear_wr');
    assert.deepEqual([up.map((c) => c.value), up[1].t - up[0].t], [[1, 0], 20000]);
    const period = Array.from({ length: 32 }, (_, i) => values(out, `period[${i}]`));
    assert.equal(period.reduce((v, p, i) => v + (p.at(-1) ? 2 ** i : 0), 0), 7 * 100000 + 10 * 1000 + 5);
    got.push([period, values(out, 'enable'), said.filter(([k]) => k !== 'info')]);
  }
  assert.deepEqual(got[0], got[1]);
  assert.deepEqual(got[0][2].map(([k, x]) => [k, /its program (reads|writes) 0x4000010\d, where the PS–PL register map has no register/.test(x)]), [['warning', true], ['warning', true]]);
});

const LINES = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(0xE000A000 + (a)))
int main(void) {
  REG(0x204 + 0x80) = 0x5; REG(0x208 + 0x80) = 0x5;   /* lines 0 and 2 driven */
  REG(0x48) = 4;                                      /* line 2, both ways, at 1: read back at once */
  uint32_t in = REG(0x68);
  REG(0x48) = ((in >> 1) & 1) & ((in >> 2) & 1);      /* line 0: line 1 and line 2 */
  REG(0x208 + 0x80) = 0x1;                            /* line 2 released */
  return 0;
}
`;
test('#4690 the EMIO lines: an input read, a line both ways read as just driven, then floating; the interpreter\'s changes', async () => {
  const emio = [{ line: 0, dir: 'out' }, { line: 1, dir: 'in' }, { line: 2, dir: 'inout' }], got = [];
  for (const node of [arm(await compilePs(LINES), { emio }), await interpreted(LINES, { emio })]) {
    node.setPin('emio_1', 1);
    const { out } = run(node, 1e8);
    got.push([values(out, 'emio_0'), values(out, 'emio_2')]);
  }
  assert.deepEqual(got[0], got[1]);
  assert.deepEqual(got[0], [[1], [0, 1, 0, null]]);
});

test('#4690 the run the same in windows of any length, and after its state is saved and restored', async () => {
  const elf = await compilePs(HELLO);
  assert.deepEqual(run(arm(elf), 3e8, 777777).out, run(arm(elf), 3e8, 3e8).out);
  const node = nodeKind('zynq-ps-arm').create({ id: 'zybo_ps', node: 'zybo', engine: 'arm' },
    { sys: { nodes: [{ id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20' }] }, firmware: { zybo_ps: { name: 'a.elf', data: elf } } }).node;
  node.run(1e8, []);
  const s = node.save(), first = node.run(3e8, []).outputs;
  node.restore(s);
  assert.ok(first.length > 4);
  assert.deepEqual([node.run(3e8, []).outputs, fidelityProblem(node.fidelity), node.fidelity.map((f) => f.kind)], [first, null, ['models', 'approximates', 'omits']]);
});

test('#4690 its end and its errors: a wait after main, no message; an address with no register, an instruction it has not, its address said; an exception a warning; no ELF', async () => {
  const end = async (src, ns = 1e5) => { const n = arm(await (typeof src === 'string' ? compilePs(src) : src)); return [run(n, ns * 1000).said, n.finished]; };
  assert.deepEqual(await end('int main(void) { return 3; }\n'), [[], null]);
  const [bad, how] = await end('#include <stdint.h>\nint main(void) { return (int)*(volatile uint32_t *)0xF8000100; }\n');
  assert.equal(how, 'error');
  assert.match(bad[0][1], /^its program: the program reads 0xF8000100, where the PS's model has no register \(.+\), by the instruction at 0x[0-9A-F]{8}$/);
  assert.equal(bad.length, 1);
  const asm = (body) => assemble({ asm: `.global _start\n_start:\n${body}\n` });
  // (a VADD.F32, no floating point in the engine)
  const [vfp, stopped] = await end(asm(' nop\n .word 0xEE300A00\n b .'));
  assert.equal(stopped, 'error');
  assert.equal(vfp.length, 1);
  assert.match(vfp[0][1], /^its program: .*0x0*4\b/i);
  // (an SDIV, undefined on the A9: its vector, 4, a wait for ever; an SVC, the program's own call: no message)
  const [udf, on] = await end(asm(' b 1f\n b .\n b .\n b .\n1: .word 0xE710F110\n b .'));
  assert.deepEqual([udf, on], [[['warning', 'its program: undefined instruction: SDIV, which the Cortex-A9 does not have, at 0x00000010']], null]);
  assert.deepEqual(await end(asm(' b 1f\n b .\n b .\n b .\n1: svc #1\n b .')), [[], null]);
  const none = arm(new Uint8Array(8));
  assert.equal(none.finished, 'error');
  assert.match(none.messages()[0].text, /^its program out\/zybo\.elf: its ELF: /);
  assert.deepEqual(none.advanceTo(1e6), []);
});

const N = { id: 'zybo', kind: 'fpga', module: 'leds', board: 'zybo-z7', variant: '20', lang: 'vhdl', ps: 'zybo/ps/main.c', interfaces: [] };
test('#4690 the setting: the plan\'s engine, no Worker made for it; the summary; a device\'s field', async () => {
  const ports = { leds: [{ name: 'clk', dir: 'in', width: 1 }] }, plan = (x) => systemPlan({ name: 's', nodes: [{ ...N, ...x }], links: [] }, { ports }).ps;
  assert.deepEqual([plan({ psEngine: 'arm' }), plan({})], [[{ id: 'zybo_ps', node: 'zybo', program: 'zybo/ps/main.c', engine: 'arm' }], [{ id: 'zybo_ps', node: 'zybo', program: 'zybo/ps/main.c' }]]);
  await loadKinds({ nodes: [{ ...N, psEngine: 'arm' }] });
  assert.throws(() => new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'a.c', data: '' } }), /engine not started/);
  assert.match(psSummary({ ...N, psEngine: 'arm' }), /, FCLK0 50 MHz, simulated as compiled ARM code$/);
  assert.match(psSummary(N), /, FCLK0 50 MHz$/);
  assert.ok(NODE_FIELDS.fpga.includes('psEngine') && !NODE_FIELDS.mcu.includes('psEngine') && typeof setNodeProps === 'function');
  assert.deepEqual(['PS program simulated as', 'Interpreted C', 'Compiled ARM code'].map((x) => t(x)), ['Programa do PS simulado como', 'C interpretado', 'Código ARM compilado']);
});

test('#4690 the compiled program of a run: its sources as they were compiled, else refused with the file and the reason, in both languages', async () => {
  const files = { 'zybo/ps/main.c': 'int main(void) { return 0; }\n', 'zybo/ps/a.h': '#define A 1\n' };
  const ELF = 'build/nodes/zybo/ps/out/zybo.elf', REC = 'build/nodes/zybo/ps/built-from.json';
  const read = (all) => async (f) => { if (!(f in all)) throw new Error(`no ${f}`); return all[f]; };
  const built = (all) => psBuilt(N, Object.keys(all).filter((f) => !f.startsWith('build/')), read(all));
  const record = JSON.stringify(await psRecord(psProgram(N, Object.keys(files)), read(files)));
  const all = { ...files, [ELF]: new Uint8Array([1]), [REC]: record };
  assert.deepEqual(await built(all), { name: ELF, data: new Uint8Array([1]) });
  const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([f]) => f !== k));
  const pre = "zybo: its PS's compiled program ", again = ': Compile PS Program, then run it again';
  const pt = 'zybo: o programa compilado do seu PS ', outra = ': Compilar o Programa do PS e correr outra vez';
  for (const [x, en, br] of [[files, 'is not there yet', 'ainda não existe'], [without(all, REC), 'has no record of its sources', 'não tem registo das suas fontes'],
    [{ ...all, 'zybo/ps/a.h': '#define A 2\n' }, 'is out of date (zybo/ps/a.h changed)', 'está desatualizado (zybo/ps/a.h mudou)'],
    [{ ...all, 'zybo/ps/b.c': '' }, 'is out of date (zybo/ps/b.c is new)', 'está desatualizado (zybo/ps/b.c é novo)'],
    [without(all, 'zybo/ps/a.h'), 'is out of date (zybo/ps/a.h was removed)', 'está desatualizado (zybo/ps/a.h foi retirado)']]) {
    const { error } = await built(x);
    assert.equal(error, `${pre}${en}${again}`);
    assert.equal(t(error), `${pt}${br}${outra}`);
  }
  assert.deepEqual(await built({ 'zybo/leds.vhd': '' }), { error: "zybo: no C in its zybo/ps/ (its PS program: a .c, Add Source's PS Program)" });
});

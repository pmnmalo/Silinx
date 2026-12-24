// The instruction view of a Zynq's compiled PS program (#4690: core/zynq-ps-code.js, its debugger's step and breakpoints by
// instruction): the whole program's listing against LLVM's objdump, an independent reader of the same ELF (its A32 code, its
// Thumb code with an IT block, the constants among them, the places its branches go to); a listing in the middle of it the same
// lines; an instruction the disassembler has not, a branch into the middle of one, code the program changed; a step of one
// instruction, into a call, an exception and a loop of one instruction; breakpoints by address, for their run alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { commands } from '@silinx/clang-arm';
import { ZynqPsArmNode } from '../core/bench-sim-zynq-arm.js';
import { psNodeDebug } from '../core/zynq-ps-debug.js';
import { PsCode, codeText } from '../core/zynq-ps-code.js';
import { nodeBreaks, stopText } from '../core/bench-breaks.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { OCM } from '../core/zynq-ps-compile.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const PS = psOfBoard('zybo-z7', '20'), FILE = 'zybo/ps/main.c', NODE = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20', ps: FILE };
const MAIN = `#include <stdint.h>
volatile uint32_t count, flag;
const volatile uint32_t table[2] = { 0x12345678, 7 };
__attribute__((noinline)) void bump(uint32_t n) {
  count += n * 0x01234567u;
}
__attribute__((noinline, target("thumb"))) uint32_t pick(uint32_t a, uint32_t b) {
  uint32_t r;
  __asm volatile ("cmp %1, %2\\n ite hi\\n addhi %0, %1, #1\\n subls %0, %2, #1" : "=r" (r) : "r" (a), "r" (b) : "cc");
  return a > b ? r : r + 0x7654321u;
}
int main(void) {
  for (;;) {
    bump(3);
    flag = pick(count, table[1]);
  }
}
`;
const built = new Map();
const elfOf = async (c) => { if (!built.has(c)) built.set(c, await compilePs(c)); return built.get(c); };
async function engine(c, breakpoints = []) {
  const data = await elfOf(c), d = psNodeDebug(NODE, [FILE], data);
  return { d, data, e: new ZynqPsArmNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo.elf', data, vars: d.vars, debug: d, breaks: nodeBreaks(d, breakpoints.map((line) => ({ file: FILE, line }))) } }) };
}

/** LLVM's lines of the code: [{ addr, word, text, label }], its comments of a number left out. */
async function objdump(elf) {
  let out = '', label = null;
  const d = new TextDecoder(), rows = [];
  await commands.objdump(['-d', '--mcpu=cortex-a9', 'a.elf'], { 'a.elf': elf }, { stdout: (b) => { if (b) out += d.decode(b, { stream: true }); }, stderr: () => {} });
  for (const l of out.split('\n')) {
    const name = /^[0-9a-f]{8} <(.+)>:$/.exec(l), m = /^\s*([0-9a-f]+): ([0-9a-f ]+?)\s*\t(.*)$/.exec(l);
    if (name) label = name[1];
    if (!m) continue;
    // (a constant's bytes in the order they are in the memory; a 32-bit Thumb instruction's halves apart)
    const data = /^\.(word|byte|short)/.test(m[3]);
    rows.push({ addr: parseInt(m[1], 16), word: data ? m[2].split(' ').reverse().join('') : m[2].replace(' ', ''), text: plain(m[3]), label });
    label = null;
  }
  return rows;
}
const plain = (t) => t.replace(/\s*@ (imm = )?#.*$/, '').replace(/\s*@ imm = .*$/, '').replace(/\s+/g, ' ').trim().replace(/#(-?)(0x[0-9a-f]+|\d+)/g, (_, s, n) => `#${s}${Number(n)}`);
const same = (rows) => rows.map(({ addr, word, text, label }) => ({ addr, word, text: plain(text), label }));

test('#4690 the listing of a program is objdump\'s: A32, Thumb and constants, in the middle of it too', async () => {
  const { e, data } = await engine(MAIN), want = await objdump(data), code = e.psCode();
  assert.ok(want.length > 50 && want.some((r) => r.text.startsWith('.word')) && want.some((r) => r.text.startsWith('ite hi')) && want.some((r) => r.label === 'pick'), want.map((r) => r.text).join('\n'));
  assert.deepEqual(same(code.rows(0, { before: 0, after: want.length })), want);
  const thumb = (a) => code.regionAt(a).kind === 't';
  // (from every instruction out of an IT block, 5 before it and 5 after it)
  let block = 0;
  want.forEach((r, k) => {
    const inside = block > 0;
    block = /^it[te]* /.test(r.text) ? r.text.indexOf(' ') - 1 : Math.max(0, block - 1);
    if (code.regionAt(r.addr).kind === 'd' || inside) return;
    const rows = code.rows(r.addr, { thumb: thumb(r.addr), before: 5, after: 5 });
    assert.deepEqual(same(rows), want.slice(Math.max(0, k - 5), k + 6), r.addr.toString(16));
    assert.deepEqual(rows.filter((x) => x.pc).map((x) => x.addr), [r.addr]);
  });
  // (where an instruction starts: objdump's addresses of one, no other)
  const starts = new Set(want.filter((r) => !/^\./.test(r.text)).map((r) => r.addr));
  for (let a = 0; a < want.at(-1).addr + 8; a++) assert.equal(code.starts(a), starts.has(a), a.toString(16));
  assert.deepEqual([code.starts(1.5), code.starts(-4), code.starts(OCM.end)], [false, false, false]);
});

test('#4690 the listing: a floating-point instruction as its word; from the middle of an instruction on; the memory as it is now; none out of the memory', async () => {
  const { e } = await engine(MAIN), code = e.psCode(), bump = code.labels.find((l) => l.name === 'bump').addr, pick = code.labels.find((l) => l.name === 'pick').addr;
  e.run.cpu.bus.load(bump, [0x00, 0x0a, 0x30, 0xee]);   // vadd.f32 s0, s0, s0
  const [row] = code.rows(bump, { before: 0, after: 0 });
  assert.deepEqual([row.word, row.text, codeText(row)], ['ee300a00', '.inst 0xee300a00', `0x${bump.toString(16)}: ee300a00  .inst 0xee300a00`]);
  // (Thumb code met in the ARM state, and an address no instruction starts at: read in the processor's state, from there on)
  const as = code.rows(pick, { thumb: false, after: 2 });
  assert.deepEqual([as[0].addr, as[0].pc, as[0].word.length], [pick, true, 8]);
  const odd = code.rows(bump + 2, { thumb: true, after: 1 });
  assert.deepEqual([odd[0].addr, odd[0].pc], [bump + 2, true]);
  assert.deepEqual(code.rows(OCM.end, {}), []);
  assert.deepEqual(new PsCode(new Uint8Array(8), { byte: () => 0, start: 0, end: 64 }).regions, []);
});

const stop = (e) => { const h = e.takeBreak(); return h && { pc: h.pc, line: h.line ?? null, instruction: !!h.instruction }; };
const go = (e, o, t = 1e6) => { assert.equal(e.resume(o), null); e.advanceTo(e.now + t); return stop(e); };

test('#4690 Step Instruction: one instruction each, into a call, as a run with no debugger; in an IT block its conditions; the panel\'s rows', async () => {
  const { e } = await engine(MAIN, [14]), { e: plainRun } = await engine(MAIN);
  e.advanceTo(1e6);
  assert.equal(stop(e).line, 14);
  const cpu = e.run.cpu, other = plainRun.run.cpu, seen = new Set();
  while (other.pc !== cpu.pc) other.step(1);
  for (let k = 0; k < 60; k++) {
    const { code } = e.debugState(), at = code.find((r) => r.pc);
    assert.equal(at.addr, cpu.pc);
    if (/^(addhi|subls)/.test(at.text)) seen.add(at.text.split(' ')[0]);
    const n = cpu.instructions, s = go(e, { mode: 'instruction' });
    other.step(1);
    assert.equal(cpu.instructions, n + 1);
    // (its breakpoint's line at its turn: a stop by line)
    assert.deepEqual([s.pc, s.instruction], [other.pc, !e.dbg.breaks.has(s.pc)]);
    assert.deepEqual([...cpu.r], [...other.r]);
    assert.ok(s.line !== null);
  }
  assert.deepEqual([...seen].sort(), ['addhi', 'subls']);
});

test('#4690 Step Instruction at an SVC goes to its vector; at for (;;) { } one turn; Step Into after it as before', async () => {
  const { e } = await engine('volatile int x;\nint main(void) {\n  x = 1;\n  __asm volatile ("svc #1");\n  for (;;) { }\n}\n', [4]);
  e.advanceTo(1e6);
  assert.equal(stop(e).line, 4);
  assert.deepEqual(go(e, { mode: 'instruction' }), { pc: 8, line: null, instruction: true });
  const { e: f } = await engine('volatile int x;\nint main(void) {\n  x = 1;\n  for (;;) { }\n}\n', [4]);
  f.advanceTo(1e6);
  const { pc } = stop(f), n = f.run.cpu.instructions;
  f.breakAt(pc, false);
  f.dbg.breaks.clear();
  assert.deepEqual(go(f, { mode: 'instruction' }), { pc, line: 4, instruction: true });
  assert.equal(f.run.cpu.instructions, n + 1);
  assert.deepEqual(go(f, { mode: 'into' }), { pc, line: 4, instruction: false });
});

test('#4690 a breakpoint by address: stops at each turn until it is cleared, its line said with it; refused where no instruction starts; the bench\'s run', async () => {
  const { e, d } = await engine(MAIN, [14]), sim = new SystemSim();
  sim.addNode('zybo_ps', e);
  sim.addNode('term', new TerminalNode({ baud: 115200, frame: '8N1' }));
  assert.equal(sim.run(1e9).stopped.line, 14);
  const code = e.psCode(), addr = code.labels.find((l) => l.name === 'bump').addr + 4, name = `0x${addr.toString(16)}`;
  assert.deepEqual(sim.breakAt('zybo_ps', addr + 1), { error: `no instruction of its program starts at 0x${(addr + 1).toString(16)}` });
  assert.deepEqual(sim.breakAt('term', addr), { error: 'term: only a Zynq\'s compiled PS program is stepped by instruction' });
  assert.equal(sim.breakAt('zybo_ps', addr), null);
  e.dbg.breaks.clear();
  for (let k = 0; k < 3; k++) {
    assert.equal(sim.resume({}), null);
    const { stopped } = sim.run(sim.now + 1e9);
    assert.deepEqual([stopped.pc, stopped.line, stopped.instruction], [addr, 5, true]);
    assert.match(stopText(stopped), new RegExp(`^zybo_ps stopped at ${name} \\(zybo/ps/main\\.c:5\\), at .+ µs$|^zybo_ps stopped at ${name} \\(zybo/ps/main\\.c:5\\), at .+ ns$`));
  }
  assert.deepEqual(e.debugState().code.filter((r) => r.stop).map((r) => [r.addr, r.stop]), [[addr, 'address']]);
  assert.equal(sim.breakAt('zybo_ps', addr, false), null);
  sim.resume({});
  assert.equal(sim.run(sim.now + 1e8).stopped, undefined);
  // (a processor with no instruction view: said, still stopped)
  sim.stopped = { node: 'term', pc: 0, t: 0 };
  assert.deepEqual(sim.resume({ mode: 'instruction' }), { error: 'term: only a Zynq\'s compiled PS program is stepped by instruction' });
  assert.ok(d.lines.length);
});

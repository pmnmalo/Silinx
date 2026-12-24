// A Zynq PS's compiled program's debugger (#4690, after #9231's Pico: core/bench-sim-zynq-arm.js, core/zynq-ps-debug.js):
// its ELF's lines by the project's file, its routines, its globals (a constant none); a breakpoint stops before its line's
// first instruction, when a run with none reaches it; Step Into, Over, Out, Run to Cursor, Continue, Pause; its call stack,
// an exception's handler in it; the on-chip memory's rows; its variables and registers at each change; the run's pins the
// same watched, stopped or not; the interpreter's run says its breakpoints are not used; the MCP's simulate, its VCD. The
// programs built by clang as the browser edition builds them. No other warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './ui/core-hooks.js';
import { ZynqPsArmNode } from '../core/bench-sim-zynq-arm.js';
import { psNodeDebug } from '../core/zynq-ps-debug.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { stackText } from '../core/bench-debug.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-ps-debug-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const PS = psOfBoard('zybo-z7', '20'), FILE = 'zybo/ps/main.c';
const NODE = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20', ps: FILE };
const MAIN = `#include <stdint.h>
volatile uint32_t count;
volatile uint8_t flag;
const volatile uint32_t three = 3;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  for (;;) {
    bump(three);
    count ^= 0;
  }
}
`;
const built = new Map();
const elfOf = async (text) => { if (!built.has(text)) built.set(text, await compilePs(text)); return built.get(text); };
/** The node of the program `text`, its breakpoints on the lines `lines`; `plain`: no debug information. */
async function engine(text, { lines = [], plain = false } = {}) {
  const data = await elfOf(text), d = psNodeDebug(NODE, [FILE], data);
  const program = { name: 'out/zybo.elf', data, ...(plain ? {} : { vars: d.vars, debug: d, breaks: nodeBreaks(d, lines.map((line) => ({ file: FILE, line }))) }) };
  return { d, e: new ZynqPsArmNode({ id: 'zybo_ps', ps: PS, program }) };
}
const at = (e) => { const h = e.takeBreak(); return h && [h.line, stackText(e.debugState().stack)]; };
const step = (e, o, t = 1e6) => { assert.equal(e.resume(o), null); e.advanceTo(e.now + t); return at(e); };
const pins = (out) => out.map((o) => `${o.pin}@${o.t}=${o.value}`);
const addrOf = (d, line) => nodeBreaks(d, [{ file: FILE, line }])[0].addr;

test('#4690 what a debugger knows of a PS\'s ELF: its lines, routines and globals, a constant none; the user\'s own startup code, at 0; none for another\'s sources', async () => {
  const { d } = await engine(MAIN);
  assert.deepEqual([d.file, d.code, [...new Set(d.lines.map((l) => l.line))].sort((a, b) => a - b)], [FILE, {}, [6, 7, 8, 9, 11, 12, 10].sort((a, b) => a - b)]);
  assert.deepEqual(d.vars.map((v) => [v.name, v.size]).sort(), [['count', 4], ['flag', 1]]);
  assert.deepEqual(d.routines.map((r) => r.name).sort(), ['bump', 'main']);
  assert.ok(d.lines.every((l) => l.file === FILE && l.addr % 4 === 0));
  // (the user's own startup.S, assembled at 0: its lines too)
  const own = { dir: 'ps', sources: ['ps/main.c', 'ps/startup.S'], units: ['ps/main.c', 'ps/startup.S'], startup: 'ps/startup.S' };
  const S = '  .syntax unified\n  .arm\n  .section .vectors, "ax"\n  .global _start\n_start:\n  ldr sp, =__stack_top\n  bl main\n  b .\n';
  const ownElf = await compilePs(MAIN, { ...own, texts: { 'ps/startup.S': S } });
  const u = psNodeDebug(NODE, [FILE, 'zybo/ps/startup.S'], ownElf);
  assert.deepEqual(u.lines.filter((l) => l.file.endsWith('.S')).map((l) => [l.line, l.addr]), [[6, 0], [7, 4], [8, 8]]);
  const elf = await elfOf(MAIN);
  assert.equal(psNodeDebug(NODE, ['zybo/ps/other.c'], elf), null);
  assert.equal(psNodeDebug(NODE, [], elf), null);
  assert.equal(psNodeDebug(NODE, [FILE], new Uint8Array(60)), null);
});

test('#4690 a breakpoint on a C line: stopped before its first instruction, when a run with none reaches it; Over, Out, Into, Continue, Run to Cursor, Pause; its call stack, its memory, its registers', async () => {
  const { e, d } = await engine(MAIN, { lines: [6] });
  e.advanceTo(1e6);
  const hit = e.takeBreak();
  assert.deepEqual([hit.file, hit.line, hit.pc, e.takeBreak()], [FILE, 6, addrOf(d, 6), null]);
  const { cpu, model } = (await engine(MAIN, { plain: true })).e.run;
  while (cpu.pc !== hit.pc) cpu.step();
  assert.equal(hit.t, Math.round(cpu.cycles * model.cyclePs));
  const main = 'main (zybo/ps/main.c:11)';
  assert.equal(stackText(e.debugState().stack), `bump (zybo/ps/main.c:6) ← ${main}`);
  assert.deepEqual(step(e, { mode: 'over' }), [7, `bump (zybo/ps/main.c:7) ← ${main}`]);
  assert.deepEqual(step(e, { mode: 'out' }), [12, 'main (zybo/ps/main.c:12)']);
  assert.deepEqual(step(e, { mode: 'continue' }), [6, `bump (zybo/ps/main.c:6) ← ${main}`]);
  assert.equal(e.varValue(d.data.find((v) => v.name === 'count')), 3);
  assert.deepEqual(step(e, { mode: 'cursor', file: FILE, line: 12 }), [12, 'main (zybo/ps/main.c:12)']);
  assert.deepEqual(e.resume({ mode: 'cursor', file: FILE, line: 40 }), { error: 'zybo/ps/main.c: no instruction at line 40 or after it' });
  const row = e.debugState().memory.find((r) => r.labels.some((l) => l.name === 'count')), k = row.labels.find((l) => l.name === 'count').at;
  assert.deepEqual(row.bytes.slice(k, k + 4), [6, 0, 0, 0]);
  const g = e.registers();
  assert.deepEqual([Object.keys(g).join(' '), g.PC, g.CPSR & 0x1f], ['R0 R1 R2 R3 R4 R5 R6 R7 R8 R9 R10 R11 R12 SP LR PC CPSR', addrOf(d, 12), 0x13]);
  const { e: p } = await engine(MAIN);
  assert.deepEqual([p.debuggable(), p.debugging()], [true, false]);
  p.advanceTo(1e6); p.pause(); assert.equal(p.debugging(), true); p.advanceTo(2e6);
  assert.match(at(p)[1], /main \(zybo\/ps\/main\.c:\d+\)$/);
  // (no debug information, or no ELF: nothing to debug)
  const { e: none } = await engine(MAIN, { plain: true });
  assert.deepEqual([none.debuggable(), none.debugging(), none.takeBreak()], [false, false, null]);
  const bad = new ZynqPsArmNode({ id: 'zybo_ps', ps: PS, program: { name: 'x.elf', data: new Uint8Array(3) } });
  bad.watchVars(() => assert.fail()); bad.watchRegs(() => assert.fail());
  assert.deepEqual([bad.debuggable(), bad.registers(), bad.regNames()], [false, null, []]);
});

// (vectors of its own: an SVC's handler and a data abort's, in C, each returning past its instruction)
const TRAPS = `#include <stdint.h>
volatile uint32_t svcs, aborts;
__attribute__((interrupt("SWI"))) void on_svc(void) {
  svcs++;
}
__attribute__((interrupt("ABORT"))) void on_abort(void) {
  aborts++;
}
__attribute__((noinline)) void call(void) {
  __asm volatile ("svc #0" ::: "lr");
  __asm volatile ("nop");
}
int main(void) {
  volatile uint32_t *v = (volatile uint32_t *) 8;
  __asm volatile ("" : "+r"(v));
  v[0] = 0xEA000000u | ((((uint32_t) on_svc - 16u) >> 2) & 0xFFFFFFu);
  for (;;) {
    call();
  }
}
`;
test('#4690 an exception in the call stack: the SVC\'s handler called from its instruction, out of it back past it, the stack no deeper a hundred times on', async () => {
  const { e, d } = await engine(TRAPS, { lines: [4] });
  e.advanceTo(1e6);
  assert.deepEqual(at(e), [4, 'on_svc (zybo/ps/main.c:4) ← call (zybo/ps/main.c:10) ← main (zybo/ps/main.c:18)']);
  assert.deepEqual(step(e, { mode: 'out' }), [11, 'call (zybo/ps/main.c:11) ← main (zybo/ps/main.c:18)']);
  for (let k = 0; k < 100; k++) assert.equal(step(e, { mode: 'continue' })[0], 4);
  assert.equal(e.varValue(d.data.find((v) => v.name === 'svcs')), 100);
  assert.equal(e.debugState().stack.length, 3);
  assert.deepEqual(e.messages(), []);
});

test('#4690 a loop of one instruction, for (;;) { }: Into and Over stop at its next turn; a step to a WFI stops there, one from it does not (asleep, nothing wakes it)', async () => {
  const run = async (loop) => {
    const data = await elfOf(`volatile int x;\nint main(void) {\n  x = 1;\n${loop}\n}\n`), d = psNodeDebug(NODE, [FILE], data);
    const e = new ZynqPsArmNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo.elf', data, vars: d.vars, debug: d, breaks: nodeBreaks(d, [{ file: FILE, line: 3 }]) } });
    e.advanceTo(1e6);
    assert.equal(at(e)[0], 3);
    return e;
  };
  const e = await run('  for (;;) { }');
  assert.equal(step(e, { mode: 'into' })[0], 4);
  for (const mode of ['into', 'over', 'into']) {
    const n = e.run.cpu.instructions;
    assert.deepEqual(step(e, { mode }), [4, 'main (zybo/ps/main.c:4)'], mode);
    assert.equal(e.run.cpu.instructions, n + 1, `${mode}: one turn`);
  }
  assert.equal(step(e, { mode: 'out' }), null);   // (main never returns)
  const w = await run('  for (;;) {\n    __asm volatile ("wfi");\n  }');
  assert.equal(step(w, { mode: 'into' })[0], 5);
  assert.equal(step(w, { mode: 'into' }), null);
  assert.equal(w.run.cpu.sleeping, 'wfi');
});

test('#4690 its variables and registers at each change; its pins the same watched, stopped or not', async () => {
  const { e } = await engine(MAIN), vars = [], regs = new Map();
  e.watchVars((n, t, x) => vars.push([n, t, x]));
  e.watchRegs((n, t, x) => (regs.get(n) ?? regs.set(n, []).get(n)).push(t, x));
  assert.equal(e.regNames().map(([n, w]) => `${n}:${w}`).join(' '), 'R0:32 R1:32 R2:32 R3:32 R4:32 R5:32 R6:32 R7:32 R8:32 R9:32 R10:32 R11:32 R12:32 SP:32 LR:32 CPSR:32');
  e.advanceTo(1e6);
  assert.deepEqual(vars.filter((v) => v[0] === 'count').slice(0, 4).map((v) => v[2]), [0, 3, 6, 9]);
  assert.deepEqual(vars.filter((v) => v[0] === 'flag').slice(0, 4).map((v) => v[2]), [0, 1, 0, 1]);
  assert.ok(vars.every((v, i) => !i || v[1] >= vars[i - 1][1]));
  assert.ok(regs.get('R0').filter((_, i) => i % 2).includes(3));
  e.watchRegs(null);
  const n = regs.get('R0').length;
  e.advanceTo(2e6);
  assert.equal(regs.get('R0').length, n);

  // uart-zynq's program with a terminal: LD4, the UART's bits and the bytes, with stops in every part of it and without
  const text = fs.readFileSync(path.join(ROOT, 'examples/uart-zynq', FILE), 'utf8').replace(/20000000u/g, '2000u');
  const lines = [...new Set((await engine(text)).d.lines.map((l) => l.line))], seen = [];
  for (const o of [{ plain: true }, {}, { lines }]) {
    const sim = new SystemSim(), { e: node } = await engine(text, o);
    sim.addNode('zybo_ps', node);
    const term = sim.addNode('term', new TerminalNode({ baud: 115200, frame: '8N1' }));
    sim.link({ from: 'zybo_ps.tx', to: 'term.rx', kind: 'uart', baud: 115200 });
    sim.record('zybo_ps');
    let stops = 0;
    for (;;) {
      const r = sim.run(3e8);
      if (!r.stopped) break;
      stops++;
      assert.equal(sim.resume({ mode: ['continue', 'into', 'over'][stops % 3] }), null);
    }
    const wave = (p) => sim.recorded.get(`zybo_ps.${p}`).filter((_, i) => i % 3 !== 2).join();
    seen.push({ stops, tx: wave('tx'), led: wave('LD4'), bytes: term.received.map((b) => b.byte).join(), log: sim.log });
  }
  assert.deepEqual(seen.map((s) => s.stops > 0), [false, false, true]);
  assert.ok(seen[2].stops >= 100 && seen[0].led.split(',').length > 6 && seen[0].bytes.length, `${seen[2].stops} ${seen[0].led.split(',').length} ${seen[0].bytes}`);
  for (const s of seen) assert.deepEqual({ ...s, stops: 0 }, { ...seen[0], stops: 0 });
});

test('#4690 the MCP: simulate stops at a line of the compiled PS program, Step Out, Continue, Pause, its call stack, its globals and registers in the VCD; interpreted, its breakpoints said not used', { timeout: 300000, skip: WIN }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
  const { lateDictionaries, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
  await call('new_project_from_example', { name: 'pd', example: 'uart-zynq' });
  await P.writeFile('pd', FILE, MAIN);
  await call('set_process_properties', { project: 'pd', simulation: { breakpoints: [{ file: FILE, line: 6 }] } });
  const c = await call('simulate', { project: 'pd', time_ns: 1e4 });
  const said = "zybo: the breakpoints of its PS's program (zybo/ps/main.c:6) are not used: its C is interpreted. Set PS program simulated as to Compiled ARM code in its Properties";
  assert.deepEqual(c.structuredContent.warnings.filter((w) => w.includes('breakpoints')).map((w) => w.replace(/^.*?(?=zybo: )/, '')), [said]);
  assert.equal(t(said), 'zybo: os pontos de paragem do programa do seu PS (zybo/ps/main.c:6) não são usados: o seu C é interpretado. Escolha Código ARM compilado em Programa do PS simulado como, nas suas Propriedades');
  await call('edit_circuit', { project: 'pd', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', psEngine: 'arm' }] });
  await P.updateProject('pd', (p) => ({ ...p, trusted: true }));   // (as the user would: a compiler of this computer runs)
  await call('run_process', { project: 'pd', process: 'ps', node: 'zybo' });
  fs.writeFileSync(path.join(P.projectDir('pd'), 'build/nodes/zybo/ps/out/zybo.elf'), await elfOf(MAIN));
  const r = await call('simulate', { project: 'pd', time_ns: 1e5, debug: ['out', 'continue'] });
  const stacks = (x) => x.content[0].text.split('\n').filter((l) => /Call stack/.test(l)).map((l) => l.replace(/^Simulate Bench: Call stack: /, ''));
  assert.deepEqual(stacks(r), ['bump (zybo/ps/main.c:6) ← main (zybo/ps/main.c:11).', 'main (zybo/ps/main.c:12).', 'bump (zybo/ps/main.c:6) ← main (zybo/ps/main.c:11).']);
  assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
  const sigs = [...readVcd(fs.readFileSync(path.join(P.projectDir('pd'), r.structuredContent.vcd), 'utf8')).signals.keys()];
  assert.deepEqual(['zybo_ps.vars.count', 'zybo_ps.vars.flag', 'zybo_ps.regs.R0', 'zybo_ps.regs.CPSR', 'zybo_ps.LD4', 'zybo_ps.tx'].filter((k) => !sigs.includes(`uart_zynq.${k}`)), [], sigs.join(' '));
  // (by instruction: Step Instruction, on to an address, each said with its instruction; the listing where it stopped)
  const i = await call('simulate', { project: 'pd', time_ns: 1e5, debug: ['instruction'] }), first = i.structuredContent.stops, pc = first[1].pc ?? i.structuredContent.stopped.pc;
  const at0 = `0x${pc.toString(16)}`, ins = (x) => x.content[0].text.split('\n').filter((l) => /^Simulate Bench: Instruction: /.test(l));
  assert.match(i.content[0].text, new RegExp(`^Simulate Bench: zybo_ps stopped at ${at0} \\(zybo/ps/main\\.c:6\\), at `, 'm'));
  assert.match(ins(i).join('|'), new RegExp(`^Simulate Bench: Instruction: ${at0}: [0-9a-f]{8}  [a-z]+ [^|]+$`));
  const shown = i.structuredContent.stopped.code;
  assert.deepEqual([shown.filter((l) => l.startsWith('> ')).length, shown.includes('bump:'), shown.includes('main:')], [1, true, true]);
  assert.equal(shown.find((l) => l.startsWith('> ')).startsWith(`> ${ins(i)[0].replace('Simulate Bench: Instruction: ', '')}`), true);
  const j = await call('simulate', { project: 'pd', time_ns: 1e5, debug: [`address:${at0}`, 'continue', 'continue'] });
  assert.deepEqual([ins(j).length, j.structuredContent.stopped.pc, j.structuredContent.warnings, j.structuredContent.errors], [2, pc, [], []]);
  const y = await call('try_it', { project: 'pd', time_ns: 1e5, bench: true, controls: [], pause: true, debug: ['instruction'] });
  assert.match(y.content[0].text, /^Try it: bench: Instruction: 0x[0-9a-f]+: ([0-9a-f]{4}){1,2}  [a-z]/m);
  // (their Portuguese, the views' lines)
  assert.deepEqual([`zybo_ps stopped at ${at0} (zybo/ps/main.c:6), at 1 µs.`, "its breakpoints by address (0x5c, 0x60) were the last run's alone: none in this one.", 'no instruction of its program starts at 0x5', "uno: only a Zynq's compiled PS program is stepped by instruction", 'Instructions of zybo_ps', 'Step Instruction'].map((x) => t(x)),
    [`zybo_ps parado em ${at0} (zybo/ps/main.c:6), aos 1 µs.`, 'os seus pontos de paragem por endereço (0x5c, 0x60) eram só da simulação anterior: nenhum nesta.', 'nenhuma instrução do seu programa começa em 0x5', 'uno: só o programa compilado do PS de um Zynq anda instrução a instrução', 'Instruções de zybo_ps', 'Passo de Instrução']);
  const fails = async (tool, args) => { const x = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: tool, arguments: { project: 'pd', time_ns: 1e5, ...args } } })).result; assert.equal(x.isError, true); return x.content[0].text; };
  assert.equal(await fails('simulate', { debug: ['address:0x5'] }), 'simulate: debug: no instruction of its program starts at 0x5');
  assert.equal(await fails('simulate', { debug: ['address:5'] }), "simulate: debug: 'address:5' is none of continue, into, over, out, cursor:N (N a line), instruction, address:0xN");
  assert.equal(await fails('try_it', { bench: true, controls: [], pause: true, debug: [`address:${at0}`] }), "try_it: debug: address:0xN is a breakpoint, simulate's: a Try it run has none");
  await call('set_process_properties', { project: 'pd', simulation: { breakpoints: [] } });
  const p = await call('simulate', { project: 'pd', time_ns: 1e4, pause: true });
  assert.match(stacks(p)[0], /main \(zybo\/ps\/main\.c:\d+\)\.$/);
  assert.deepEqual([p.structuredContent.warnings, p.structuredContent.errors], [[], []]);
});

// A PIC32's C in a Simulate run's debugger by the MCP (#12187; core/pic32-debug.js's own tests: test/pic32-debug.test.js), on
// the Explorer 16/32's project: its Build keeps its ELF; simulate stops at a line of an interrupt's function, Step Out,
// Continue, its call stack by its functions; its globals and its registers in the VCD; try_it's pause and debug; no warning.
// A .hex made elsewhere, or a source edited and not built: no stop, the warning that says so, in Portuguese too.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { NODE } from './mips-gcc-lib.mjs';
import { debugElfPath } from '../core/c-debug.js';
import { readVcd } from '../core/vcd.js';

const tmp = await scratchEnv('silinx-pic32-c-debug-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);

const MAIN = `#include <xc.h>
#include <sys/attribs.h>
#pragma config FWDTEN = OFF
volatile unsigned ticks;
volatile unsigned char flag;
__attribute__((noinline)) void bump(unsigned n) {
    ticks += n;
    flag ^= 1;
}
void __ISR(_TIMER_1_VECTOR, IPL4SOFT) tick(void) {
    bump(3);
    IFS0CLR = _IFS0_T1IF_MASK;
}
int main(void) {
    PR1 = 400;
    IPC1bits.T1IP = 4;
    IEC0SET = _IEC0_T1IE_MASK;
    INTCONbits.MVEC = 1;
    __builtin_enable_interrupts();
    T1CON = 0x8000;
    for (;;) { }
}
`;
const stacks = (r) => r.text.split('\n').filter((l) => /Call stack/.test(l)).map((l) => l.replace(/^.*Call stack: /, ''));

test('#12187 the MCP: simulate stops in an interrupt\'s function, steps out and on, its globals and registers in the VCD; try_it pauses and steps; other sources: the warning', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'pd', start: 'single', board: NODE.board });
  await P.writeFile('pd', 'pic32/main.c', MAIN.replace('int main(void) {', 'static volatile int n;\nvoid util(void);\nint main(void) {').replace('    PR1 = 400;', '    n++; util(); PR1 = 400;'));
  await P.writeFile('pd', 'pic32/util.c', 'static volatile int n;\nvoid util(void) { n = 3; }\n');   // (the name of main.c's own)
  await ok('run_process', { project: 'pd', process: 'firmware', node: 'pic32' });
  assert.ok((await P.readFile('pd', debugElfPath('pic32'))).length > 1000);
  await ok('set_process_properties', { project: 'pd', simulation: { breakpoints: [{ file: 'pic32/main.c', line: 7 }] } });
  const r = await ok('simulate', { project: 'pd', time_ns: 1e6, debug: ['out', 'continue'] });
  const IRQ = '__silinx_interrupt ← main (pic32/main.c:23) ← __silinx_start.';
  assert.deepEqual(stacks(r), [`bump (pic32/main.c:7) ← tick (pic32/main.c:11) ← ${IRQ}`, `tick (pic32/main.c:12) ← ${IRQ}`, `bump (pic32/main.c:7) ← tick (pic32/main.c:11) ← ${IRQ}`]);
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  const names = [...readVcd(fs.readFileSync(path.join(P.projectDir('pd'), r.data.vcd), 'utf8')).signals.keys()];
  assert.deepEqual(names.filter((k) => k.includes('.vars.')).sort(), ['pd.pic32.vars.flag', 'pd.pic32.vars.main.c:n', 'pd.pic32.vars.ticks', 'pd.pic32.vars.util.c:n']);
  const regs = names.filter((k) => k.includes('.regs.')).map((k) => k.replace('pd.pic32.regs.', ''));
  assert.deepEqual([regs.length, regs[0], regs.slice(-3)], [33, 'at', ['ra', 'HI', 'LO']]);
  const t = await ok('try_it', { project: 'pd', bench: true, time_ns: 1e6, controls: [], pause: true, debug: ['into'] });
  assert.equal(stacks(t).length, 2, t.text);
  assert.ok(stacks(t).every((s) => s.endsWith('main (pic32/main.c:23) ← __silinx_start.')), t.text);
  // (a .hex made outside Silinx: no stop, said)
  await P.writeFile('pd', 'pic32/xc32.hex', await P.readFile('pd', 'pic32/build/pic32.hex'));
  await P.deleteFile('pd', debugElfPath('pic32'));
  const part = JSON.parse(await P.readFile('pd', 'bench.circ.json')).parts.find((x) => x.type === NODE.board);
  await ok('edit_circuit', { project: 'pd', path: 'bench.circ.json', operations: [{ op: 'set', id: part.id, firmware: 'pic32/xc32.hex' }] });
  const w = await ok('simulate', { project: 'pd', time_ns: 1e6 });
  const { LOCALES, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const said = 'pic32: its breakpoints (pic32/main.c:7) are not used: its firmware pic32/xc32.hex is not its Build\'s of the sources as they are, so their lines are not known';
  assert.deepEqual([stacks(w), w.text.split('\n').filter((l) => /breakpoints/.test(l)).map((l) => l.replace(/^WARNING: (Simulate Bench: )?/, ''))], [[], [said]], w.text);
  const [re, to] = LOCALES.pt.patterns.find(([x]) => x.test(said));
  assert.equal(said.replace(re, to), 'pic32: os seus pontos de paragem (pic32/main.c:7) não são usados: o seu firmware pic32/xc32.hex não é o da sua Construção (Build) destas fontes, por isso as linhas não são conhecidas');
});

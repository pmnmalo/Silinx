// A function of a Zynq's PS program compared in the PS and in the PL (#9246, step 4: core/zynq-pl-compare.js). The PS's steps
// against the C interpreter's own count of the function's calls (simulateC's calls, the co-simulation's); the PL's cycles
// against the co-simulation's, another simulator on the function's HDL, and Silinx HLS's report; in VHDL and in
// Verilog the same; from the PS and from the PL the same, no file written. A result C does not define said as a difference.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { simulateC } from '../core/c-interp.js';
import { cosimulate } from '../core/c-cosim.js';
import { compareFunction, LIMITS } from '../core/zynq-pl-compare.js';
import { hostSystemRun } from '../core/bench-host.js';
import { askCalls } from '../core/zynq-pl-calls.js';
import { moveFunction } from '../core/zynq-pl-move.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-pl-compare-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const MAIN = 'zybo/ps/main.c';
let k = 0;
async function project(program) {
  const name = `C${++k}`, r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'new_project_from_example', arguments: { example: 'regs-zynq', name } } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  await P.writeFile(name, MAIN, program);
  return name;
}
const files = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
const compare = (name, fn, more = {}) => compareFunction(P, name, { fn, yosys: yosysNode, ...more });
const PROGRAM = `#include <stdint.h>
uint32_t gcd(uint32_t a, uint32_t b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }
int32_t dot(int32_t a, int16_t b) { int32_t s = 0; for (int i = 0; i < 8; i++) s += a * b + i; return s; }
uint8_t swap(uint8_t a) { return (uint8_t)((a << 4) | (a >> 4)); }
int64_t wide(int64_t a, bool n) { return n ? -a : a + 1; }
void none(uint8_t a) { }
int div(int a, int b) { return a / b; }
int main(void) {
  uint32_t t = gcd(48, 36) + gcd(7, 7) + gcd(1, 200);
  t += dot(-3, 5) + dot(100000, -7);
  t += swap(0x1f) + (uint32_t)wide(-5000000000LL, 1) + (uint32_t)wide(3, 0);
  none(1);
  return (int)t;
}
`.replace('#include <stdint.h>', '#include <stdint.h>\n#include <stdbool.h>');

const span = (l) => ({ min: Math.min(...l), max: Math.max(...l), total: l.reduce((a, b) => a + b, 0) });

test('#9246 the PS\'s steps the interpreter\'s own count, the PL\'s cycles the co-simulation\'s; the report\'s latency; the same results; nothing written', async () => {
  const name = await project(PROGRAM), was = await files(name);
  for (const [fn, calls] of [['gcd', 3], ['dot', 2], ['swap', 1], ['wide', 2], ['none', 1]]) {
    const r = await compare(name, fn);
    assert.deepEqual([r.device, r.function, r.program, r.source, r.calls, r.differences, r.warnings], ['zybo', fn, MAIN, `zybo/${fn}.c`, calls, [], []]);
    // (the references: the same C as an HLS test bench's, simulated, its top the function; and its HDL co-simulated)
    const ref = simulateC(PROGRAM, { top: fn });
    assert.ok(ref.ok);
    assert.deepEqual(r.ps.steps, span(ref.calls.map((c) => c.steps)), fn);
    // (none: nothing for a test bench to check, its cycles a combinational function's)
    const co = fn === 'none' ? {} : await cosimulate(PROGRAM, { top: fn, lang: 'verilog', clock: 20 });
    assert.ok(fn === 'none' || (co.ok && co.pass), JSON.stringify(co.errors));
    const { min, max } = co.latency ?? { min: 0, max: 0 };
    assert.deepEqual([r.pl.cycles.min, r.pl.cycles.max], [min, max], `${fn}: the co-simulation's cycles`);
    if (co.latency) assert.equal(r.pl.cycles.total, Math.round(co.latency.avg * calls), fn);
    assert.equal(r.pl.latency.min <= min && (r.pl.latency.max ?? Infinity) >= max, true, `${fn}: within its report's latency`);
    if (fn === 'dot') assert.deepEqual([r.pl.latency, r.pl.multipliers], [{ min, max }, 2]);
  }
  assert.deepEqual(await files(name), was);
});

test('#9246 its lines; the same from the PL as from the PS, in VHDL and in Verilog', async () => {
  const name = await project(PROGRAM), a = await compare(name, 'gcd');
  assert.deepEqual(a.lines, [
    `zybo: gcd in the PS and in the PL, the same 3 calls of ${MAIN}`,
    `  in the PS: ${a.ps.steps.min} to ${a.ps.steps.max.toLocaleString('en')} steps a call, ${a.ps.steps.total.toLocaleString('en')} in all (steps of Silinx's C interpreter, not Cortex-A9 cycles)`,
    `  in the PL: ${a.pl.cycles.min} to ${a.pl.cycles.max} cycles a call, ${a.pl.cycles.total} in all (of FCLK0, 50 MHz, from ap_start to ap_done, without the driver's register accesses)`,
    `  its hardware, as Silinx HLS reports it: latency at least 2 cycles, ${a.pl.states} states, ${a.pl.registerBits} register bits, 0 multiplier blocks (its LUTs: once implemented, the Device Utilization Summary)`,
    '  the program run alone: what it reads of the PL\'s other registers and lines is not the bench\'s', '  the same results in both']);
  await moveFunction(P, name, { fn: 'gcd', to: 'pl' });
  const was = await files(name);
  assert.deepEqual(await compare(name, 'gcd'), a);
  assert.deepEqual(await files(name), was);
  const m = JSON.parse(was['bench.circ.json']), z = m.parts.find((p) => p.label === 'zybo');
  z.preferredLanguage = z.preferredLanguage === 'verilog' ? 'vhdl' : 'verilog';
  await P.writeFile(name, 'bench.circ.json', JSON.stringify(m));
  assert.deepEqual(await compare(name, 'gcd'), a);
});

test('#9246 another result in the PL said, the first ones each, on a netlist made wrong (its result\'s bit 0 held at 0)', async () => {
  const wrong = async (...a) => {
    const out = await yosysNode(...a), f = Object.keys(out).find((x) => x.endsWith('.json')), j = JSON.parse(typeof out[f] === 'string' ? out[f] : new TextDecoder().decode(out[f]));
    j.modules.silinx_fn_run.ports.ret.bits[0] = '0';
    return { ...out, [f]: JSON.stringify(j) };
  };
  const name = await project('int f(int a) { return a - 8; }\nint main(void) { int t = 0; for (int i = 0; i < 14; i++) t += f(i); return t; }\n'), r = await compare(name, 'f', { yosys: wrong });
  const said = (k) => `call ${k + 1}, f(${k}): ${k - 8} in the PS, ${k - 9} in the PL`;
  assert.deepEqual(r.warnings, [...[1, 3, 5, 7, 9].map(said), 'f: 2 more calls with another result in the PL']);
  assert.deepEqual([r.differences.length, r.differences[0], r.lines.at(-1).includes('the same results')], [7, { call: 2, args: ['1'], ps: '-7', pl: '-8' }, false]);
});

test('#9246 a program that stops after some calls: those compared, its stop said', async () => {
  const name = await project('int half(int a) { return 256 >> a; }\nint main(void) { int t = half(2); return t + half(40); }\n'), r = await compare(name, 'half');
  assert.equal(r.calls, 1);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /^zybo\/ps\/main\.c: the program stopped after these calls: line 1: /);
});

test('#9246 no call to compare, each said', async () => {
  const said = async (program, fn, more) => { const name = await project(program); return compare(name, fn, more).then(() => null, (e) => e.message); };
  const F = 'int f(int a) { return a + 1; }\n';
  assert.equal(await said(`${F}int main(void) { return 0; }\n`, 'f'), `${MAIN}: the program did not call f in its first 20 ms: nothing to compare`);
  assert.equal(await said(`${F}int main(void) { volatile int z = 0; return f(1 / z); }\n`, 'f'), `${MAIN}: the program stopped before a call of f returned: line 2: division by zero`);
  assert.equal(await said('int f(int a) { while (a) { } return a; }\nint main(void) { return f(1); }\n', 'f', { ns: 1e5 }), `${MAIN}: f's first call had not returned after 0.1 ms of the program`);
  assert.match(await said('int g;\nint f(int a) { return a + g; }\nint main(void) { return f(1); }\n', 'f'), /^zybo\/ps\/main\.c:2: f uses the global variable 'g'/);
  assert.equal(await said(`${F}int main(void) { return 0; }\n`, 'h'), `no function h in zybo's PS program (${MAIN})`);
});

test('#9246 a program that never ends: its first calls taken', async () => {
  const name = await project('int f(int a) { return a ^ 5; }\nint main(void) { int t = 0; for (;;) t = f(t + 1); }\n'), r = await compare(name, 'f');
  assert.deepEqual([r.calls, r.warnings, r.lines[0]], [LIMITS.calls, [], `zybo: f in the PS and in the PL, the same 1,000 calls of ${MAIN} (its first ones)`]);
});

test('#9246 the time of the hardware\'s simulation over: the calls it answered compared, so said; none answered, refused with its cycles', async () => {
  // (no time at all: a call that ends in the first 16 cycles waited for is answered, and no other started)
  const short = await project('int f(int a) { return a ^ 5; }\nint main(void) { int t = 0; for (int i = 0; i < 9; i++) t = f(t + 1); return t + f(1 / (t - t)); }\n'), all = await compare(short, 'f'), r = await compare(short, 'f', { ms: 0 });
  assert.deepEqual([all.calls, all.warnings.length], [9, 1]);
  assert.deepEqual([r.calls, r.ps.steps.total, r.pl.cycles, r.differences, r.warnings], [1, all.ps.steps.min, { min: 0, max: 0, total: 0 }, [], []]);
  assert.equal(r.lines[0], `zybo: f in the PS and in the PL, the same 1 call of ${MAIN} (its first ones, 0 s of simulation)`);
  const LOOP = 'uint32_t f(uint32_t n) { uint32_t s = 0; for (uint32_t i = 0; i < n; i++) s += i; return s; }\n';
  const long = await project(`#include <stdint.h>\n${LOOP}int main(void) { return (int)f(1000); }\n`);
  await assert.rejects(compare(long, 'f', { ms: 0 }), { message: 'call 1, f(1000): in the PL it had not finished after 16 cycles, 0 s of simulation' });
  assert.deepEqual([(await compare(long, 'f')).calls, LIMITS.ms], [1, 5000]);
  // (a short call answered, a long one after it cut: the short one's figures alone)
  const both = await compare(await project(`#include <stdint.h>\n${LOOP}int main(void) { return (int)(f(1) + f(100000)); }\n`), 'f', { ms: 0 });
  assert.deepEqual([both.calls, both.warnings], [1, []]);
});

test('#9246 its runs in the bench\'s worker, as the page\'s: the same; the worker ended with its answer, an error its own', async () => {
  const name = await project(PROGRAM);
  let ended = 0;
  const engine = (request) => { const { port1, port2 } = new MessageChannel(); hostSystemRun(port2); const w = { postMessage: (m) => port1.postMessage(m), terminate: () => { ended++; port1.close(); port2.close(); } }; port1.onmessage = (e) => w.onmessage(e); return askCalls(w, request); };
  assert.deepEqual(await compare(name, 'wide', { engine }), await compare(name, 'wide'));
  await assert.rejects(compare(name, 'wide', { engine: (r) => engine({ ...r, net: { json: { modules: {} }, top: 'x' } }) }));
  assert.equal(ended, 2);
});

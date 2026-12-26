// A real board as a device of a simulated bench (#9248: core/bench-real.js), no board nor port here: an in-memory one, on a
// wall clock of the test's own (nothing waits), and the test rig's simulated Arduino (#1830) behind the server's serial
// monitor. Its choice in the Simulation Properties and its refusals; its cables' refusals; its bytes both ways, what it sent
// before the run too; its program neither read nor needed; its other pins left out, said; gone, said, the bench going on;
// a port that does not open; the MCP: set, simulated, said, the lag, exact warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, POSIX_ONLY } from './server-helpers.js';
import { simulatedRig } from '../scripts/rig/simulated.mjs';
import { intelHex, echoProgram } from './avr-asm.mjs';
import { simulateSettingsOf, withSimulateSettings } from '../core/bench-alone.js';
import { withRealDevices, realPlan, realLagText, realText, openReal } from '../core/bench-real.js';
import { prepareSystem, systemReport } from '../core/bench-run.js';
import { RealTimeClock } from '../core/bench-realtime.js';

const MS = 1e9;
const uart = (name, baud = 9600, frame = '8N1') => ({ name, kind: 'uart', baud, frame });
const PC = { id: 'pc', kind: 'terminal', interfaces: [uart('uart')], x: 0, y: 0 };
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [uart('Serial')], x: 0, y: 0 };
const bench = (over = {}) => ({ format: 'silinx-system', version: 2, name: 'loop', nodes: [PC, UNO], links: [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'pc.uart' }], ...over });
const bytes = s => new TextEncoder().encode(s);

// a board in memory: `answer(bytes)` what it sends back
function board({ first = '', answer = b => b } = {}) {
  const b = { got: [], closed: 0, engine: null };
  b.channel = { write(x) { b.got.push(...x); const r = answer(x); if (r.length) b.engine.receive(r); }, close() { b.closed++; }, join(e) { b.engine = e; if (first) e.receive(bytes(first)); } };
  return b;
}
// a wall clock that goes on only when it is waited for
const wall = () => { let ms = 0; return new RealTimeClock({ now: () => ms, wait: async d => { ms += d; } }); };
const text = (run) => String.fromCharCode(...run.terminals.get('pc').received.map(b => b.byte));

test('#9248 the choice: kept in the Simulation Properties, left out when none; what is no board refused', () => {
  const sys = bench();
  assert.deepEqual(simulateSettingsOf({}, sys).real, []);
  const pj = withSimulateSettings({}, sys, { real: ['uno'] });
  assert.deepEqual(pj, { system: { simulate: { real: ['uno'] } } });
  assert.deepEqual(simulateSettingsOf(pj, sys).real, ['uno']);
  assert.deepEqual(simulateSettingsOf(pj, { ...sys, nodes: [PC] }).real, [], 'a device deleted since');
  assert.deepEqual(withSimulateSettings(pj, sys, { real: [] }), {});
  for (const [real, what] of [[['pc'], 'pc'], [['uno', 'no'], 'no'], ['uno', 'real']])
    assert.deepEqual(withSimulateSettings({}, sys, { real }), { error: `real: the devices that are real boards: ${what} is not one of uno` });
});

test('#9248 its cables: one UART, at a serial port\'s frame; the refusals', () => {
  const plan = s => realPlan(s, s.nodes.find(n => n.id === 'uno'));
  assert.deepEqual(plan(bench()), { id: 'uno', link: 'serial', baud: 9600, frame: '8N1' });
  assert.deepEqual(plan(bench({ links: [] })), { error: 'uno: a real board needs one UART cable, its serial port\'s: it has none' });
  assert.deepEqual(plan(bench({ links: [...bench().links, { id: 'two', kind: 'uart', a: 'uno.Serial', b: 'x.uart' }] })), { error: 'uno: a real board needs one UART cable, its serial port\'s: it has 2' });
  assert.deepEqual(plan(bench({ links: [...bench().links, { id: 'led', kind: 'gpio', a: 'uno.d13', b: 'x.led' }] })), { error: 'uno: a real board is on the bench by a UART cable alone: its cable led cannot reach it' });
  const six = bench({ nodes: [PC, { ...UNO, interfaces: [uart('Serial', 9600, '6N1')] }] });
  assert.deepEqual(plan(six), { error: 'uno: a serial port has 7 or 8 data bits, not 6 (the frame 6N1)' });
  assert.equal(realText(plan(bench()), '/dev/x'), 'uno is the real board on /dev/x (9600 baud, 8N1): the bench runs in real time');
});

test('#9248 a real board\'s bytes both ways, what it sent before the run first; its program not needed; no warnings', async () => {
  const b = board({ first: 'Hi', answer: x => x.map(v => v + 1) });
  const run = await prepareSystem(withRealDevices(bench(), ['uno']), { record: true, clock: wall(), real: async r => { assert.deepEqual([r.id, r.baud, r.frame], ['uno', 9600, '8N1']); return b.channel; } });
  assert.equal(run.error, undefined);
  assert.ok(run.sim.async);
  assert.deepEqual(run.sim.nodes.get('uno').fidelity, [], 'no note of an emulation (#5499)');
  run.terminals.get('pc').send([...bytes('AB')]);
  await run.sim.runAsync(20 * MS);
  assert.equal(String.fromCharCode(...b.got), 'AB');
  assert.equal(text(run), 'HiBC');
  const r = systemReport(run);
  assert.deepEqual([r.warnings, r.errors], [[], []]);
  assert.equal(realLagText(run.sim.nodes), 'the bench was at most 0 ms behind real time');
  for (const n of run.sim.nodes.values()) n.dispose?.();
  assert.equal(b.closed, 1);
});

test('#9248 gone: an error with its reason, the bench goes on; the same bench simulated has no lag', async () => {
  const b = board();
  const run = await prepareSystem(withRealDevices(bench(), ['uno']), { clock: wall(), real: async () => b.channel });
  await run.sim.runAsync(5 * MS);
  b.engine.end('unplugged');
  run.terminals.get('pc').send([65]);
  await run.sim.runAsync(20 * MS);
  assert.equal(run.sim.now, 20 * MS);
  assert.deepEqual(b.got, []);
  assert.deepEqual(systemReport(run).errors, ['uno: no longer connected: unplugged']);
  const sim = await prepareSystem(bench({ nodes: [PC, { ...UNO, firmware: 'e.hex' }] }), { firmware: async () => intelHex(echoProgram()) });
  assert.equal(realLagText(sim.sim.nodes), null);
});

test('#9248 its pins a circuit wires: left out, one warning; the circuit\'s own go on', async () => {
  const { readBenchModel } = await import('../core/bench-doc.js');
  const { circuitNodePins } = await import('../core/bench-circuit.js');
  const { normalizeCircuit } = await import('../core/circuit.js');
  const { systemPlan, buildSystem } = await import('../core/bench-build.js');
  // (blinky-arduino's bench, its Uno wired to its LEDs, and a terminal on its UART)
  const file = 'examples/blinky-arduino/bench/bench.circ.json', src = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const doc = readBenchModel(src, { path: 'bench/bench.circ.json', project: 'b' }).system, m = normalizeCircuit(JSON.parse(src)), n = doc.nodes.find(x => x.kind === 'circuit');
  const sys = withRealDevices({ ...doc, nodes: [...doc.nodes, PC], links: bench().links }, ['uno']);
  const wired = circuitNodePins(sys, n, m).pins.map(q => q.pin);
  assert.ok(wired.includes('D13') && wired.length > 1, wired.join(' '));
  const plan = systemPlan(sys, { circuits: { [n.id]: m } });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.real.map(r => r.unjoined), [wired]);
  assert.deepEqual(plan.wires.map(w => w.name), ['serial_uno', 'serial_pc']);
  const run = buildSystem(sys, plan, { real: { uno: board().channel }, clock: wall() });
  await run.sim.runAsync(2 * MS);
  assert.deepEqual(systemReport(run).warnings, [`uno: a real board, only its serial port is on the bench: its ${wired.join(', ')} in the circuit are left out`]);
});

test('#9248 a port that does not open: the run\'s error, those opened before closed; none given', async () => {
  const b = board();
  const list = [{ id: 'a' }, { id: 'b' }];
  await assert.rejects(openReal(list, async r => { if (r.id === 'b') throw new Error('busy'); return b.channel; }), { message: 'b: busy' });
  assert.equal(b.closed, 1);
  assert.deepEqual(await prepareSystem(withRealDevices(bench(), ['uno']), {}), { error: 'uno: its real board is not connected' });
});

let tmp, sim, pids;
const up = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
before(async () => {
  tmp = await scratchEnv('silinx-real-');
  if (POSIX_ONLY) return;
  sim = simulatedRig(path.join(tmp, 'sim'), [{ id: 'uno-1', board: 'arduino-uno' }]);
  Object.assign(process.env, sim.env);
  // (each serial monitor started, its process kept)
  pids = path.join(tmp, 'pids');
  const cli = path.join(tmp, 'sim', 'bin', 'arduino-cli');
  fs.writeFileSync(cli, fs.readFileSync(cli, 'utf8').replace('exec ', () => `if [ "$1" = monitor ]; then echo $$ >> '${pids}'; fi\nexec `));
  const f = path.join(tmp, 'sim', 'boards', 'uno-1.json');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), files: { 'program.hex': intelHex(echoProgram()) } }));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#9248 the serial port open for a run: what it sends given on; a port not there', { skip: POSIX_ONLY, timeout: 60000 }, async () => {
  const { serialChannel } = await import('../server/serial-monitor.js');
  // (its failure thrown, or said by failed() when a busy computer is slow to start the monitor)
  const why = await new Promise((r, no) => { serialChannel({ port: '/dev/simulated-none', failed: r }).catch(r); setTimeout(no, 30000, new Error('no failure said')).unref(); });
  assert.equal(why.message, 'arduino-cli monitor on /dev/simulated-none: Port monitor error: command \'open\' failed: Serial port not found');
  const c = await serialChannel({ port: '/dev/simulated-uno-1' }), got = [];
  const three = new Promise(r => { c.join({ receive: b => { got.push(...b); if (got.length >= 1) r(); }, end: r }); });
  c.write(bytes('A'));
  await three;
  assert.deepEqual(got, [66]);
  await c.close();
  fs.rmSync(pids);
});

test('#9248 the MCP: a device set to real, simulated with the board on its port; simulated again; exact lines', { skip: POSIX_ONLY, timeout: 120000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => {
    const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
    return { isError: r.isError, text: r.content[0].text, data: r.structuredContent };
  };
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
  // (but what a busy computer adds: the bench slower than real time, the clock's own test on a clock of its own)
  const problems = r => r.text.split('\n').filter(l => /^(WARNING|ERROR)/.test(l) && !/^WARNING: uno: the bench is slower than real time: [\d.]+ s behind/.test(l));
  const P = await import('../server/projects.js');
  await ok('new_project_from_example', { name: 'real', example: 'uart-avr' });
  // the Arduino alone, real: a terminal in place of the FPGA, its byte answered by the board
  const set = await ok('set_process_properties', { project: 'real', simulation: { real: ['uno'], nodes: ['uno'], ms: 5000 } });
  assert.match(set.text, /Simulate Bench runs uno for 5000 ms, its real boards uno\.$/);
  assert.deepEqual(set.data.simulation.real, ['uno']);
  // not trusted (made by an assistant; one imported the same): no port opened, refused as Program refuses; simulated, it runs
  const started = () => (fs.existsSync(pids) ? fs.readFileSync(pids, 'utf8').trim().split('\n').filter(Boolean).map(Number) : []);
  const no = await call('simulate', { project: 'real' });
  assert.deepEqual([no.isError, no.text], [true, 'simulate: project \'real\' was made through the MCP server (by an assistant): a real board on the bench runs only once you trust it (Trust Project, in the console when the project opens)']);
  assert.deepEqual(started(), []);
  await P.trustProject('real');
  const one = await ok('simulate', { project: 'real', type: { serial: 'A' } });
  assert.match(one.text, /^Simulate Device uno: uno is the real board on \/dev\/simulated-uno-1 \(9600 baud, 8N1\): the bench runs in real time\.$/m);
  assert.match(one.text, /^terminal serial: "B"$/m);
  assert.match(one.text, /^Simulate Device uno: the bench was at most \d+ ms behind real time/m);
  assert.deepEqual(problems(one), ['WARNING: Simulate Device uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)']);
  // the whole bench, the FPGA simulated beside it
  await ok('set_process_properties', { project: 'real', simulation: { nodes: null, ms: 200 } });
  const all = await ok('simulate', { project: 'real' });
  assert.match(all.text, /^Simulate Bench: uno is the real board on /m);
  // (what the devices' engines leave out, #5499: the FPGA's alone, the real board's none; before the run too)
  assert.deepEqual(all.data.notSimulated.map(l => l.ids), [['fpga']]);
  assert.deepEqual((await ok('check_drawing', { project: 'real', file: 'bench.circ.json' })).data.notSimulated.map(l => l.ids), [['fpga']]);
  assert.deepEqual(problems(all), []);
  // its port given; one of no real device refused
  const given = await ok('simulate', { project: 'real', ports: { uno: '/dev/simulated-uno-1' }, time_ns: 5e7 });
  assert.match(given.text, /uno is the real board on \/dev\/simulated-uno-1/);
  const stray = await call('simulate', { project: 'real', ports: { fpga: '/dev/x' } });
  assert.deepEqual([stray.isError, stray.text], [true, 'simulate: ports: \'fpga\' is not a real device of the run (set_process_properties\' simulation: { real })']);
  // a run that ends in an error once the port is open, a call cancelled: no monitor left alive, the run not gone on with
  const alive = async () => { for (let i = 0; i < 40; i++) { if (!started().some(up)) return []; await new Promise(r => setTimeout(r, 50)); } return started().filter(up); };
  assert.deepEqual(await alive(), []);
  const before = started().length;
  const odd = await call('simulate', { project: 'real', type: { nope: 'x' } });
  assert.deepEqual([odd.isError, odd.text], [true, 'simulate: type: no terminal \'nope\' on the bench']);
  assert.equal(started().length, before + 1);
  assert.ok(started().every(p => p > 1), started().join(' '));
  assert.deepEqual(await alive(), []);
  // (cancelled once its port is open and the board has started, however long that takes here)
  const stop = new AbortController();
  let t0 = 0;
  const poll = setInterval(() => { if (started().length < before + 2) return; clearInterval(poll); setTimeout(() => { t0 = Date.now(); stop.abort(); }, 4000); }, 50);
  await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'simulate', arguments: { project: 'real', time_ns: 1e10 } } }, undefined, { signal: stop.signal });
  assert.equal(started().length, before + 2);
  assert.ok(t0 && Date.now() - t0 < 4000, `${Date.now() - t0} ms after it was cancelled`);   // (it had 8 s to go)
  assert.deepEqual(await alive(), []);
  // a monitor slow to fail (after the port was taken as open): the run ends there, its reason said
  const cli = path.join(tmp, 'sim', 'bin', 'arduino-cli'), was = fs.readFileSync(cli, 'utf8');
  fs.writeFileSync(cli, was.replace('exec ', 'if [ "$1" = monitor ]; then sleep 3; echo "Port monitor error: port busy" >&2; exit 1; fi\nexec '));
  const late = await call('simulate', { project: 'real', time_ns: 1e10 });
  assert.deepEqual([late.isError, late.text], [true, 'simulate: Simulate Bench: uno: arduino-cli monitor on /dev/simulated-uno-1: Port monitor error: port busy']);
  fs.writeFileSync(cli, was);
  // no board: refused, said
  fs.rmSync(path.join(tmp, 'sim', 'boards', 'uno-1.json'));
  const none = await call('simulate', { project: 'real' });
  assert.equal(none.isError, true);
  assert.match(none.text, /uno: .*(connected|no board)/);
  // simulated again
  const off = await ok('set_process_properties', { project: 'real', simulation: { real: [] } });
  assert.equal(off.data.simulation.real, undefined);
  assert.deepEqual((await ok('check_drawing', { project: 'real', file: 'bench.circ.json' })).data.notSimulated.map(l => l.ids).flat().sort(), ['fpga', 'uno']);
});

// MCP (#5383): try_it's `scopes` on an FPGA of the run (server/mcp-bench-scope.js), its box's oscilloscope as the bench's
// Try it shows it, on either engine: blinky-fpga's display anodes an(0) and an(1), one digit a millisecond (sevenseg.v's
// REFRESH: CLK_HZ / 1000), each low one millisecond in four: 250 Hz, 4 ms, high 75 % of the time, the same on the compiled
// engine's probes and the event-driven engine's waveforms; the project's channels and settings (set_process_properties'
// emulator) under those given; a channel off; the warnings (none); the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp, call;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-try-it-scope-');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ok = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
const err = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, true, r.content[0].text); return r.content[0].text; };
const scopeLine = (text) => text.split('\n').find((l) => l.startsWith("basys2's oscilloscope:"));
const AN = 'f 250 Hz, T 4 ms, D 75 %, Vpp 3.3 V';

test('#5383 try_it scopes: an FPGA\'s oscilloscope on the compiled and the event-driven engine, the same measurements', async () => {
  assert.equal((await call('new_project_from_example', { example: 'blinky-fpga', name: 'bs' })).isError, false);
  for (const engine of ['compiled', 'event']) {
    const r = await ok({ project: 'bs', device: 'basys2', time_ns: 2e7, engines: { basys2: engine }, scopes: { basys2: { ch1: 'an(0)', ch2: 'an(1)', tdiv: 1e-3 } } });
    const line = scopeLine(r.text);
    assert.match(line, new RegExp(`^basys2's oscilloscope: CH1 an\\(0\\) ${AN}, Vavg [\\d.]+ V; CH2 an\\(1\\) ${AN}, Vavg [\\d.]+ V\\.$`), `${engine}: ${line}`);
    const { ch1, ch2, settings } = r.data.scope.basys2;
    assert.equal(ch1.signal, 'an(0)');
    assert.equal(ch2.signal, 'an(1)');
    for (const c of [ch1, ch2]) {
      assert.ok(Math.abs(c.m.frequency - 250) < 1e-6, `${engine}: ${c.m.frequency}`);
      assert.ok(Math.abs(c.m.duty - 75) < 1e-6, `${engine}: ${c.m.duty}`);
      assert.deepEqual([c.m.min, c.m.max], [0, 3.3]);
    }
    assert.equal(settings.tdiv, 1e-3);
    assert.deepEqual([r.data.warnings, r.data.errors], [[], []], engine);
  }
});

test('#5383 try_it scopes: the project\'s channels and settings under those given; a channel off', async () => {
  assert.equal((await call('set_process_properties', { project: 'bs', emulator: { scope: { ch1: 'an(2)', ch2: 'an(3)', tdiv: 1e-3 } } })).isError, false);
  const r = await ok({ project: 'bs', device: 'basys2', time_ns: 2e7, scopes: { basys2: { on2: false } } });
  assert.match(scopeLine(r.text), new RegExp(`^basys2's oscilloscope: CH1 an\\(2\\) ${AN}, Vavg [\\d.]+ V; CH2 an\\(3\\) off\\.$`));
  assert.equal(r.data.scope.basys2.ch2.m, null);
  assert.equal(r.data.scope.basys2.settings.on2, false);
  // (one given, the project's other kept)
  const g = await ok({ project: 'bs', device: 'basys2', time_ns: 2e7, scopes: { basys2: { ch1: 'an(1)' } } });
  assert.deepEqual([g.data.scope.basys2.ch1.signal, g.data.scope.basys2.ch2.signal], ['an(1)', 'an(3)']);
  // (no `scopes`: no line, no data)
  const n = await ok({ project: 'bs', device: 'basys2', time_ns: 1e6 });
  assert.equal(scopeLine(n.text), undefined);
  assert.equal(n.data.scope, undefined);
});

test('#5383 try_it scopes: refusals (a signal its design has not, a setting, a node of no FPGA nor oscilloscope)', async () => {
  assert.match(await err({ project: 'bs', device: 'basys2', time_ns: 1e6, scopes: { basys2: { ch1: 'nope' } } }), /^try_it: scopes: basys2\.ch1: its design has no one-bit signal 'nope' \(a signal or a vector's bit by its name from the top: /);
  assert.equal(await err({ project: 'bs', device: 'basys2', time_ns: 1e6, scopes: { basys2: { speed: 2 } } }), 'try_it: scopes: basys2.speed: not a setting of the oscilloscope (ch1, ch2, tdiv, vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode)');
  assert.match(await err({ project: 'bs', device: 'basys2', time_ns: 1e6, scopes: { basys2: { tdiv: 3e-6 } } }), /^try_it: scopes: basys2\.tdiv: a time base of /);
  assert.equal(await err({ project: 'bs', device: 'basys2', time_ns: 1e6, scopes: { basys2: [] } }), 'try_it: scopes: basys2: { ch1, ch2, setting: value }');
  assert.equal(await err({ project: 'bs', device: 'basys2', time_ns: 1e6, scopes: { OSC9: { tdiv: 1e-3 } } }), "try_it: scopes: no oscilloscope or FPGA 'OSC9' on the bench (basys2)");
});

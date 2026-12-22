// The triggers of a Simulate run on the bench (#5497: core/bench-trigger.js): the decoders read as the lines grow, against
// the whole lines read at once; the triggers' refusals and texts; the uart-avr, spi-avr and i2c-avr examples stopped at a
// byte, a transfer and an address, each stop against what the run with no trigger's report and waves have, and the resumed
// run against it; a trigger with a breakpoint; a trigger of a signal not run, a warning; the Simulation Properties and the
// MCP's tools; the lines in Portuguese.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { SpiLinkDecoder, I2cLinkDecoder, decodeSpi, decodeI2c, wiredAnd } from '../core/bench-decode.js';
import { triggerText, sawText, setTriggers, triggerSignals } from '../core/bench-trigger.js';
import { triggersRefusal } from '../core/bench-trigger-list.js';
import { stopText } from '../core/bench-breaks.js';
import { simulateSettingsOf, withSimulateSettings } from '../core/bench-alone.js';
import { recordNodes, systemWaves } from '../core/bench-waves.js';
import { systemReport } from '../core/bench-run.js';
import { wireFrames } from '../core/bench-build.js';
import * as V from '../core/values.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;
// (a line of the console as it draws it: its tag kept)
const tr = x => { const m = /^((?:ERROR|WARNING): )(.*)$/s.exec(x); return m ? m[1] + t(m[2]) : t(x); };

let tmp;
before(async () => { tmp = await scratchEnv('silinx-trigger-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { systemRun } = await import('../server/mcp-bench-sim.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { isError: r.isError, text: r.content[0].text, data: r.structuredContent };
};
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const example = async (name, ex) => { await ok('new_project_from_example', { name, example: ex }); };

// a generator of numbers (a fixed seed)
const rng = (s) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
// lines that change at random times, some at the same time
function randomLines(n, names, seed) {
  const r = rng(seed), out = Object.fromEntries(names.map(k => [k, [0, 1]]));
  let t = 0;
  for (let i = 0; i < n; i++) { t += Math.floor(r() * 3); const k = names[Math.floor(r() * names.length)]; out[k].push(t, [0, 1, null][Math.floor(r() * 2.2)]); }
  return { lines: out, end: t };
}
// the lines grown to a time, then another: each array as a link's `sent` is, `read(before)` after each
function grown(lines, end, seed, make, read) {
  const live = Object.fromEntries(Object.keys(lines).map(k => [k, []])), at = Object.fromEntries(Object.keys(lines).map(k => [k, 0])), d = make(live), r = rng(seed);
  for (let t = 0; t <= end + 1; t += 1 + Math.floor(r() * 9)) {
    for (const [k, l] of Object.entries(lines)) for (; at[k] < l.length && l[at[k]] < t; at[k] += 2) live[k].push(l[at[k]], l[at[k] + 1]);
    read(d, t);
  }
  for (const [k, l] of Object.entries(lines)) live[k].push(...l.slice(at[k]));
  read(d, Infinity);
  return d;
}

test('#5497 an SPI and an I²C bus read as their lines grow: what the whole lines give', () => {
  let spi = 0, i2c = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s = randomLines(3000, ['sck', 'mosi', 'miso', 'ss'], seed);
    // (SS mostly low: transfers whole)
    s.lines.ss = [0, 1, 5, 0, Math.floor(s.end / 2), 1, Math.floor(s.end / 2) + 9, 0];
    for (const mode of [0, 1, 2, 3]) {
      const got = [], want = decodeSpi(s.lines, { mode });
      const d = grown(s.lines, s.end, seed, l => new SpiLinkDecoder(l, { mode }), (x, t) => got.push(...x.run(t).take()));
      assert.deepEqual([got.map(({ end, ...x }) => x), Math.round(d.fastest)], [want.transfers, want.hz], `SPI ${seed} mode ${mode}`);
      assert.ok(got.every(x => x.end >= x.t));
      spi += got.length;
    }
    const b = randomLines(6000, ['scl', 'scl', 'scl', 'sda', 'back'], seed), bytes = [];
    const want = decodeI2c({ scl: b.lines.scl, sda: wiredAnd(b.lines.sda, b.lines.back) });
    const d = grown(b.lines, b.end, seed, l => new I2cLinkDecoder(l, { onByte: (t, x, data) => bytes.push([t, data]) }), (x, t) => x.run(t)).end();
    assert.deepEqual([d.out, Math.round(d.fastest)], [want.transfers, want.hz], `I²C ${seed}`);
    assert.equal(bytes.length, want.transfers.reduce((n, x) => n + 1 + x.data.length, 0));
    i2c += bytes.length;
  }
  assert.ok(spi > 1000 && i2c > 10, `${spi} SPI transfers, ${i2c} I²C bytes`);
});

test('#5497 the triggers\' refusals, their texts, kept in the Simulation Properties', () => {
  const no = (x, why) => assert.equal(triggersRefusal(x), why);
  no({}, 'triggers: a list of { kind, on, … }');
  no([{ kind: 'can', on: 'c' }], 'triggers[0]: its kind is one of edge, uart, spi, i2c');
  no([{ kind: 'uart' }], 'triggers[0]: on: the signal or the cable it watches');
  no([{ kind: 'edge', on: 'uno.D13' }], 'triggers[0]: edge: rising, falling, any');
  no([{ kind: 'uart', on: 's' }, { kind: 'uart', on: 's', byte: 256 }], 'triggers[1]: byte: a byte, 0 to 255');
  no([{ kind: 'uart', on: 's', byte: 'A' }], 'triggers[0]: byte: a byte, 0 to 255');
  no([{ kind: 'spi', on: 's', byte: 1 }], 'triggers[0]: spi has no \'byte\' (mosi, miso)');
  no([{ kind: 'i2c', on: 's', addr: 128 }], 'triggers[0]: addr: an I²C address, 0 to 127');
  no([{ kind: 'i2c', on: 's', dir: 'up' }], 'triggers[0]: dir: read, write');
  no([], null);
  const all = [{ kind: 'edge', on: 'uno.D13', edge: 'any' }, { kind: 'uart', on: 'serial', byte: 65 }, { kind: 'uart', on: 'serial_uno' }, { kind: 'spi', on: 'bus' }, { kind: 'spi', on: 'bus', mosi: 0x9f, miso: 1 },
    { kind: 'i2c', on: 'bus' }, { kind: 'i2c', on: 'bus', addr: 0x42, dir: 'read' }, { kind: 'i2c', on: 'bus', addr: 0x42, dir: 'write', byte: 5 }];
  no(all, null);
  assert.deepEqual(all.map(triggerText), ['uno.D13 any edge', "serial byte 0x41 'A'", 'serial_uno any byte', 'bus any transfer', 'bus MOSI 0x9F, MISO 0x01', 'bus transfer', 'bus read from 0x42', 'bus write to 0x42, byte 0x05']);
  assert.equal(sawText({ trigger: all[7], saw: { addr: 0x42, dir: 'write', byte: 5, ack: false } }), 'bus write to 0x42, byte 0x05 (NACK)');
  assert.equal(sawText({ trigger: all[1], saw: { wire: 'serial_uno', byte: 65, error: 'framing' } }), "serial_uno byte 0x41 'A' (a framing error)");
  // (the properties: kept with the fields given alone, cleared, one that cannot be left out when read, refused when set)
  const sys = { nodes: [], links: [] };
  const pj = withSimulateSettings({ name: 'p' }, sys, { triggers: [{ ...all[1], byte: 65 }, { ...all[2], byte: null }] });
  assert.deepEqual(pj.system, { simulate: { triggers: [{ kind: 'uart', on: 'serial', byte: 65 }, { kind: 'uart', on: 'serial_uno' }] } });
  assert.deepEqual(simulateSettingsOf(pj, sys).triggers, pj.system.simulate.triggers);
  assert.equal(withSimulateSettings(pj, sys, { triggers: [] }).system, undefined);
  assert.deepEqual(simulateSettingsOf({ system: { simulate: { triggers: [{ kind: 'x' }] } } }, sys).triggers, []);
  assert.deepEqual(withSimulateSettings(pj, sys, { triggers: [{ kind: 'x' }] }), { error: 'triggers[0]: its kind is one of edge, uart, spi, i2c' });
});

// the project's bench made ready for `ms`, its pins recorded, its triggers set
async function bench(name, triggers, ms) {
  const { ready, sys } = await systemRun(name, 'bench.circ.json', { ms });
  assert.equal(ready.error, undefined);
  recordNodes(ready.sim, sys);
  setTriggers(ready, triggers);
  return ready;
}
// run to `until`, on after each stop: the stops, each checked to be past what it saw and within its window
function through(sim, until) {
  const stops = [];
  for (let x = sim.run(until); x.stopped; x = sim.run(until)) { assert.ok(x.stopped.t <= sim.now); stops.push(x.stopped); assert.equal(sim.resume(), null); }
  return stops;
}
const wavesOf = r => Object.fromEntries(systemWaves(r.sim, { frames: wireFrames(r.wires) }).design.signals.map(s => [s.path, `${s.wave.t.join()}|${s.wave.v.map(String).join()}`]));
const quiet = sim => assert.deepEqual([sim.stats.late, sim.messages('warning'), sim.messages('error')], [0, [], []]);

test('#5497 uart-avr stopped at a trigger on its UART cable: at each byte, the resumed run the run with none', { timeout: 120000 }, async () => {
  await example('ut', 'uart-avr');
  const plain = await bench('ut', [], 30);
  assert.equal(plain.sim.triggers, null);
  plain.sim.run(30e9);
  const want = wavesOf(plain), sent = systemReport(plain).traffic;
  const all = sent.flatMap(t => t.bytes.map(b => ({ wire: t.wire, ...b })));
  assert.ok(sent.length === 2 && sent.every(t => t.bytes.length > 3), 'both ways have bytes');
  // (a cable: both its wires; a wire: its own; a byte: those alone)
  const first = sent.find(t => t.wire === 'serial_uno').bytes[1].byte;
  for (const [trigger, bytes] of [[{ kind: 'uart', on: 'serial' }, all], [{ kind: 'uart', on: 'serial_fpga' }, all.filter(b => b.wire === 'serial_fpga')],
    [{ kind: 'uart', on: 'serial_uno', byte: first }, all.filter(b => b.wire === 'serial_uno' && b.byte === first)]]) {
    const r = await bench('ut', [trigger], 30), stops = through(r.sim, 30e9), bit = r.sim.links.get('serial_uno').bit;
    const whole = bytes.filter(b => b.t + 9.5 * bit < 30e9).sort((a, b) => a.t - b.t);
    assert.deepEqual(stops.map(s => [s.saw.wire, s.saw.byte, s.t]), whole.map(b => [b.wire, b.byte, Math.round(b.t + 9.5 * bit)]), triggerText(trigger));
    assert.ok(stops.length > 0);
    assert.deepEqual(wavesOf(r), want);
    assert.equal(r.sim.stats.windows, plain.sim.stats.windows, 'the same windows');
    quiet(r.sim);
  }
});

test('#5497 a pin\'s edges: those of its wave, its device\'s output, its input, a cable\'s wire; with a breakpoint\'s stops beside', { timeout: 120000 }, async () => {
  const plain = await bench('ut', [], 30);
  plain.sim.run(30e9);
  const want = wavesOf(plain);
  const known = path => { const w = systemWaves(plain.sim, {}).design.signals.find(s => s.path === path).wave; return w.t.map((t, i) => [t, w.v[i]]).filter(([, v]) => !v.x).map(([t, v]) => [t, V.toNum(v)]); };
  for (const [on, path] of [['serial_uno', 'system.links.serial_uno'], ['fpga.tx', 'system.fpga.tx']]) {
    for (const edge of ['rising', 'falling', 'any']) {
      const r = await bench('ut', [{ kind: 'edge', on, edge }], 30), stops = through(r.sim, 30e9);
      const ch = known(path).filter(([, v], i, a) => i && v !== a[i - 1][1] && (edge === 'any' || (edge === 'rising') === (v === 1)));
      assert.ok(ch.length > 5, `${on} ${ch.length}`);
      assert.deepEqual(stops.map(s => [s.t, s.saw.level]), ch, `${on} ${edge}`);
      assert.deepEqual(wavesOf(r), want);
      quiet(r.sim);
    }
  }
  // (with a breakpoint in the polling loop too: both kinds of stop, the run the same)
  const hello = fs.readFileSync(new URL('../examples/uart-avr/uno/hello.asm', import.meta.url), 'utf8').split('\n');
  await ok('set_process_properties', { project: 'ut', simulation: { breakpoints: [{ file: 'uno/hello.asm', line: hello.findIndex(l => l.startsWith('show:')) + 2 }] } });
  const r = await bench('ut', [{ kind: 'uart', on: 'serial' }], 30), stops = through(r.sim, 30e9);
  await ok('set_process_properties', { project: 'ut', simulation: { breakpoints: [] } });
  assert.ok(stops.some(s => s.node === 'uno') && stops.some(s => s.trigger));
  assert.deepEqual(wavesOf(r), want);
  quiet(r.sim);
});

test('#5497 spi-avr and i2c-avr: a transfer\'s byte, an address, a data byte, as the run\'s report has them', { timeout: 120000 }, async () => {
  await example('st', 'spi-avr');
  await example('it', 'i2c-avr');
  const plain = {};
  for (const n of ['st', 'it']) { const r = plain[n] = await bench(n, [], 100); r.sim.run(100e9); }
  const spi = systemReport(plain.st).spi[0], i2c = systemReport(plain.it).i2c[0];
  assert.ok(spi.transfers.length > 1 && i2c.transfers.length > 1);
  const x = spi.transfers[1], a = i2c.transfers.find(t => t.data.length);
  const run = async (n, trigger) => { const r = await bench(n, [trigger], 100), stops = through(r.sim, 100e9); assert.deepEqual(wavesOf(r), wavesOf(plain[n])); quiet(r.sim); return stops.map(s => s.saw); };
  assert.deepEqual(await run('st', { kind: 'spi', on: spi.link }), spi.transfers.map(({ mosi, miso }) => ({ mosi, miso })));
  assert.deepEqual(await run('st', { kind: 'spi', on: spi.link, mosi: x.mosi, miso: x.miso }), spi.transfers.filter(t => t.mosi === x.mosi && t.miso === x.miso).map(({ mosi, miso }) => ({ mosi, miso })));
  const dir = t => (t.read ? 'read' : 'write');
  assert.deepEqual(await run('it', { kind: 'i2c', on: i2c.link }), i2c.transfers.map(t => ({ addr: t.addr, dir: dir(t), ack: t.ack })));
  assert.deepEqual(await run('it', { kind: 'i2c', on: i2c.link, addr: a.addr, dir: dir(a), byte: a.data[0].byte }),
    i2c.transfers.filter(t => t.addr === a.addr && t.read === a.read).flatMap(t => t.data.filter(d => d.byte === a.data[0].byte).map(d => ({ addr: t.addr, dir: dir(t), ack: d.ack, byte: d.byte }))));
  assert.deepEqual(await run('it', { kind: 'i2c', on: i2c.link, addr: a.addr ^ 1 }), []);
});

test('#5497 triggers set while the run is stopped: from then on; a signal not run, a warning; the signals there are', { timeout: 120000 }, async () => {
  const r = await bench('ut', [], 30);
  const s = triggerSignals(r);
  assert.deepEqual([s.uart, s.spi, s.i2c, s.wires], [['serial', 'serial_uno', 'serial_fpga'], [], [], ['serial_uno', 'serial_fpga']]);
  assert.ok(s.pins.includes('uno.D13') && s.pins.includes('fpga.tx') && s.pins.includes('fpga.rx'), s.pins.join());
  r.sim.run(10e9);
  setTriggers(r, [{ kind: 'uart', on: 'serial' }]);
  const stops = through(r.sim, 30e9);
  assert.ok(stops.length && stops.every(x => x.t >= 10e9 - 1e6), `${stops[0]?.t}`);
  setTriggers(r, [{ kind: 'spi', on: 'serial' }, { kind: 'edge', on: 'uno.D99', edge: 'any' }]);
  assert.equal(r.sim.triggers, null);
  assert.deepEqual(r.sim.messages('warning'), ["trigger: no SPI cable 'serial' in this run: left out", "trigger: no pin or wire 'uno.D99' in this run: left out"]);
});

test('#5497 the MCP: set_process_properties\' triggers; simulate stops at the first, says what it saw, goes on with debug', { timeout: 120000 }, async () => {
  const set = await ok('set_process_properties', { project: 'ut', simulation: { ms: 30, triggers: [{ kind: 'uart', on: 'serial_uno' }] } });
  assert.match(set.text, /for 30 ms, its triggers serial_uno any byte\.$/);
  assert.deepEqual(set.data.simulation.triggers, [{ kind: 'uart', on: 'serial_uno' }]);
  const s = await ok('simulate', { project: 'ut' });
  const line = s.text.split('\n').find(l => /stopped by the trigger/.test(l));
  assert.match(line, /^Simulate Bench: stopped by the trigger serial_uno byte 0x[0-9A-F]{2}( '.')?, at [\d.]+ (µs|ms)$/);
  assert.deepEqual([s.data.stopped.trigger, s.data.stopped.saw.wire, s.data.warnings], [{ kind: 'uart', on: 'serial_uno' }, 'serial_uno', []]);
  // (on to the next, and the next: each stop)
  const on = await ok('simulate', { project: 'ut', debug: ['continue', 'continue'] });
  assert.equal(on.data.stops.length, 3);
  assert.ok(on.data.stops.every(x => x.saw && x.trigger));
  // (a step: no processor stopped)
  const no = await call('simulate', { project: 'ut', debug: ['into'] });
  assert.deepEqual([no.isError, no.text], [true, 'simulate: debug: the run stopped at a trigger, no processor with it: it goes on, no step']);
  // (a Try it has none; one refused)
  const t = await ok('try_it', { bench: true, project: 'ut', time_ns: 30e6, controls: [] });
  assert.equal(t.data.stopped, undefined);
  const bad = await call('set_process_properties', { project: 'ut', simulation: { triggers: [{ kind: 'uart', on: 'serial', byte: 300 }] } });
  assert.deepEqual([bad.isError, bad.text], [true, 'set_process_properties: simulation: triggers[0]: byte: a byte, 0 to 255']);
  // (one of a cable that is not on the bench: the whole run, a warning)
  await ok('set_process_properties', { project: 'ut', simulation: { triggers: [{ kind: 'i2c', on: 'bus' }] } });
  const w = await ok('simulate', { project: 'ut' });
  assert.deepEqual([w.data.stopped, w.data.warnings], [undefined, ["trigger: no I²C cable 'bus' in this run: left out"]]);
});

test('#5497 a trigger\'s lines in Portuguese', () => {
  const at = (trigger, saw) => tr(`Simulate Bench: ${stopText({ trigger, saw, t: 25e8 })}.`);
  assert.equal(at({ kind: 'edge', on: 'uno.D13', edge: 'any' }, { level: 1 }), 'Simular a Bancada: parado pelo disparo uno.D13 a subir, aos 2.5 ms.');
  assert.equal(at({ kind: 'edge', on: 'uno.D13', edge: 'any' }, { level: 0 }), 'Simular a Bancada: parado pelo disparo uno.D13 a descer, aos 2.5 ms.');
  assert.equal(at({ kind: 'uart', on: 's' }, { wire: 's_uno', byte: 65, error: 'framing' }), "Simular a Bancada: parado pelo disparo s_uno byte 0x41 'A' (um erro de trama), aos 2.5 ms.");
  assert.equal(at({ kind: 'spi', on: 'bus' }, { mosi: 1, miso: 2 }), 'Simular a Bancada: parado pelo disparo bus MOSI 0x01, MISO 0x02, aos 2.5 ms.');
  assert.equal(at({ kind: 'i2c', on: 'bus' }, { addr: 0x42, dir: 'write', byte: 5, ack: true }), 'Simular a Bancada: parado pelo disparo bus escrita em 0x42, byte 0x05, aos 2.5 ms.');
  assert.equal(at({ kind: 'i2c', on: 'bus' }, { addr: 0x42, dir: 'read', ack: false }), 'Simular a Bancada: parado pelo disparo bus leitura de 0x42 (NACK), aos 2.5 ms.');
  assert.equal(tr("WARNING: trigger: no SPI cable 'bus' in this run: left out"), "WARNING: disparo: nenhum cabo SPI 'bus' nesta simulação: fica de fora");
  assert.equal(tr("WARNING: trigger: no pin or wire 'uno.D9' in this run: left out"), "WARNING: disparo: nenhum pino ou fio 'uno.D9' nesta simulação: fica de fora");
});

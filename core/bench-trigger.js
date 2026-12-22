// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The triggers of a Simulate run on the bench (#5497): conditions on its signals that stop it as a breakpoint does, at
// the end of the scheduler's window they fall in (core/bench-sim.js: `sim.triggers`, asked at each window's end; none:
// nothing is read, and the windows are the same with triggers and without, so the run is). The Simulation Properties'
// (silinx.json's system.simulate.triggers), each { kind, on, … }:
// (their list checked and kept: core/bench-trigger-list.js):
//
//   edge   on: a device's pin ('uno.D13', its level on the board as its wave has it) or a cable's wire ('serial_uno');
//          edge: 'rising', 'falling' or 'any'
//   uart   on: a UART cable ('serial': both ways) or one of its wires ('serial_uno'); byte: 0 to 255 (left out: any)
//   spi    on: an SPI cable; mosi, miso: a byte each (left out: any)
//   i2c    on: an I²C cable; addr: 0 to 127, dir: 'read' or 'write' (left out: any); byte: a data byte (left out: the
//          transfer's address is what stops)
//
// Each change read once, those before the window's end alone: every device has run to there (a processor stopped before it
// first catches up). Isomorphic module, no DOM.
import { UartLinkDecoder, SpiLinkDecoder, I2cLinkDecoder, byteText } from './bench-decode.js';

const KIND_NAMES = { uart: 'UART', spi: 'SPI', i2c: 'I²C' };

const hex = b => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`;

/** A trigger as a line names it: 'uno.D13 rising', 'serial_uno byte 0x41 'A'', 'sensor write to 0x68'. */
export function triggerText(x) {
  if (x.kind === 'edge') return `${x.on} ${x.edge === 'any' ? 'any edge' : x.edge}`;
  if (x.kind === 'uart') return `${x.on} ${x.byte == null ? 'any byte' : `byte ${byteText(x.byte)}`}`;
  if (x.kind === 'spi') return `${x.on} ${['mosi', 'miso'].filter(k => x[k] != null).map(k => `${k.toUpperCase()} ${hex(x[k])}`).join(', ') || 'any transfer'}`;
  const to = `${x.dir ?? 'transfer'}${x.addr == null ? '' : `${x.dir === 'read' ? ' from' : ' to'} ${hex(x.addr)}`}`;
  return `${x.on} ${to}${x.byte == null ? '' : `, byte ${hex(x.byte)}`}`;
}

/** What a trigger's stop saw (`s`: the scheduler's stopped, { trigger, saw, t }), as its line says it. */
export function sawText({ trigger: x, saw }) {
  if (x.kind === 'edge') return `${x.on} ${saw.level ? 'rising' : 'falling'}`;
  if (x.kind === 'uart') return `${saw.wire} byte ${byteText(saw.byte)}${saw.error ? ` (a ${saw.error} error)` : ''}`;
  if (x.kind === 'spi') return `${x.on} MOSI ${hex(saw.mosi)}, MISO ${hex(saw.miso)}`;
  return `${x.on} ${saw.dir} ${saw.dir === 'read' ? 'from' : 'to'} ${hex(saw.addr)}${saw.byte == null ? '' : `, byte ${hex(saw.byte)}`}${saw.ack ? '' : ' (NACK)'}`;
}

// a line's changes read as they grow, `n` numbers each ([t, level, …]): next(before) the next one before that time
const reader = (ch, n, k = 0) => ({ peek: () => (k < ch.length ? ch[k] : Infinity), take: () => { const c = ch.slice(k, k + n); k += n; return c; } });

// a pin's level on the board as its wave has it (core/bench-waves.js boardLevel): what its device drives, else what
// reaches it (its cable, what holds it from outside), else its pull-up; or a wire's, its source's
function edges(sim, x, wires) {
  const own = [], back = [];
  if (wires.some(w => w.name === x.on)) own.push(reader(sim.links.get(x.on).sent, 2));
  else {
    const rec = sim.recorded.get(x.on), out = sim.outLinks.get(x.on)?.[0], into = sim.drivenBy.get(x.on);
    if (rec) own.push(reader(rec, 3)); else if (out) own.push(reader(out.sent, 2));
    if (into) back.push(reader(into.trace, 2));
    if (!own.length && !back.length) return null;
  }
  let v = null, weak = false, b = null, last = null, held = false;
  return (before, hit) => {
    // (held from outside from some time on: a button, a header pin)
    if (!held && sim.held.has(x.on)) { back.push(reader(sim.held.get(x.on), 2)); held = true; }
    for (;;) {
      const t = Math.min(...own.map(r => r.peek()), ...back.map(r => r.peek()));
      if (t === Infinity || t >= before) return;
      for (const r of own) if (r.peek() === t) { const c = r.take(); v = c[1]; weak = !!c[2]; }
      for (const r of back) if (r.peek() === t) b = r.take()[1];
      const level = v != null && !weak ? v : b ?? v;
      if (level == null) continue;   // (unknown: neither level, the last known one kept)
      const now = level ? 1 : 0, was = last;
      last = now;
      if (was != null && was !== now && (x.edge === 'any' || (x.edge === 'rising') === (now === 1))) hit(t, { level: now });
    }
  };
}

function uarts(sim, x, wires) {
  const ws = wires.filter(w => w.kind === 'uart' && (w.name === x.on || w.link === x.on)).map(w => ({ name: w.name, d: new UartLinkDecoder({ baud: w.baud, frame: w.frame ?? '8N1' }), sent: sim.links.get(w.name).sent, k: 0 }));
  if (!ws.length) return null;
  return (before, hit) => {
    for (const w of ws) {
      const from = w.k;
      while (w.k < w.sent.length && w.sent[w.k] < before) w.k += 2;
      if (w.k > from) w.d.feed(w.sent.slice(from, w.k));
      w.d.sampleTo(before);
      // (its time: its last stop bit's middle, where it is whole)
      for (const b of w.d.take()) if (x.byte == null || b.byte === x.byte) hit(Math.round(b.t + (w.d.n - 0.5) * w.d.bit), { wire: w.name, byte: b.byte, error: b.error });
    }
  };
}

// a cable's wires by their line ({ sck: its wire, … }), or null when it is not one of `kind`
function lines(sim, x, wires) {
  const ws = wires.filter(w => w.kind === x.kind && w.link === x.on);
  return ws.length ? { of: line => ws.find(w => w.line === line), sent: line => { const w = ws.find(y => y.line === line); return w && sim.links.get(w.name).sent; } } : null;
}

function spis(sim, x, wires) {
  const l = lines(sim, x, wires);
  if (!l) return null;
  const d = new SpiLinkDecoder({ sck: l.sent('sck'), mosi: l.sent('mosi'), miso: l.sent('miso'), ss: l.sent('ss') ?? null }, { mode: l.of('sck').mode });
  return (before, hit) => {
    for (const { end, mosi, miso } of d.run(before).take()) if ((x.mosi == null || mosi === x.mosi) && (x.miso == null || miso === x.miso)) hit(end, { mosi, miso });
  };
}

function i2cs(sim, x, wires) {
  const l = lines(sim, x, wires);
  if (!l) return null;
  let hit = null;
  const onByte = (t, r, data) => {
    const dir = r.read ? 'read' : 'write';
    if ((data == null) !== (x.byte == null) || (x.addr != null && r.addr !== x.addr) || (x.dir != null && dir !== x.dir)) return;
    if (data && data.byte !== x.byte) return;
    hit(t, { addr: r.addr, dir, ack: (data ?? r).ack, ...(data ? { byte: data.byte } : {}) });
  };
  const d = new I2cLinkDecoder({ scl: l.sent('scl'), sda: l.sent('sda'), back: l.sent('sda_back') ?? null }, { onByte });
  return (before, h) => { hit = h; d.run(before); d.out.length = 0; };
}

const WATCH = { edge: edges, uart: uarts, spi: spis, i2c: i2cs };

/** The run's (systemFromInputs's { sim, wires }; its pins recorded first) triggers set to `list` (none: null), from its
 *  time now on. A trigger on a signal the run does not have, a device's or a cable's of those not run, is left out, said
 *  as a warning of the run. */
export function setTriggers({ sim, wires }, list = []) {
  const on = [], warn = text => sim.log.push({ node: 'trigger', kind: 'warning', text });
  for (const x of list ?? []) {
    const read = WATCH[x.kind](sim, x, wires);
    if (read) on.push({ trigger: x, read });
    else if (x.kind === 'edge') warn(`no pin or wire '${x.on}' in this run: left out`);
    else warn(`no ${KIND_NAMES[x.kind]} cable '${x.on}' in this run: left out`);
  }
  // (each one's stops up to `now`, in time order)
  const check = now => {
    const hits = [];
    for (const { trigger, read } of on) read(now, (t, saw) => hits.push({ trigger, saw, t }));
    return hits.sort((a, b) => a.t - b.t);
  };
  if (sim.now > 0) check(sim.now);   // (what is past already stops nothing)
  sim.triggers = on.length ? { check } : null;
}

/** The signals a run's triggers may watch ({ pins, wires, uart, spi, i2c }: 'device.pin' names, wires' names, cables' ids;
 *  a UART's cable and each of its wires). */
export function triggerSignals({ sim, wires }) {
  const cables = kind => [...new Set(wires.filter(w => w.kind === kind).map(w => w.link))];
  const pins = [...new Set([...sim.recorded.keys(), ...sim.outLinks.keys(), ...sim.drivenBy.keys()])];
  return { pins, wires: wires.filter(w => w.kind !== 'analog' && w.kind !== 'mqtt').map(w => w.name),
    uart: [...cables('uart'), ...wires.filter(w => w.kind === 'uart').map(w => w.name)], spi: cables('spi'), i2c: cables('i2c') };
}

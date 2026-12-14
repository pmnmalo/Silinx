// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench's run (core/bench-host.js, the System worker's, #8075) waits for SystemVerilog's interfaces' flattening
// (loaded lazily, #8034: packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js) before it compiles: a Basys2 whose design
// uses an interface, its init sent before the flattening is loaded, is ready and runs (its LEDs count); it never says
// "SystemVerilog's interfaces are not loaded yet".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSystem } from '../core/bench-doc.js';
import { systemInputs } from '../core/bench-run.js';
import { hostSystemRun } from '../core/bench-host.js';
import { interfacesLoaded, loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

const SV = `interface bus_if #(parameter W = 8) (input logic clk);
  logic [W-1:0] data;
  logic valid, ready;
  modport master (output data, valid, input ready, clk);
  modport slave (input data, valid, clk, output ready);
endinterface : bus_if
module producer (bus_if.master b);
  always_ff @(posedge b.clk) if (b.ready) begin b.data <= b.data + 1; b.valid <= 1'b1; end
endmodule
module consumer (bus_if.slave b, output logic [7:0] last);
  assign b.ready = 1'b1;
  always_ff @(posedge b.clk) if (b.valid) last <= b.data;
endmodule
module top (input logic clk, output logic [7:0] led);
  bus_if bus (.clk(clk));
  producer p (.b(bus));
  consumer c (.b(bus.slave), .last(led));
endmodule
`;
const PINS = { clk: 'B8', ...Object.fromEntries(['M5', 'M11', 'P7', 'P6', 'N5', 'N4', 'P4', 'G1'].map((p, k) => [`led<${k}>`, p])) };
const KEY = Symbol.for('silinx.svInterfaces');

test('#8075 the bench\'s run waits for SystemVerilog\'s interfaces before it compiles: a Basys2\'s design with an interface, its init before they are loaded, ready and running', async (t) => {
  const sources = [{ path: 'top.sv', lang: 'verilog', role: 'design', text: SV }];
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'w', nodes: [{ id: 'fpga', kind: 'fpga', module: 'top', board: 'basys2', pins: PINS, interfaces: [] }], links: [] });
  const ins = await systemInputs(sys, { ports: { top: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 8 }] },
    netlist: () => null, firmware: () => '', engines: { fpga: 'event' }, rtl: () => ({ sources, top: 'top' }) });
  assert.equal(ins.error, undefined);
  // (the flattening not loaded yet, as a worker whose background load has not ended: the one this process started ended
  // first, then forgotten)
  await loadInterfaces();
  delete globalThis[KEY];
  assert.equal(interfacesLoaded(), false);
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  port1.postMessage({ type: 'init', system: ins.system, inputs: ins, emulate: true });
  t.after(() => port1.close());
  const ready = await next();
  assert.equal(ready.type, 'ready', JSON.stringify(ready));
  assert.equal(interfacesLoaded(), true);
  port1.postMessage({ type: 'run', id: 1, until: 40 * 20000 });
  const s = await next();
  assert.equal(s.type, 'state', JSON.stringify(s).slice(0, 300));
  // (its LEDs counting: lit a share of the time, the low ones most; no error)
  assert.ok(s.boards.fpga.leds.some((v) => v > 0), JSON.stringify(s.boards.fpga.leds));
  assert.deepEqual([s.report.errors, s.report.warnings], [[], []]);
});

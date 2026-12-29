// The Cyclone V's ports with no pin (#9652), with the real nextpnr-mistral: it places none itself and stops on one, used by the
// design or not (an input nothing reads, an output nothing drives, a constant one, an inout left alone), so the flow's error,
// said before it runs, names them all; with a pin each, the same design is placed and routed, no
// warning but the synthesis's of the output nothing drives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, yosysNode, nextpnrMistralNode } from '../packages/silinx-fpga/src/node.js';
import { enabledPorts } from '../packages/silinx-fpga/src/open-flow-mistral.js';

const TOP = 'module top(input clk, input spare, output reg led, output nc, output one, inout io);\n  assign one = 1\'b1;\n  always @(posedge clk) led <= ~led;\nendmodule\n';
const PIN = { clk: 'PIN_M9', led: 'PIN_AA2', spare: 'PIN_U13', nc: 'PIN_AA1', one: 'PIN_W2', io: 'PIN_Y3' };   // (the DE0-CV's)
const YOSYS = ['WARNING:Yosys - Wire top.\\nc is used but has no driver.'];   // (the output nothing drives: the synthesis's, right)
const SPEC = { top: 'top', family: 'cyclone5', device: '5ceba4', pkg: 'f23', speed: 'c7', steps: ['synth', 'translate', 'par'] };
const qsf = ports => ports.map(p => `set_location_assignment ${PIN[p]} -to ${p}\n`).join('');

/** The flow on TOP with pins for these ports, nextpnr-mistral the real one: its result, its log, the arguments and files of each run. */
async function flow(ports, src = TOP) {
  const log = [], files = {}, calls = [], real = nextpnrMistralNode();
  const np = { data: m => real.data(m), run: (args, given, onLine) => { calls.push({ args, files: given }); return real.run(args, given, onLine); } };
  const r = await runFlow(SPEC, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: src }], ucf: qsf(ports), ucfName: 'top.qsf',
    yosys: yosysNode, nextpnr: { cyclone5: np }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} });
  return { r, log, calls, real, warnings: log.filter(l => /warning/i.test(l)) };
}

test('ports with no pin: an error before nextpnr-mistral runs, the unused ones named too; it does stop on each of them; none with a pin each', { timeout: 300000 }, async () => {
  const none = await flow(['clk', 'led']);
  assert.equal(none.r.ok, false);
  assert.equal(none.r.error, 'nextpnr-mistral places no port itself: the ports spare, nc, one, io have no pin');
  assert.deepEqual([none.calls.length, none.warnings], [0, YOSYS]);

  const all = await flow(Object.keys(PIN));
  assert.ok(all.r.ok, all.r.error);
  assert.deepEqual([all.calls.length, all.warnings], [1, YOSYS]);
  // the same netlist given to nextpnr-mistral itself with one port's pin left out: it stops on that port's buffer (when a later
  // nextpnr-mistral places such a port, this fails: the flow's error is then to go)
  const [{ args, files }] = all.calls;
  for (const p of ['spare', 'nc', 'one', 'io']) {
    const lines = [];
    await assert.rejects(all.real.run(args, { ...files, 'design.qsf': qsf(Object.keys(PIN).filter(x => x !== p)) }, l => lines.push(l)), p);
    assert.match(lines.filter(l => /^ERROR/.test(l)).join('\n'), new RegExp(`^ERROR: Found unconstrained IO '${p}_MISTRAL_\\w+', these are currently unsupported$`));
  }
});

// An output with an enable (#10756): nextpnr-mistral stopped on Yosys's own cell, named after the netlist's.
test('an output with an enable: an error before nextpnr-mistral runs, naming the ports; one always driven, an inout only read or only driven, is built', { timeout: 300000 }, async () => {
  const mod = (ports, body) => `module top(${ports});\n  ${body}\nendmodule\n`;
  const said = (ports, are) => `the Silinx toolchain makes no output with an enable on the Cyclone V: ${ports} ${are} not always driven ('Z' at times)`;
  for (const [src, ports, error] of [
    [mod('input clk, input spare, output led', "assign led = spare ? 1'bz : clk;"), ['clk', 'spare', 'led'], said('the port led', 'is')],
    // (read by the design too; with a register's enable; two of them, and one that is always driven)
    [mod('input clk, input spare, inout io, output led', "assign io = spare ? clk : 1'bz;\n  assign led = io;"), ['clk', 'spare', 'io', 'led'], said('the port io', 'is')],
    [mod('input clk, input spare, output reg one, inout io, output nc, output led', "reg en = 0;\n  always @(posedge clk) begin en <= spare; one <= io; end\n  assign io = en ? 1'b0 : 1'bz;\n  assign nc = en ? 1'bz : one;\n  assign led = en;"),
      Object.keys(PIN), said('the ports io, nc', 'are')],
  ]) {
    const x = await flow(ports, src);
    assert.equal(x.r.ok, false);
    assert.equal(x.r.error, error);
    assert.deepEqual([x.calls.length, x.warnings], [0, []]);
  }
  // (a port's own indexes: [0:3], a range from 2, one bit)
  for (const [range, bit] of [['[0:3]', 0], ['[0:3]', 3], ['[2:5]', 2], ['[5:2]', 5], ['[3:0]', 0], ['[3:3]', 3]]) {
    const x = await flow([], mod(`input clk, input spare, inout ${range} io, output led`, `assign io[${bit}] = spare ? clk : 1'bz;\n  assign led = ^io;`));
    assert.deepEqual([x.r.error, x.calls.length, x.warnings], [said(`the port io[${bit}]`, 'is'), 0, []], `${range} ${bit}`);
  }
  // no pad's enable: a tri-state inside the device is logic; an inout only read, one only driven
  const fine = await flow(['clk', 'spare', 'io', 'nc', 'led'], mod('input clk, input spare, inout io, inout nc, output led', "wire n = spare ? io : 1'bz;\n  assign led = n & clk;\n  assign nc = spare;"));
  assert.ok(fine.r.ok, fine.r.error);
  assert.deepEqual([fine.calls.length, fine.warnings], [1, []]);
});

test('the ports with an enable, by their bits: through an output buffer, on the pin itself, a bus from its own index', () => {
  const tbuf = Y => ({ type: '$_TBUF_', connections: { A: [90], E: [91], Y: [Y] } });
  const net = (ports, cells) => JSON.stringify({ modules: { top: { ports, cells } } });
  assert.deepEqual(enabledPorts(net({ a: { direction: 'input', bits: [90] }, y: { direction: 'output', bits: [2, 3, 4], offset: 4 }, z: { direction: 'inout', bits: [5] } },
    { t0: tbuf(12), o0: { type: 'MISTRAL_OB', connections: { I: [12], PAD: [3] } }, t1: tbuf(13), o1: { type: 'MISTRAL_IO', connections: { I: [13], OE: ['1'], PAD: [5] } }, o2: { type: 'MISTRAL_OB', connections: { I: [90], PAD: [2] } } }), 'top'), ['y[5]', 'z']);
  assert.deepEqual(enabledPorts(net({ y: { direction: 'output', bits: [2] } }, { t: tbuf(2) }), 'top'), ['y']);
  assert.deepEqual(enabledPorts(net({ y: { direction: 'output', bits: ['0'] } }, { o: { type: 'MISTRAL_OB', connections: { I: ['1'], PAD: ['0'] } } }), 'top'), []);
  assert.deepEqual(enabledPorts('{"modules":{}}', 'top'), []);
});

// The Cyclone V's ports with no pin (#9652), with the real nextpnr-mistral: it places none itself and stops on one, used by the
// design or not (an input nothing reads, an output nothing drives, a constant one, an inout left alone), so the flow's error,
// said before it runs, names them all; with a pin each, the same design is placed and routed, no
// warning but the synthesis's of the output nothing drives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, yosysNode, nextpnrMistralNode } from '../packages/silinx-fpga/src/node.js';

const TOP = 'module top(input clk, input spare, output reg led, output nc, output one, inout io);\n  assign one = 1\'b1;\n  always @(posedge clk) led <= ~led;\nendmodule\n';
const PIN = { clk: 'PIN_M9', led: 'PIN_AA2', spare: 'PIN_U13', nc: 'PIN_AA1', one: 'PIN_W2', io: 'PIN_Y3' };   // (the DE0-CV's)
const YOSYS = ['WARNING:Yosys - Wire top.\\nc is used but has no driver.'];   // (the output nothing drives: the synthesis's, right)
const SPEC = { top: 'top', family: 'cyclone5', device: '5ceba4', pkg: 'f23', speed: 'c7', steps: ['synth', 'translate', 'par'] };
const qsf = ports => ports.map(p => `set_location_assignment ${PIN[p]} -to ${p}\n`).join('');

/** The flow on TOP with pins for these ports, nextpnr-mistral the real one: its result, its log, the arguments and files of each run. */
async function flow(ports) {
  const log = [], files = {}, calls = [], real = nextpnrMistralNode();
  const np = { data: m => real.data(m), run: (args, given, onLine) => { calls.push({ args, files: given }); return real.run(args, given, onLine); } };
  const r = await runFlow(SPEC, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: qsf(ports), ucfName: 'top.qsf',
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

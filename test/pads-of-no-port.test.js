// A pad primitive on a net inside the design (#10835): nextpnr built it on a free pin of the ECP5, the MachXO2 and the iCE40, that
// the design never names, and drove what a board has there. Place & Route refuses it before nextpnr runs, naming the instance;
// one on a port, one the synthesis drops (its pad open) and a design with none go on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { padsOfNoPort } from '../packages/silinx-fpga/src/nextpnr-ports.js';

const FAMILIES = [
  ['TRELLIS_IO', { family: 'ecp5', device: 'lfe5u-85f', pkg: 'cabga381', speed: '-6' }, 'ecp5', (n, pad) => `OBZ ${n} (.I(a), .T(en), .O(${pad}));`],
  ['TRELLIS_IO', { family: 'machxo2', device: 'lcmxo2-1200ze', pkg: 'mg132', speed: '-1' }, 'machxo2', (n, pad) => `BB ${n} (.I(a), .T(en), .B(${pad}));`],
  ['SB_IO', { family: 'ice40', device: 'ice40up5k', pkg: 'sg48' }, 'ice40', (n, pad) => `SB_IO #(.PIN_TYPE(6'b101001)) ${n} (.PACKAGE_PIN(${pad}), .OUTPUT_ENABLE(en), .D_OUT_0(a));`],
];
// (nextpnr replaced: whether the flow reaches it is what is asked)
const run = async (spec, tool, body) => {
  let reached = false;
  const files = {}, text = `module t(input a, b, en, inout y, output q);\nwire n, m;\n${body}\nendmodule`;
  const nextpnr = { [tool]: { run: async () => { reached = true; throw new Error('stopped by the test'); } } };
  const r = await runOpenFlow({ top: 't', seed: 1, ...spec, steps: ['synth', 'translate', 'par'] }, { log: () => {}, sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf: null, ucfName: null, yosys: yosysNode, nextpnr,
    write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {} });
  return { reached, ok: r.ok, error: r.error };
};

for (const [type, spec, tool, prim] of FAMILIES) {
  test(`#10835 ${spec.family}: a pad primitive on an internal net stops Place & Route before nextpnr; on a port it goes on`, { timeout: 300000 }, async () => {
    const END = 'A pin that the design does not name would be used: connect the pad to a port of the top module';
    assert.deepEqual(await run(spec, tool, `${prim('u', 'n')}\nassign q = n ^ b;`), { reached: false, ok: false, error: `a pad cell is on no port of <t>: u (${type}). ${END}` });
    assert.deepEqual(await run(spec, tool, `${prim('u', 'n')}\n${prim('v', 'm')}\nassign q = n ^ m ^ b;`), { reached: false, ok: false, error: `2 pad cells are on no port of <t>: u (${type}), v (${type}). ${END}` });
    for (const body of [`${prim('u', 'y')}\nassign q = b;`, 'assign q = a ^ b ^ en;']) assert.equal((await run(spec, tool, body)).reached, true, body);
  });
}

test('#10835 the pad cells of a netlist: by their pad\'s pin, a port\'s bit or not, the first three named', () => {
  const net = (cells) => JSON.stringify({ modules: { t: { attributes: { top: '1' }, ports: { y: { direction: 'inout', bits: [2, 3] } }, cells } } });
  const io = (type, pin, bit) => ({ type, connections: { [pin]: bit == null ? [] : [bit] } });
  assert.equal(padsOfNoPort(net({ a: io('TRELLIS_IO', 'B', 2), b: io('SB_IO', 'PACKAGE_PIN', 3), c: io('SB_IO_OD', 'PACKAGEPIN', 2), d: io('LUT4', 'B', 9) }), 't'), null);
  assert.match(padsOfNoPort(net({ a: io('SB_GB_IO', 'PACKAGE_PIN', 9), b: io('TRELLIS_IO', 'B'), c: io('SB_IO_OD', 'PACKAGEPIN', 'x'), d: io('SB_IO', 'PACKAGE_PIN', 8) }), 't'), /^4 pad cells are on no port of <t>: a \(SB_GB_IO\), b \(TRELLIS_IO\), c \(SB_IO_OD\)…\. A pin/);
});

// The timing of a dual-port block RAM's port B address on the Gowin (#6847, packages/silinx-fpga/src/fpga/gowin/chipdb-timing.js),
// placed and routed by nextpnr-himbaechel-gowin on the Tang Nano 9K's GW1NR-9C at 100 MHz: a DPB whose port B address comes through
// a long chain of adders misses its clock, its critical path ending at an ADB pin; on the package's own chip database, which has no
// check there, the same design is said to meet it (the fault that was hidden). The same RAM with that address straight from
// flip-flops meets it on both, no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { gowinIo } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';

const NAME = '@yowasp/nextpnr-himbaechel-gowin';
const file = f => installedPackageFile(NAME, f);
const corrected = gowinIo(() => import('@yowasp/nextpnr-himbaechel-gowin'), file);
// (as with another version of the package: its own database, as it is)
const own = gowinIo(async () => ({ ...await import('@yowasp/nextpnr-himbaechel-gowin'), version: 'another' }), file);

const design = slow => `module dual(input clk, input d, input we, output reg q);
  reg [13:0] s = 14'h1, t = 14'h2;
  always @(posedge clk) begin s <= {s[12:0], s[13] ^ s[4] ^ s[2] ^ s[0] ^ d}; t <= s; end
  ${slow ? `wire [13:0] y0 = t + {t[6:0], t[13:7]}, y1 = y0 + {y0[4:0], y0[13:5]}, y2 = y1 + {y1[8:0], y1[13:9]}, y3 = y2 + {y2[2:0], y2[13:3]},
    y4 = y3 + {y3[6:0], y3[13:7]}, y5 = y4 + {y4[4:0], y4[13:5]};
  wire [13:0] adb = y5;` : 'wire [13:0] adb = t;'}
  wire [15:0] doa, dob;
  DPB #(.BIT_WIDTH_0(1), .BIT_WIDTH_1(1), .READ_MODE0(1'b0), .READ_MODE1(1'b0), .WRITE_MODE0(2'b00), .WRITE_MODE1(2'b00),
    .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC")) ram (.CLKA(clk), .CLKB(clk), .CEA(1'b1), .CEB(1'b1), .OCEA(1'b1), .OCEB(1'b1),
    .RESETA(1'b0), .RESETB(1'b0), .WREA(we), .WREB(1'b0), .BLKSELA(3'b000), .BLKSELB(3'b000), .ADA(s), .ADB(adb), .DIA({15'b0, d}), .DIB(16'b0), .DOA(doa), .DOB(dob));
  always @(posedge clk) q <= doa[0] ^ dob[0];
endmodule
`;
const CST = 'IO_LOC "clk" 52;\nIO_LOC "d" 25;\nIO_LOC "we" 26;\nIO_LOC "q" 27;\n// create_clock -name clk -period 10.000 [get_ports {clk}]\n';

/** The design placed and routed on `nextpnr`'s database: { clock, warnings, ends: the critical path's last pin }. */
async function route(nextpnr, slow) {
  const log = [], files = {}, lines = [];
  const seen = { ...nextpnr, run: (args, f, onLine) => nextpnr.run(args, f, l => { lines.push(l); onLine(l); }) };
  const r = await runFlow({ top: 'dual', family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', steps: ['synth', 'translate', 'par'] }, {
    log: l => log.push(l), sources: () => [{ path: 'dual.v', lang: 'verilog', text: design(slow) }], ucf: CST, ucfName: 'dual.cst', yosys: yosysNode, nextpnr: { gowin: seen },
    write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} });
  assert.ok(r.ok, `${r.error}\n${log.slice(-20).join('\n')}`);
  assert.match(files['open/routed.json'], /"type": "DPB?"/);
  const path = lines.slice(lines.findLastIndex(l => /Critical path report for clock/.test(l))), end = path.findIndex((l, i) => i && /^\s*$|Critical path report/.test(l));
  const ends = path.slice(0, end < 0 ? undefined : end).map(l => /setup\s.*Source (\S+)/.exec(l)?.[1]).filter(Boolean).pop();
  return { clock: r.report.par.fmax.find(f => f.clock === 'clk'), warnings: log.filter(l => /warning/i.test(l)), ends };
}

test('a port B address through a long chain misses the clock, warned, the critical path ending there; hidden by the package\'s own database', { timeout: 300_000 }, async () => {
  const hidden = await route(own, true), said = await route(corrected, true);
  assert.ok(hidden.clock.achieved > 300, `${hidden.clock.achieved} MHz`);
  assert.deepEqual(hidden.warnings, []);
  assert.doesNotMatch(hidden.ends, /ADB/);
  assert.ok(said.clock.achieved < 70, `${said.clock.achieved} MHz`);
  assert.deepEqual(said.warnings, [`WARNING:Place - Max frequency for clock 'clk_IBUF_I_O': ${said.clock.achieved.toFixed(2)} MHz (FAIL at 100.00 MHz)`]);
  assert.match(said.ends, /^ram\.ADB\d+$/);
});

test('a port B address straight from flip-flops meets it on both databases, no warning', { timeout: 300_000 }, async () => {
  for (const db of [own, corrected]) {
    const r = await route(db, false);
    assert.ok(r.clock.achieved > 200, `${r.clock.achieved} MHz`);
    assert.deepEqual(r.warnings, []);
  }
});

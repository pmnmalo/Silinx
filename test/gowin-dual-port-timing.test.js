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
import { design, CST } from './gowin-dual-port-lib.mjs';

const NAME = '@yowasp/nextpnr-himbaechel-gowin';
const file = f => installedPackageFile(NAME, f);
const corrected = gowinIo(() => import('@yowasp/nextpnr-himbaechel-gowin'), file);
// (as with another version of the package: its own database, as it is)
const own = gowinIo(async () => ({ ...await import('@yowasp/nextpnr-himbaechel-gowin'), version: 'another' }), file);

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
  // (its own chain of LUTs, timed since #12073, meets the clock)
  assert.ok(hidden.clock.achieved > 150, `${hidden.clock.achieved} MHz`);
  assert.deepEqual(hidden.warnings, []);
  assert.doesNotMatch(hidden.ends, /ADB/);
  assert.ok(said.clock.achieved < 70, `${said.clock.achieved} MHz`);
  assert.deepEqual(said.warnings, [`WARNING:Place - Max frequency for clock 'clk_IBUF_I_O': ${said.clock.achieved.toFixed(2)} MHz (FAIL at 100.00 MHz)`]);
  assert.match(said.ends, /^ram\.ADB\d+$/);
});

test('a port B address straight from flip-flops meets it on both databases, no warning', { timeout: 300_000 }, async () => {
  for (const db of [own, corrected]) {
    const r = await route(db, false);
    assert.ok(r.clock.achieved > 150, `${r.clock.achieved} MHz`);
    assert.deepEqual(r.warnings, []);
  }
});

// UI: the Gowin's back end in the browser's real flow worker (#2303): web/js/open-flow-worker.js with nextpnr-himbaechel-gowin
// served by the local server (what the browser's flow sends: nextpnrOwn), a design from HDL to its .fs in memory (gowin_pack, Silinx's
// port, reading the package's resources from the server), no warnings; nextpnr's chip database corrected there too (#6847): a dual-port
// block RAM whose port B address comes through a long chain of adders said to miss its clock (test/gowin-dual-port-timing.test.js, in Node).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// (run in the page) a design through the flow worker, up to the step `want`
const runWorker = async ({ top, text, cst, want }) => {
  const { browserOpenStatus, browserSteps, nextpnrBundleUrl, ownBundle } = await import('/js/open-flow-browser.js');
  const { familyProfile } = await import('/core/family-profile.js');
  const device = { family: 'gowin', part: 'gw1nr-9c', package: 'qn88', speed: '-6' };
  const st = browserOpenStatus(device);
  const steps = browserSteps([want], { family: st.family });
  const root = new URL('/', location.href).href;
  const where = ownBundle(familyProfile('gowin').openFlow, root);
  const w = new Worker(__tt.url('/js/open-flow-worker.js'), { type: 'module' });
  const lines = [], writes = {};
  const done = await new Promise((resolve, reject) => {
    w.onerror = e => reject(new Error(e.message));
    w.onmessage = ({ data }) => {
      if (data.line !== undefined) lines.push(data.line);
      else if (data.write !== undefined) writes[data.write] = data.data;
      else if (data.done) resolve(data.done);
    };
    w.postMessage({ id: 1, spec: { top, part: st.part, device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', family: 'gowin', steps, seed: 1 },
      sources: [{ path: `${top}.v`, lang: 'verilog', text }],
      simSources: [], ucf: cst, ucfName: `${top}.cst`, files: {}, assets: root,
      yosys: new URL('vendor/yowasp-yosys/gen/bundle.js', root).href, nextpnr: nextpnrBundleUrl(root),
      nextpnrOwn: { family: 'gowin', where, tools: 'nextpnr-himbaechel-gowin and gowin_pack', mb: 32 } });
  });
  w.terminate();
  return { st, steps, where, ok: done.ok, error: done.error, bit: done.report?.bit, fmax: done.report?.par?.fmax, written: Object.keys(writes),
    warnings: lines.filter(l => /WARNING/.test(l)), steplines: lines.filter(l => /^=== SILINX STEP/.test(l)), routed: typeof writes['build/open/routed.json'], notes: lines.filter(l => /^NOTE/.test(l)) };
};

uiTest('#2303 a design of the Gowin from HDL to its .fs in the flow worker, no warnings', E, async (page) => {
  const r = await page.eval(runWorker, { top: 'blinky', want: 'bitgen',
    text: 'module blinky(input clk, output reg led);\n  reg [23:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[23]; end\nendmodule\n',
    cst: 'IO_LOC "clk" 52;\nIO_LOC "led" 10;\n// create_clock -name clk -period 37.037 [get_ports {clk}]\n' });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.st.available, r.st.part], [true, 'gw1nr-9c-6qn88']);
  assert.match(r.where, /\/vendor\/nextpnr-himbaechel-gowin\/gen\/bundle\.js$/);
  assert.deepEqual(r.steps, ['synth', 'translate', 'par', 'bitgen']);
  assert.deepEqual(r.steplines, r.steps.map(s => `=== SILINX STEP ${s} ===`));
  assert.deepEqual(r.warnings, []);
  assert.equal(r.routed, 'string');
  assert.deepEqual(r.written.filter(f => /\.(fs|bit|bin)$/.test(f)), ['build/blinky.fs']);
  assert.equal(r.bit.size, 2069320);
  assert.deepEqual(r.notes, []);
  assert.deepEqual(r.fmax.map(f => [f.clock, f.constraint]), [['clk', 27]]);
});

uiTest('#6847 a dual-port block RAM\'s port B address through a long chain misses its clock in the flow worker, warned', E, async (page) => {
  const { design, CST } = await import('../gowin-dual-port-lib.mjs');
  const r = await page.eval(runWorker, { top: 'dual', want: 'par', text: design(true), cst: CST });
  assert.equal(r.ok, true, r.error);
  const [clk] = r.fmax;
  assert.equal(clk.constraint, 100);
  assert.ok(clk.achieved < 70, `${clk.achieved} MHz`);
  assert.deepEqual(r.warnings, [`WARNING:Place - Max frequency for clock 'clk_IBUF_I_O': ${clk.achieved.toFixed(2)} MHz (FAIL at 100.00 MHz)`]);
});

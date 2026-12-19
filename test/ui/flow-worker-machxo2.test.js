// UI: the MachXO2's and MachXO3's back end in the browser's real flow worker (#6184): web/js/open-flow-worker.js with
// nextpnr-machxo2 and ecppack served by the local server (what the browser's flow sends: nextpnrOwn, the project's family's), a
// design from HDL to its .bit in memory on each family's board part, no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

for (const [device, pins, mhz, size, name] of [
  [{ family: 'machxo2', part: 'lcmxo2-1200hc', package: 'mg132', speed: '-4' }, ['C1', 'N3'], 25, 45060, 'lcmxo2-1200hc-4mg132'],
  [{ family: 'machxo3', part: 'lcmxo3lf-6900c', package: 'bg256', speed: '-5' }, ['C8', 'H11'], 12, 191836, 'lcmxo3lf-6900c-5bg256']]) {
  uiTest(`#6184 a design of the ${device.part} from HDL to its bitstream in the flow worker, no warnings`, E, async (page) => {
    const r = await page.eval(async (dev, [clk, led], f) => {
      const { browserOpenStatus, browserSteps, nextpnrBundleUrl, ownBundle } = await import('/js/open-flow-browser.js');
      const { familyProfile } = await import('/core/family-profile.js');
      const st = browserOpenStatus(dev);
      const steps = browserSteps(['bitgen'], { family: st.family });
      const root = new URL('/', location.href).href;
      const flow = familyProfile(dev.family).openFlow, where = ownBundle(flow, root);
      const w = new Worker(__tt.url('/js/open-flow-worker.js'), { type: 'module' });
      const lines = [], writes = {};
      const done = await new Promise((resolve, reject) => {
        w.onerror = e => reject(new Error(e.message));
        w.onmessage = ({ data }) => {
          if (data.line !== undefined) lines.push(data.line);
          else if (data.write !== undefined) writes[data.write] = data.data;
          else if (data.done) resolve(data.done);
        };
        w.postMessage({ id: 1, spec: { top: 'blinky', part: st.part, device: dev.part, pkg: dev.package, speed: dev.speed, family: dev.family, steps, seed: 1 },
          sources: [{ path: 'blinky.v', lang: 'verilog', text: 'module blinky(input clk, output reg led);\n  reg [23:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[23]; end\nendmodule\n' }],
          simSources: [], ucf: `LOCATE COMP "clk" SITE "${clk}";\nLOCATE COMP "led" SITE "${led}";\nFREQUENCY PORT "clk" ${f} MHZ;\n`, ucfName: 'blinky.lpf', files: {}, assets: root,
          yosys: new URL('vendor/yowasp-yosys/gen/bundle.js', root).href, nextpnr: nextpnrBundleUrl(root),
          nextpnrOwn: { family: st.family, where, tools: 'nextpnr-machxo2 and ecppack', mb: flow.mb } });
      });
      w.terminate();
      return { st, steps, where, ok: done.ok, error: done.error, bit: done.report?.bit, fmax: done.report?.par?.fmax, size: writes['build/blinky.bit']?.length,
        warnings: lines.filter(l => /WARNING/.test(l)), steplines: lines.filter(l => /^=== SILINX STEP/.test(l)), config: typeof writes['build/open/routed.config'] };
    }, device, pins, mhz);
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([r.st.available, r.st.family, r.st.part], [true, device.family, name]);
    assert.match(r.where, /\/vendor\/nextpnr-machxo2\/gen\/bundle\.js$/);
    assert.deepEqual(r.steps, ['synth', 'translate', 'par', 'bitgen']);
    assert.deepEqual(r.steplines, r.steps.map(s => `=== SILINX STEP ${s} ===`));
    assert.deepEqual(r.warnings, []);
    assert.equal(r.config, 'string');
    assert.equal(r.size, size);
    assert.equal(r.bit.size, size);
    assert.deepEqual(r.fmax.map(x => [x.clock, x.constraint]), [['clk', mhz]]);
  }, { timeout: 300000 });
}

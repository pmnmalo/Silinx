// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8368): the Tang Nano 20K's WS2812 on the bench, lit by the design's serial data in the bench's Try it: a small
// design sending green 0x10, red 0x40, blue 0xC0 as a WS2812's frames (its 27 MHz clock: a 0's high 11 cycles, a 1's 22, a
// bit 34, 1500 cycles low between frames); at rest dark, tried its lens lit in that colour (its hue at its brightest,
// red 0x40 of 0xC0: 85, green 21, blue 255); stopped, dark. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const DESIGN = `module rgb (input clk, output reg rgb_led = 0);
  localparam [23:0] GRB = 24'h1040C0;
  reg [4:0] k = 0; reg [5:0] c = 0; reg [10:0] gap = 0; reg busy = 0;
  wire v = GRB[5'd23 - k];
  always @(posedge clk) begin
    if (!busy) begin rgb_led <= 0; if (gap == 11'd1500) begin gap <= 0; busy <= 1; k <= 0; c <= 0; end else gap <= gap + 1; end
    else begin
      rgb_led <= c < (v ? 6'd22 : 6'd11);
      if (c == 6'd33) begin c <= 0; if (k == 5'd23) busy <= 0; else k <= k + 1; end else c <= c + 1;
    end
  end
endmodule
`;
const ART = (fpga) => `${ED} [data-kind="part"][data-id="${fpga}"]`;
const lens = (page, fpga) => page.eval((s) => { const l = document.querySelector(`${s} .circ-bd-ws2812`); return l && { on: l.classList.contains('circ-bd-on'), rgb: l.dataset.rgb ?? null, fill: l.style.fill }; }, ART(fpga));
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

uiTest('#8368 the Tang Nano 20K\'s WS2812 on the bench: dark at rest, lit in the colour the design sends by the bench\'s Try it; stopped, dark', E, async (page) => {
  await makeProject(env, { name: 'Ws2812Bench', board: 'tangnano20k', device: resolveBoard('tangnano20k').device, files: { 'src/rgb.v': DESIGN }, top: 'rgb' });
  await page.openProject('Ws2812Bench');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const fpga = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type.startsWith('fpga-')).id);
  await page.waitFor((s) => !!document.querySelector(`${s} .circ-bd-ws2812`), [ART(fpga)], { what: 'its WS2812 drawn', timeout: 30000 });
  assert.deepEqual(await lens(page, fpga), { on: false, rgb: null, fill: '' });
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((s) => document.querySelector(`${s} .circ-bd-ws2812`)?.dataset.rgb === '64,16,192', [ART(fpga)], { what: 'the WS2812 lit', timeout: 120000 });
  assert.deepEqual(await lens(page, fpga), { on: true, rgb: '64,16,192', fill: 'rgb(85, 21, 255)' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual(await lens(page, fpga), { on: false, rgb: null, fill: '' });
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

// UI (#10308): two FPGAs of a bench each with its own module `top` (fa's drives LD0 low, fb's high, on another input's
// name): the bench's Try it runs each its own, and each device's I/O Pin Planning shows its own ports. Before, both ran the
// code of the file read last. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { untilBenchLeds, tryBenchItself, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const top = (clk, on) => `module top(input ${clk}, output led);\n  reg n = 0;\n  always @(posedge ${clk}) n <= ~n;\n  assign led = ${on ? "1'b1 | n" : "1'b0 & n"};\nendmodule\n`;
const TB = '`timescale 1ns/1ps\nmodule fa_tb;\n  reg clk = 0; wire led;\n  top u (.clk(clk), .led(led));\n  initial begin #10 $display("fa_tb sees led=%b", led); $finish; end\nendmodule\n';
const ucf = (clk) => `NET "${clk}" LOC = "B8";\nNET "led" LOC = "M5";\n`;

uiTest('#10308 two FPGAs each with its own top: each runs its own, each plans its own pins', E, async (page) => {
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top', constraints: `${label}/constraints/top.ucf` });
  await makeProject(env, { name: 'SameTop', template: 'uart-two-fpga' });
  const bench = JSON.parse(await env.server.api('GET', '/api/projects/SameTop/file?path=bench.circ.json', undefined, { text: true }));
  const { cables: _, ...own } = bench;
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'fa', 0), part('N2', 'fb', 400)], wires: [] }, null, 2), 'fa/top.v': top('clk', 0), 'fa/constraints/top.ucf': ucf('clk'),
    'fb/top.v': top('mclk', 1), 'fb/constraints/top.ucf': ucf('mclk'), 'fa/sim/fa_tb.v': TB };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', `/api/projects/SameTop/file?path=${encodeURIComponent(f)}`, text);
  await page.openProject('SameTop');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await tryBenchItself(page);
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.simulating(), [], { what: 'the bench running' });
  assert.equal((await untilBenchLeds(page, 'fb', (l) => l[0] === 1))[0], 1);
  assert.equal((await untilBenchLeds(page, 'fa', (l) => l[0] === 0))[0], 0);
  await stopBench(page);
  // (fa's own test bench runs fa's top; two devices' modules of one name are no clash: no row marked)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => r.textContent).filter((x) => /redefined/.test(x))), []);
  await page.eval(() => window.SilinxApp.runSimulation('fa_tb'));
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /fa_tb sees led=/.test(l.textContent)), [], { what: 'the test bench run' });
  assert.match(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).find((l) => /fa_tb sees led=/.test(l))), /fa_tb sees led=0/);
  for (const [id, clk] of [['fa', 'clk'], ['fb', 'mclk']]) {
    await page.eval(async (x) => { const m = await import('/js/bench-constraints-ui.js'); await m.openNodePins(x); }, id);
    await page.waitFor((x, c) => { const d = window.SilinxApp.findDoc(`pins:${x}`); return !!d?.el?.textContent.includes(c); }, [id, clk], { what: `${id}'s ports` });
  }
  const bad = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
  assert.deepEqual(bad, []);
}, { timeout: 240000 });

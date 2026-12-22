// UI: SSim's messages in the console, never in its status line alone (#8941, docs/UI-GUIDELINES.md, Messages): the waves'
// recording limit a warning of the console's, once a simulation (web/js/isim-run.js); Previous / Next Transition's
// refusals, no signal selected and no transition left, warnings of the console's (web/js/isim-status.js), the status
// line's fields left as they were (#8953: fields only, its state idle after a run). Each module mounted alone in the page, its window's actions recorded.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#8941 SSim: the waves\' recording limit said in the console once, the status line\'s state idle after its run', E, async (page) => {
  const out = await page.eval(async () => {
    const { mountRun } = await import('/js/isim-run.js');
    const said = [], msgs = [];
    // (a simulator whose waves reach their limit in its first run)
    const sim = { now: 0, finished: false, stopped: false, started: true, nextEventTime: () => 1, active: [], nbaQ: [], waveTruncated: false,
      run(t) { this.now = t; this.waveTruncated = true; return {}; } };
    const st = { running: false, fit: false, t0: 0, cursor: 0 };
    const r = mountRun({ st, sim, runAllCap: 1e12, logLine: (text, kind, o) => said.push([kind, text, !!o?.app]), setRunState: (m) => msgs.push(m),
      invalidate() {}, setCursor() {}, tOf: () => 0, width: () => 100, applyFit() {}, objectsChanged() {} });
    await r.runTo(20000, 'Run');
    await r.runTo(20000, 'Run');
    r.destroy?.();
    return { said, msgs };
  });
  assert.deepEqual(out.said, [['warning', 'Waveform recording limit reached at 20 ns: the waves after it are not recorded', true]]);
  assert.deepEqual(out.msgs, ['Running...', '', 'Running...', '']);
});

uiTest('#8941 SSim: Previous / Next Transition\'s refusals said in the console, the status line\'s fields kept', E, async (page) => {
  const out = await page.eval(async () => {
    const { mountStatus } = await import('/js/isim-status.js');
    const { statusLine } = await import('/js/status-line.js');
    const host = document.createElement('div');
    host.append(Object.assign(document.createElement('span'), { className: 'isim-cursor-info' }));
    const line = statusLine('isim-status');
    host.append(line.el);
    document.body.append(host);
    const said = [];
    let picked = [];
    const wave = { t: [0, 1000] };
    const btns = { brk: {}, restart: {}, runAll: {}, runFor: {}, step: {} };
    const s = mountStatus({ $: (q) => host.querySelector(q), btns, ensureVisible() {}, invalidate() {}, itemWave: () => wave, line,
      logLine: (text, kind, o) => said.push([kind, text, !!o?.app]), objDirty: () => false, selectedItems: () => picked,
      sim: { now: 2000 }, st: { cursor: 1000, markers: [] }, setObjDirty() {} });
    s.updateStatus();
    s.jumpEdge(1);
    picked = [{ row: { kind: 'sig', sig: { wave } } }];
    s.jumpEdge(1);
    s.jumpEdge(-1);
    const msg = [...line.el.querySelectorAll('.ds-f')].map((f) => f.textContent);
    host.remove();
    return { said, msg };
  });
  assert.deepEqual(out.said, [
    ['warning', 'Previous / Next Transition: select a signal in the wave window first', true],
    ['warning', 'Previous / Next Transition: no later transition of the selected signals', true]]);
  assert.deepEqual(out.msg, ['Sim Time: 2,000 ps']);
});

uiTest('#9338 SSim: Run All ends at the test bench\'s last event, its line, cursor and time the same in every run', E, async (page) => {
  // (a clock stopped by its enable: its last event at 12.345 us, past the first run of 1 us)
  await makeProject(env, { name: 'RunAllEnd', top: 'inv', simTop: 'tb', files: { 'xc3s250e/src/inv.v': 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n',
    'xc3s250e/sim/tb.v': '`timescale 1ns/1ns\nmodule tb;\n  reg clk = 0, en = 1;\n  wire y;\n  inv uut(.a(clk), .y(y));\n  initial while (en) #10 clk = ~clk;\n  initial begin #12000 en = 0; #345 en = 1; end\nendmodule\n' },
    roles: { 'xc3s250e/sim/tb.v': 'sim' } });
  await page.openProject('RunAllEnd');
  await page.eval(() => window.SilinxApp.runSimulation('tb'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 60000 });
  for (let k = 0; k < 3; k++) {
    const r = await page.eval(async () => {
      const v = window.Silinx.active.view;
      v.restart();
      document.querySelector('.doc:not([hidden]) .isim-clear').click();
      await v.runAll();
      return { lines: [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => d.textContent).filter((t) => /stopped|WARNING|ERROR/i.test(t)), now: v.now, cursor: v.state.cursor };
    });
    assert.deepEqual(r, { lines: ['Simulation stopped: no more events scheduled (time 12.345 us)'], now: 12_345_000, cursor: 12_345_000 }, `run ${k + 1}`);
  }
});

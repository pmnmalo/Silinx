// UI: SSim's messages in the console, never in its status line alone (#8941, docs/UI-GUIDELINES.md, Messages): the waves'
// recording limit a warning of the console's, once a simulation (web/js/isim-run.js); Previous / Next Transition's
// refusals, no signal selected and no transition left, warnings of the console's (web/js/isim-status.js), the status
// line's fields left as they were (#8953: fields only, its state idle after a run). Each module mounted alone in the page, its window's actions recorded.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#8941 SSim: the waves\' recording limit said in the console once, the status line\'s state idle after its run', E, async (page) => {
  const out = await page.eval(async () => {
    const { mountRun } = await import('/js/isim-run.js');
    const said = [], msgs = [];
    // (a simulator whose waves reach their limit in its first run)
    const sim = { now: 0, finished: false, stopped: false, started: true, heap: { size: 1 }, active: [], nbaQ: [], waveTruncated: false,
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

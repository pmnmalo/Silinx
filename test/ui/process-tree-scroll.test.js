// UI: the processes' tree drawn again keeps its place (web/js/processes.js, #11872): a wave row selected in a simulation
// draws the Simulation tab's tree again, which went back to its top; with `reveal`, its selected row (the test bench
// simulated) is scrolled into view.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#11872 the processes tree drawn again keeps its scroll; reveal shows the selected row', E, async (page) => {
  const out = await page.eval(async () => {
    const { renderProcessTree } = await import('/js/processes.js');
    const box = document.createElement('div');
    box.style.cssText = 'height:100px;overflow:auto;position:fixed;top:0;left:0;width:200px';
    document.body.append(box);
    const defs = Array.from({ length: 40 }, (_, i) => ({ id: `t11872-${i}`, label: `row ${i}`, raw: true }));
    const visible = (id) => { const r = box.querySelector(`[data-proc="${id}"] .row`).getBoundingClientRect(), b = box.getBoundingClientRect();
      return r.top >= b.top && r.bottom <= b.bottom; };
    const r = {};
    renderProcessTree(box, defs);
    box.scrollTop = 300;
    renderProcessTree(box, defs);   // drawn again: its place kept
    r.kept = box.scrollTop;
    box.scrollTop = 0;
    renderProcessTree(box, defs, { selected: 't11872-35', reveal: true });   // the selected row brought into view
    r.revealed = [box.scrollTop > 0, visible('t11872-35'), box.querySelector('.row.sel')?.textContent.trim()];
    renderProcessTree(box, defs, { selected: 't11872-35' });   // without reveal: as it was
    r.again = visible('t11872-35');
    box.scrollTop = 0;
    renderProcessTree(box, defs, { selected: 't11872-35', reveal: 't11872-20' });   // an id: its row at the top (#11888)
    const b = box.getBoundingClientRect(), t = box.querySelector('[data-proc="t11872-20"] .row').getBoundingClientRect();
    r.atTop = Math.round(t.top - b.top);
    box.remove();
    return r;
  });
  assert.deepEqual(out, { kept: 300, revealed: [true, true, 'row 35'], again: true, atTop: 0 });
});

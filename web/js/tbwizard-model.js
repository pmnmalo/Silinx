// The Test Bench Wizard's reference model (#8689): on the vectors page, a C (.c) or Python (.py) file of the project, its
// function and a latency, and Fill Expected from Reference Model: each vector's expected outputs from the model
// (core/refmodel.js, loaded when used), the first `latency` left unchecked. The MCP's test_bench_wizard does the same
// (expected model).
import { h } from './ui.js';
import { api } from './api.js';
import { S } from './app.js';
import { filesState } from './state-files.js';

/** { box, used } of the vectors page (rows(), ins(), chk(): its current values; vectorsBits; render(): redraw the table;
 *  busy: its message's span). */
export function mountModelFields({ rows, ins, chk, vectorsBits, render, busy }) {
  const file = h('select', { class: 'tbw-model' });
  const fn = h('input', { type: 'text', class: 'tbw-model-fn', value: 'model', style: { width: '110px' } });
  const latency = h('input', { type: 'number', class: 'tbw-latency', min: 0, value: 0, style: { width: '70px' } });
  let used = null;
  const fill = async () => {
    const path = file.value;
    if (!path) { busy.textContent = 'Add a C (.c) or Python (.py) file with the model to the project first.'; return; }
    let vectors;
    try { vectors = vectorsBits({ withExp: false }); } catch (e) { busy.textContent = e.message; return; }
    busy.textContent = 'Running the reference model…';
    try {
      const { modelExpected } = await import('/core/refmodel.js');
      const exp = await modelExpected({ language: /\.py$/i.test(path) ? 'python' : 'c', source: await api.readFile(S.project.name, path), fn: fn.value.trim(), file: path, ins: ins(), outs: chk(), vectors, latency: +latency.value || 0 });
      const { showValue } = await import('/core/testbench.js');
      rows().forEach((row, k) => { row.exp = {}; for (const p of chk()) if (exp[k][p.name] != null) row.exp[p.name] = showValue(exp[k][p.name], p.width); });
      used = { path, fn: fn.value.trim(), latency: +latency.value || 0 };
      busy.textContent = 'Expected values filled in from the reference model.';
      render();
    } catch (e) { busy.textContent = e.message; }
  };
  const box = h('div', { class: 'tbw-modelbox', style: { marginTop: '6px', display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
    h('span', {}, 'Reference model:'), file, h('span', {}, 'Function:'), fn, h('span', {}, 'Latency (cycles):'), latency,
    h('button', { class: 'btn', onclick: () => fill() }, 'Fill Expected from Reference Model'));
  return {
    box,
    /** The project's C and Python files (its folder's, in the project or not), listed again as the page is shown. */
    refresh() {
      const files = (filesState.diskTree || filesState.fileTree || []).filter(p => /\.(c|py)$/i.test(p));
      file.replaceChildren();
      for (const p of files) file.append(h('option', { value: p, 'data-no-i18n': '' }, p));
      if (!files.length) file.append(h('option', { value: '' }, '(none)'));
    },
    /** The summary's line of the model last used to fill the expected values. */
    summary: () => (used ? [`Expected values: the reference model ${used.path}'s (${used.fn}${used.latency ? `, compared ${used.latency} cycle(s) later` : ''})`] : []),
    forget: () => { used = null; },
  };
}

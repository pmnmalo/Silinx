// Usability tests (#9253, area E): what a person runs on a module or a test bench. A process of the Processes list
// (double-clicked, its module's row chosen first), an editor's button, a module's menu command with its dialog, a test
// bench's menu in the Simulation tab, each waited for to its last line in the console, and the console's lines between.
import { tr } from './hdl-actions.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function flowActions(page, a) {
  const L = (list) => tr(page, list);
  const f = {
    /** `run()`, then the console's line that ends the process `name` waited for (any result; `times`: that many). */
    async toEnd(name, run, { timeout = 120000, times = 1 } = {}) {
      const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
      const [ok, bad] = await L([`Process "${name}" completed successfully`, `Process "${name}" failed`]);
      await run();
      await page.waitFor((k, x, y, c) => [...document.querySelectorAll('#console-log .ln')].slice(k).filter((l) => l.textContent.startsWith(x) || l.textContent.startsWith(y)).length >= c, [n, ok, bad, times], { what: `${name} ended`, timeout });
      await sleep(200);
    },
    /** A module's process of the Processes list, double-clicked with the module's row chosen in the Design pane. */
    async process(module, name, opts) {
      const [nameL] = await L([name]);
      await page.leftTab('design');
      await page.treeRow('#hier', module, { exact: true });
      await f.toEnd(name, () => page.treeRow('#procs', nameL, { dbl: true, exact: true }), opts);
    },
    /** The editor in front's button `name`, that runs the process of its name. */
    async editorButton(name, opts) {
      const [nameL] = await L([name]);
      await f.toEnd(name, () => page.click('.doc:not([hidden]) .editor-bar .btn', { text: nameL }), opts);
    },
    /** The code editor's text `old` (once in it) selected and `text` typed over it (an empty one: Backspace). */
    async replaceTyped(old, text) {
      const at = await page.eval((o) => {
        const e = window.Silinx.active.editor, t = e.getValue(), k = t.indexOf(o);
        return k < 0 || t.indexOf(o, k + 1) >= 0 ? -1 : k;
      }, old);
      if (at < 0) throw new Error(`'${old}' not once in the editor`);
      await page.eval((k, n) => { const v = window.Silinx.active.editor.view; v.focus(); v.dispatch({ selection: { anchor: k, head: k + n }, scrollIntoView: true }); }, at, old.length);
      if (!text) await page.key('Backspace');
      for (const ch of text) await page.type(ch);
    },
    /** A test bench's row in the Simulation tab right-clicked, its menu's item. */
    async benchMenu(bench, item) {
      const [itemL] = await L([item]);
      const row = `#task-sim-panel li.task-sim-bench[data-bench=${bench}] > .row`;
      if (!await page.eval((r) => !!document.querySelector(r)?.getClientRects().length, row)) await page.simulation();
      await page.waitFor((r) => !!document.querySelector(r)?.getClientRects().length, [row], { what: `${bench} in the Simulation tab` });
      await page.rightClick(row);
      await page.waitForSelector('body > .menu-popup');
      await page.click('body > .menu-popup .mi', { text: itemL });
    },
    /** Verify Equivalence… of a module: the reference module chosen, Verify, to its end. */
    async verifyEquivalence(module, reference) {
      const [dlgL, okL] = await L(['Verify Equivalence', 'Verify']);
      await a.rowMenu(module, 'Verify Equivalence…');
      await page.waitDialog(dlgL);
      await page.fill('.dlg-overlay select', reference);
      await f.toEnd('Verify Equivalence', () => page.dialogButton(okL));
    },
    /** SSim's console's lines (the simulator in front). */
    ssim: () => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => d.textContent).filter((t) => t.trim())),
  };
  return f;
}

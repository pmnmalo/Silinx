// Usability tests (#9253, area C): a bench of several devices as a person works on it (docs/user/en/bench-devices.md):
// its project's row's Check Bench and Try it, its processes (Build All, Simulate Bench), its bench in the Circuit editor's
// components view (a cable clicked and deleted, a cable drawn with the Cable tool from a device's interface to another's,
// its menus' items), Simulate Bench's view (Run 100 ms, its link inspector, its Waves) and the bench's Try it (its bar's
// buttons and rate; each board's drawing: lib/emu-actions.js).
import { tr } from './hdl-actions.js';
import { CED } from './circ-actions.js';

const D = '.doc:not([hidden])';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The console's line count, and the lines from `n` on. */
const count = (page) => page.eval(() => document.querySelectorAll('#console-log .ln').length);
const linesFrom = (page, n) => page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => t.trim()), n);

/** The bench's actions on `page` (`a`: lib/bench-project.js's, whose rowMenu they use). */
export function benchRunActions(page, a) {
  const L = (list) => tr(page, list);
  // (a process of the project's row: its row selected, its process double-clicked in the Processes panel, its end said)
  const process = async (project, name, { timeout = 120000 } = {}) => {
    const [nameL] = await L([name]);
    await page.leftTab('design');
    await page.treeRow('#hier', project, { exact: true });
    const n = await count(page);
    await page.treeRow('#procs', nameL, { exact: true, dbl: true });
    // (its end: completed successfully, or failed: its lines then the step's report)
    const ends = await L([`Process "${name}" completed successfully`, `Process "${name}" failed`]);
    await page.waitFor((k, e) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((x) => e.some((l) => x.textContent.startsWith(l))), [n, ends], { what: `${name} done`, timeout });
    return linesFrom(page, n);
  };
  const r = {
    /** The project's row's Check Bench, passed or failed: the console's lines it wrote. */
    async checkBench(project) {
      const n = await count(page);
      await a.rowMenu(project, 'Check Bench');
      const ends = await L(['Process "Check Bench" completed successfully', 'Process "Check Bench" failed']);
      await page.waitFor((k, e) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((x) => e.some((l) => x.textContent.startsWith(l))), [n, ends], { what: 'Check Bench done' });
      return linesFrom(page, n);
    },
    /** The bench opened (its components view: its devices and their cables). */
    async openBench() {
      await a.openBench();
      await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn.active`) && document.querySelector(`${ed} .circ-components .circ-comp`), [CED], { what: 'the bench\'s components' });
      await page.eval(() => window.Silinx.active.circuitEditor.fit());
    },
    /** A cable clicked where it is drawn, Delete. */
    async deleteCable(id) {
      const at = await page.eval((ed, c) => { const r2 = document.querySelector(`${ed} .circ-canvas [data-kind=cable][data-id="${c}"] .circ-cable-hit`).getBoundingClientRect(); return { x: r2.x + r2.width / 2, y: r2.y + r2.height / 2 }; }, CED, id);
      await page.click(at);
      await page.waitFor((c) => (window.Silinx.active.circuitEditor.selection?.() ?? []).some((s) => s.kind === 'cable' && s.id === c), [id], { what: `${id} selected` });
      await page.key('Delete');
      await page.waitFor((c) => !(window.Silinx.active.circuitEditor.getModel().cables ?? []).some((x) => x.id === c), [id], { what: `${id} deleted` });
    },
    /** The Cable tool: a device clicked, its interface `ia` chosen in its menu, the other device clicked, its `ib`; the
     *  menus' items (each device's interfaces) returned. A device with none yet: the one its menu adds ('+ UART': uart1). */
    async drawCable(pa, ia, pb, ib) {
      const menus = [];
      await page.click(`${CED} .circ-cable-tool`);
      for (const [p, i] of [[pa, ia], [pb, ib]]) {
        await page.click(`${CED} .circ-canvas [data-id="${p}"]`);
        const items = await page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => x.textContent.trim()); }, [], { what: `${p}'s interfaces` });
        menus.push(items);
        await page.click('body > .menu-popup .mi', { text: (await L([i]))[0] });
      }
      await page.waitFor((x, y) => (window.Silinx.active.circuitEditor.getModel().cables ?? []).some((c) => c.a.endsWith(`.${x}`) && c.b.endsWith(`.${y}`)), [ia, ib].map((i) => (i.startsWith('+ ') ? `${i.slice(2).toLowerCase()}1` : i.replace(/ \(.*/, ''))), { what: 'the cable drawn' });
      return menus;
    },
    /** Build All (the project's processes): the console's lines it wrote. */
    buildAll: (project) => process(project, 'Build All', { timeout: 300000 }),
    /** Simulate Bench (the project's processes): its view in front, its first run's end (100 ms) said. */
    async simulateBench(project) {
      const n = await count(page);
      await process(project, 'Simulate Bench').catch(() => {});
      await page.waitFor(() => window.Silinx.active?.id === 'syssim:bench.circ.json', [], { what: 'Simulate Bench\'s view', timeout: 60000 });
      await page.waitFor(() => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json')?.sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: 'its run of 100 ms', timeout: 120000 });
      return linesFrom(page, n);
    },
    /** Simulate Bench's Run 100 ms clicked: its run's end said; the lines it wrote. */
    async runFor() {
      const n = await count(page), t0 = await page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state().now);
      await page.click(`${D} .sys-run-for`);
      await page.waitFor((t) => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state(); return !s.running && s.now >= t + 100e9; }, [t0], { what: '100 ms more', timeout: 120000 });
      await sleep(300);
      return linesFrom(page, n);
    },
    /** Simulate Bench's link inspector: each wire's caption and its text; and the view's status line. */
    links: () => page.eval((d) => ({ wires: [...document.querySelectorAll(`${d} .sys-wire`)].map((w) => [w.querySelector('.sys-wire-cap').textContent, w.querySelector('.sys-wire-text').textContent]),
      status: document.querySelector(`${d} .doc-status`)?.textContent ?? null }), D),
    /** Simulate Bench's Waves: the waves' document in front, its rows' paths. */
    async waves() {
      await page.click(`${D} .sys-waves`);
      await page.waitFor(() => /^syswaves:/.test(window.Silinx.active?.id ?? '') && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the bench\'s waves' });
      return page.eval(() => window.Silinx.active.view.getState().rows.map((x) => x.path));
    },
    /** The project's row's Try it: the bench running on its drawing. */
    async tryBench(project) {
      await a.rowMenu(project, 'Try it');
      await page.waitFor(() => window.Silinx.active?.circuitEditor?.simulating?.() && window.Silinx.active.circuitEditor.sim()?.time > 0, [], { what: 'the bench\'s Try it running', timeout: 120000 });
    },
    /** Try it's bar: ⏸ Pause / ▶ Run, ⟲ Power cycle, its rate (Real time, Max speed…), ✕ its end. */
    async tryButton(label) { const [l] = await L([label]); await page.click(`${CED} .circ-simbar button`, { text: l }); },
    async tryRate(value) { await page.fill(`${CED} .circ-simbar .sysemu-speed`, value); },
    async stopTry() { await page.click(`${CED} .circ-simbar .try-close`); await page.waitFor(() => !window.Silinx.active?.circuitEditor?.simulating?.(), [], { what: 'Try it ended' }); },
    /** Try it's time (ns) and its status line. */
    tryTime: () => page.eval(() => window.Silinx.active.circuitEditor.sim()?.time ?? -1),
  };
  return r;
}

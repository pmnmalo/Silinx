// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI tests' Try it of a bench's device (#8051 phase 5: Emulate Bench retired): the device `id` of the shown bench (else its
// first FPGA or microcontroller) tried on its board, as its row's Try it does (web/js/try-it.js), in the System Emulator's
// document, sysemu:<the bench's file>; a processor board's with its bench (core/processor-shield.js withShield). Its row's
// Try it runs on the bench's drawing since #8372: these open the System Emulator's view (tryIt's `emu`), whose debugger and
// side panels the tests here test, until #8372's phase 6 retires it.

/** The device `id` (else the bench's first FPGA or microcontroller) tried on its board; `model` an FPGA's. */
export async function tryDevice(page, id = null, { model = null } = {}) {
  await page.waitFor(async (x) => {
    const s = (await import('/js/design-bench.js')).shownSystem();
    return !!s?.system?.nodes.some((n) => (x ? n.id === x : n.kind === 'fpga' || n.kind === 'mcu'));
  }, [id], { what: 'the bench\'s device', timeout: 60000 });
  await page.eval(async (x, m) => {
    const s = (await import('/js/design-bench.js')).shownSystem();
    const node = s.system.nodes.find((n) => (x ? n.id === x : n.kind === 'fpga' || n.kind === 'mcu'));
    await (await import('/js/try-it.js')).tryIt({ node, model: m }, { emu: true });
  }, id, model);
}

/** The whole bench in the System Emulator, every device its Try it Properties tick (web/js/bench-emu-open.js
 *  openSystemEmulator; a bench's own Try it runs on its drawing, an old System document's Try it gone with it, #7925). */
export async function tryWholeBench(page) {
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system, [], { what: 'the bench\'s System', timeout: 60000 });
  await page.eval(async () => {
    const s = (await import('/js/design-bench.js')).shownSystem();
    const { emulateNodesOf } = await import('/core/bench-alone.js');
    await (await import('/js/drawing-check.js')).drawingsBeforeFlow();
    await (await import('/js/bench-emu-open.js')).openSystemEmulator(s.file, null, { nodes: emulateNodesOf((await import('/js/app.js')).S.project, s.system) });
  });
}

// ---- the project's own device in Try it (#8051 phase 6b: the Board Emulator's tests moved to Try it)

/** Try it's document of a project's own device (core/bench-doc.js BENCH_PATH). */
export const TRY_DOC = 'sysemu:bench.circ.json';

/** The project's own device in Try it (web/js/try-it.js tryIt, its Design pane's Try it), once its board is drawn and it
 *  runs: its node's id. */
export async function tryOwn(page, { timeout = 120000 } = {}) {
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({}, { emu: true })); });
  return page.waitFor((d) => {
    const e = window.SilinxApp.findDoc(d)?.emulator;
    return e?.state()?.running && document.querySelector('.doc:not([hidden]) .sys-emu .emu-pcb') ? e.boards().find((b) => b.board)?.id : null;
  }, [TRY_DOC], { what: 'Try it running on its board', timeout });
}

/** Try it's board `node`'s LEDs (their brightness rounded; null: Try it not open). */
export const tryLeds = (page, node) => page.eval((d, n) => window.SilinxApp.findDoc(d)?.emulator?.state()?.boards?.[n]?.leds?.map((v) => Math.round(v)) ?? null, TRY_DOC, node);

/** Try it closed. */
export const closeTry = (page) => page.eval((d) => window.SilinxApp.closeDoc(window.SilinxApp.findDoc(d)), TRY_DOC);

// ---- a device's Try it on the bench's drawing (#8372)

/** The bench's drawing's document, where a device's Try it runs (#8372). */
export const BENCH_DOC = 'circ:bench.circ.json';

/** Try it running on the bench's drawing, in front (its time past 0). */
export const onBench = (page, { what = 'Try it on the bench\'s drawing', timeout = 120000 } = {}) => page.waitFor((d) => {
  const a = window.Silinx.active, ed = a?.id === d ? a.circuitEditor : null;
  return !!ed?.simulating() && (ed.sim()?.time ?? 0) > 0;
}, [BENCH_DOC], { what, timeout });

/** The bench's Try it stopped (its drawing kept open). */
export const stopBench = (page) => page.eval((d) => { const ed = window.SilinxApp.findDoc(d)?.circuitEditor; if (ed?.simulating()) ed.toggleSim(); }, BENCH_DOC);

// ---- a board on the bench's drawing (#8372 phase 6: the old Try it view's board tests moved onto the bench)

/** The project's own device tried on the bench's drawing (its Design pane's Try it), once it runs: its board part's
 *  node (its label). */
export async function tryOwnOnBench(page, { timeout = 120000 } = {}) {
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
  await onBench(page, { timeout });
  return page.eval(() => { const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => q.type?.startsWith('fpga-')); return p ? p.label || p.id : null; });
}

/** The bench's board part of the node `node` (its label): its drawing's selector, `.circ-board-art` of its part. */
export const boardArtOf = (page, node) => page.eval((n) => {
  const p = window.Silinx.active.circuitEditor.getModel().parts.find((q) => (q.label || q.id) === n);
  return p ? `.doc:not([hidden]) .circ-canvas [data-id="${p.id}"] .circ-board-art` : null;
}, node);

/** The board's drawing's size and its parts' ([data-part]) boxes in the board's own units: { W, H, name: { x, y, w, h } }
 *  (x, y: the centre), as the old view's frame measured them. */
export async function boardGeometry(page, node) {
  const sel = await boardArtOf(page, node);
  return page.eval((s) => {
    const art = document.querySelector(s), pcb = art.querySelector('svg.emu-pcb-art'), r0 = pcb.getBoundingClientRect();
    const W = +pcb.getAttribute('width'), k = W / r0.width, g = { W, H: +pcb.getAttribute('height') };
    for (const el of art.querySelectorAll('[data-part]')) {
      const r = el.getBoundingClientRect();
      g[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k, w: r.width * k, h: r.height * k };
    }
    return g;
  }, sel);
}

/** The texts of the board's art (its silkscreen, its chips' markings): { text: [x, y] }. */
export async function boardArtTexts(page, node) {
  const sel = await boardArtOf(page, node);
  return page.eval((s) => Object.fromEntries([...document.querySelectorAll(`${s} .emu-pcb-art text`)].map((t) => [t.textContent, [+t.getAttribute('x'), +t.getAttribute('y')]])), sel);
}

/** The board `node`'s LEDs on the bench's run (their brightness rounded). */
export const benchLeds = (page, node) => page.eval((n) => {
  const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
  return ed.sim().boards()[p.id]?.leds?.map((v) => Math.round(v)) ?? null;
}, node);

/** The board `node`'s input `res` `k` (a switch, a button: drawn or not, its constraints' pin) set on or off in the
 *  bench's run, as a click on it or the MCP's try_it control. */
export const setBenchInput = (page, node, res, k, on) => page.eval(([n, r, x, v]) => {
  const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
  ed.sim().board(p.id, r, x, v);
}, [node, res, k, on]);

/** A click on the board's part `part` ([data-part]) of the drawing `sel` (boardArtOf's): a switch toggled, a button
 *  pressed and let go, as the mouse does it. */
export async function clickOnBoard(page, sel, part) {
  const at = await page.eval((s, p) => { const el = document.querySelector(`${s} [data-part="${p}"]`); el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel, part);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y);
  await page.mouse('mouseReleased', at.x, at.y);
}

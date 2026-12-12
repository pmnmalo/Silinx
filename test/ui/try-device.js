// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI tests' Try it of a bench's device (#8051 phase 5: Emulate Bench retired): the device `id` of the shown bench (else its
// first FPGA or microcontroller) tried on its board, as its row's Try it does (web/js/try-it.js), in the System Emulator's
// document, sysemu:<the bench's file>; a processor board's with its bench (core/processor-shield.js withShield).

/** The device `id` (else the bench's first FPGA or microcontroller) tried on its board; `model` an FPGA's. */
export async function tryDevice(page, id = null, { model = null } = {}) {
  await page.waitFor(async (x) => {
    const s = (await import('/js/design-system.js')).shownSystem();
    return !!s?.system?.nodes.some((n) => (x ? n.id === x : n.kind === 'fpga' || n.kind === 'mcu'));
  }, [id], { what: 'the bench\'s device', timeout: 60000 });
  await page.eval(async (x, m) => {
    const s = (await import('/js/design-system.js')).shownSystem();
    const node = s.system.nodes.find((n) => (x ? n.id === x : n.kind === 'fpga' || n.kind === 'mcu'));
    await (await import('/js/try-it.js')).tryIt({ node, model: m });
  }, id, model);
}

/** The whole bench in the System Emulator, every device its Try it Properties tick (web/js/system-emu-open.js
 *  openSystemEmulator; a bench's own Try it runs on its drawing, an old System document's Try it gone with it, #7925). */
export async function tryWholeBench(page) {
  await page.waitFor(async () => !!(await import('/js/design-system.js')).shownSystem()?.system, [], { what: 'the bench\'s System', timeout: 60000 });
  await page.eval(async () => {
    const s = (await import('/js/design-system.js')).shownSystem();
    const { emulateNodesOf } = await import('/core/system-alone.js');
    await (await import('/js/drawing-check.js')).drawingsBeforeFlow();
    await (await import('/js/system-emu-open.js')).openSystemEmulator(s.file, null, { nodes: emulateNodesOf((await import('/js/app.js')).S.project, s.system) });
  });
}

// ---- the project's own device in Try it (#8051 phase 6b: the Board Emulator's tests moved to Try it)

/** Try it's document of a project's own device (core/system-doc.js BENCH_PATH). */
export const TRY_DOC = 'sysemu:bench.circ.json';

/** The project's own device in Try it (web/js/try-it.js tryIt, its Design pane's Try it), once its board is drawn and it
 *  runs: its node's id. */
export async function tryOwn(page, { timeout = 120000 } = {}) {
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
  return page.waitFor((d) => {
    const e = window.SilinxApp.findDoc(d)?.emulator;
    return e?.state()?.running && document.querySelector('.doc:not([hidden]) .sys-emu .emu-pcb') ? e.boards().find((b) => b.board)?.id : null;
  }, [TRY_DOC], { what: 'Try it running on its board', timeout });
}

/** Try it's board `node`'s LEDs (their brightness rounded; null: Try it not open). */
export const tryLeds = (page, node) => page.eval((d, n) => window.SilinxApp.findDoc(d)?.emulator?.state()?.boards?.[n]?.leds?.map((v) => Math.round(v)) ?? null, TRY_DOC, node);

/** Try it closed. */
export const closeTry = (page) => page.eval((d) => window.SilinxApp.closeDoc(window.SilinxApp.findDoc(d)), TRY_DOC);

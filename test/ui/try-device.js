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

/** The whole bench in the System Emulator, every device its Try it Properties tick, as an old System document's Try it
 *  opens it (web/js/system-emulate-ui.js trySystemDocument; a bench's own Try it runs on its drawing). */
export async function tryWholeBench(page) {
  await page.waitFor(async () => !!(await import('/js/design-system.js')).shownSystem()?.system, [], { what: 'the bench\'s System', timeout: 60000 });
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).trySystemDocument((await import('/js/design-system.js')).shownSystem()));
}

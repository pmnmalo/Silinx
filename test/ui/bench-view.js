// UI (#7925): a bench's views in its editor, for the UI tests. A bench of several boards is a multi-device project's (format 6),
// opened in its component view (#6590); a circuit's first device placed makes the project a single device, reopened (#6906).
const BENCH_ED = '.doc:not([hidden]) .circuit-editor';
/**
 * A multi-device project's bench, opened in its component view (its default, #6590), turned to its parts and wires: a
 * bench of several boards is a multi-device project's (format 6, #7925).
 */
export async function partsView(page, ed = BENCH_ED) {
  await page.waitFor((e) => document.querySelector(`${e} .circ-comp-btn.active`), [ed], { what: 'its components' });
  await page.click(`${ed} .circ-comp-btn`);
  await page.waitFor((e) => !document.querySelector(`${e} .circ-components`) && document.querySelector(`${e} .circ-canvas [data-id]`), [ed], { what: 'its parts' });
}

/**
 * `act` (a circuit's first device placed: the project a single device, reopened, #6906), then the editor that reopening
 * mounts, its drawing there (format 6, #7925: a circuit is what a bench with no device is).
 */
export async function reopened(page, act, ed = BENCH_ED) {
  await page.eval((e) => { document.querySelector(e).dataset.beforeReopen = '1'; }, ed);
  await act();
  await page.waitFor((e) => { const x = document.querySelector(e); return x && !x.dataset.beforeReopen && x.querySelector('.circ-world'); }, [ed], { what: 'the project reopened' });
}

/**
 * The Cable tool chosen: the bench turned to its component view first, where its cables are edited (#8552: the circuit view
 * has Wire in Cable's place).
 */
export async function cableTool(page, ed = BENCH_ED) {
  await page.waitFor((e) => document.querySelector(`${e} .circ-comp-btn`) && !document.querySelector(`${e} .circ-comp-btn`).closest('.asm-group').hidden, [ed], { what: 'the bench\'s Components' });
  // (its default view drawn first, #7623: a click while it loads flipped it back)
  await page.eval(async () => { await window.Silinx.active.circuitEditor.ready; });
  if (!(await page.eval((e) => document.querySelector(`${e} .circ-comp-btn`).classList.contains('active'), ed))) await page.click(`${ed} .circ-comp-btn`);
  await page.waitFor((e) => document.querySelector(`${e} .circ-components`) && !document.querySelector(`${e} .circ-cable-tool`).hidden, [ed], { what: 'the Cable tool' });
  await page.click(`${ed} .circ-cable-tool`);
}

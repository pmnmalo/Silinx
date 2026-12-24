// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI tests' Try it of a bench's device on the bench's drawing (#8372: Try it runs on the circuit; the System Emulator's
// view, its document sysemu:<the bench's file>, and its helpers here gone at its phase 6), as its row's Try it does
// (web/js/try-it.js).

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

/** The bench's device `id` tried on the bench's drawing (its row's Try it, the other devices not run), once it runs. */
export async function tryDeviceOnBench(page, id, { timeout = 120000 } = {}) {
  await page.waitFor(async (x) => !!(await import('/js/design-bench.js')).shownSystem()?.system?.nodes.some((n) => n.id === x), [id], { what: 'the bench\'s device', timeout: 60000 });
  await page.eval(async (x) => { const s = (await import('/js/design-bench.js')).shownSystem(); (await import('/js/try-it.js')).tryIt({ node: s.system.nodes.find((n) => n.id === x) }); }, id);
  await onBench(page, { timeout });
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
    // (each part's box in the drawing's own units, its parent's: the board's art, as its places put it)
    const art = document.querySelector(s), pcb = art.querySelector('svg.emu-pcb-art'), g = { W: +pcb.getAttribute('width'), H: +pcb.getAttribute('height') };
    for (const el of art.querySelectorAll('[data-part]')) {
      const b = el.tagName === 'svg' ? { x: +el.getAttribute('x'), y: +el.getAttribute('y'), width: +(el.getAttribute('width') ?? 36), height: +(el.getAttribute('height') ?? 54) } : el.getBBox();
      g[el.dataset.part] = { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height };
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

/** Until the board `node`'s LEDs on the bench's run (benchLeds') pass `ok` (a test run here, in node): them. */
export async function untilBenchLeds(page, node, ok, { what = 'the board\'s LEDs', timeout = 20000 } = {}) {
  const t0 = Date.now();
  for (let l; ; await new Promise((r) => setTimeout(r, 50))) {
    l = await benchLeds(page, node);
    if (l && ok(l)) return l;
    if (Date.now() - t0 > timeout) throw new Error(`timed out after ${timeout} ms waiting for ${what} (last: ${JSON.stringify(l)})`);
  }
}

/** The board's part `part` ([data-part]) of the drawing `sel` (boardArtOf's) brought where the pointer reaches it: its
 *  centre ({ x, y }) where it is what is there, the view panned to it if it is under the Try it bar or off the view; throws
 *  when it is under another element. */
export async function aimAtPart(page, sel, part) {
  const where = () => page.eval((s, p) => {
    const el = document.querySelector(`${s} [data-part="${p}"]`), r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const c = el.closest('svg.circuit-editor, .circ-canvas svg')?.getBoundingClientRect() ?? el.ownerSVGElement.getBoundingClientRect();
    return { x, y, seen: el.contains(document.elementFromPoint(x, y)), cx: c.x + c.width / 2, cy: c.y + c.height / 2 };
  }, sel, part);
  let at = await where();
  if (!at.seen) {
    // (a part under the Try it bar or off the view: the view panned to bring it to the canvas's middle, as a trackpad's
    // two fingers do)
    const dx = at.x - at.cx + 0.5, dy = at.y - at.cy + 0.5;
    if (page.page) { await page.page.mouse.move(at.cx, at.cy); await page.page.mouse.wheel(dx, dy); }   // (Firefox's, WebKit's: Playwright's)
    else await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.cx, y: at.cy, deltaX: dx, deltaY: dy });
    at = await where();
    if (!at.seen) throw new Error(`${part}: not to be clicked, under another element`);
  }
  return at;
}

/** The controls of the board drawn at `sel` (its switches, buttons, knob and power switch) that are not what is at their
 *  centres, brought into view as a click brings them (no label, no other part over them): their names. */
export async function unaimedControls(page, sel) {
  const parts = await page.eval((s) => [...document.querySelectorAll(`${s} [data-input="bd-sw"], ${s} [data-input="bd-btn"], ${s} [data-input="bd-power"]`)].map((e) => e.dataset.part), sel);
  const out = [];
  for (const part of parts) await aimAtPart(page, sel, part).catch(() => out.push(part));
  return out;
}

/** A click on the board's part `part` ([data-part]) of the drawing `sel` (boardArtOf's): a switch toggled, a button
 *  pressed and let go, as the mouse does it (`touch`: a finger, Chrome only); `hold`: a button held down, let go by what
 *  it returns. */
export async function clickOnBoard(page, sel, part, { hold = false, touch = false } = {}) {
  const at = await aimAtPart(page, sel, part);
  if (touch) {
    // (a finger's tap, Chrome's touch events: CDP's)
    const lift = () => page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] });
    if (!hold) await lift();
    return lift;
  }
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y);
  if (!hold) await page.mouse('mouseReleased', at.x, at.y);
  return () => page.mouse('mouseReleased', at.x, at.y);   // (a held button let go)
}

/** The bench's own logic switches wired to the header pins of the board `node` (its label) where its constraints put the
 *  ports `ports` (`sw<0>`, `btn<2>`…), as a user wires them (#8372 phase 6b: the old Try it view's breadboard kits' switches
 *  and buttons, the bench's own parts): Try it stopped, one switch per port placed by its pin (off the board's nearer
 *  edge), wired to it, Try it started again. Returns { port: the switch's part id }. */
export async function wireHeaderSwitches(env, page, node, ports) {
  const { readWs } = await import('./harness.js');
  const { nodePinsOf } = await import('../../core/bench-constraints.js');
  const { BOARD_PARTS } = await import('../../core/circuit-boards.js');
  const project = await page.eval(() => window.SilinxApp.S.project.name);
  await stopBench(page);
  const m = await page.eval(() => window.Silinx.active.circuitEditor.getModel());
  const F = m.parts.find((q) => (q.label || q.id) === node), def = BOARD_PARTS.find((d) => d.type === F.type);
  const { pins } = nodePinsOf({ id: node, module: F.module, board: def.board }, await readWs(env, project, F.constraints));
  const H = def.size?.h ?? Math.max(...def.pins.map((q) => q.dy)), ids = {};
  ports.forEach((port, i) => {
    const loc = pins[port], pin = def.pins.find((q) => String(q.loc ?? '').toUpperCase() === loc);
    if (!pin) throw new Error(`${node}: ${port} (${loc}) on no pin of its part`);
    const x = F.x + pin.dx, y = F.y + pin.dy, up = pin.dy <= H / 2, d = (up ? -1 : 1) * (3 + 3 * (i % 2)), id = `SW_${port.replace(/\W/g, '')}`;
    m.parts.push({ id, type: 'logic-switch', x, y: y + d });
    m.wires.push({ id: `w_${id}`, points: [[x, y + d], [x, y]] });
    ids[port] = id;
  });
  await page.eval((x) => window.Silinx.active.circuitEditor.applyModel(x, { mine: true }), m);
  await tryOwnOnBench(page);
  return ids;
}

/** The bench's part `id` clicked in Try it (its control: a logic switch toggled, a button pressed), as the pointer does it. */
export const clickBenchPart = (page, id) => page.eval((x) => {
  const el = document.querySelector(`.doc:not([hidden]) [data-id="${x}"] [data-input], .doc:not([hidden]) [data-id="${x}"][data-input]`);
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
  el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
}, id);

/** The bench's own Try it (its toolbar's, every device its Try it Properties tick, #8372): the bench's drawing opened, as its
 *  parts (a multi-device bench drawn as its components at first, #6590), its Try it clicked; once it runs. Clicked once,
 *  the project and the drawing's first view loaded (#10369: clicked again until it ran, a click that landed as the run
 *  appeared, still compiling, stopped it, and the next one compiled it again). */
export async function tryBenchItself(page, { timeout = 120000 } = {}) {
  const ed = '.doc:not([hidden]) .circuit-editor';
  await page.eval(async (p) => {
    await (await import('/js/project.js')).currentProject();
    await (await import('/js/drawings.js')).openCircuit(p);
  }, BENCH_DOC.slice('circ:'.length));
  await page.waitFor((d, e) => window.Silinx.active?.id === d && !!document.querySelector(`${e} .circ-sim-btn`), [BENCH_DOC, ed], { what: 'the bench open', timeout: 60000 });
  await page.eval(() => window.Silinx.active.circuitEditor.ready);
  if (await page.eval((e) => !!document.querySelector(`${e} .circ-comp-btn.active`), ed)) await page.click(`${ed} .circ-comp-btn`);
  await page.waitFor((e) => !document.querySelector(`${e} .circ-comp-btn.active`) && !document.querySelector(`${e} .circ-sim-btn`).disabled, [ed], { what: 'the bench\'s Try it', timeout: 60000 });
  await page.click(`${ed} .circ-sim-btn`);
  await onBench(page, { timeout });
}

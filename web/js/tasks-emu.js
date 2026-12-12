// The Tasks interface's Emulate task (#801, #782): the board gets the screen.
// - The board fits the window (#1021, #1999): its picture, drawn at a fixed size by web/js/emulator.js, is zoomed (CSS
//   zoom, which keeps the pointer's aim) to the room left of the emulator's side panel, at most MAX_ZOOM; on a small
//   window it is made smaller, down to MIN_ZOOM (#6816: the whole board in its frame, rather than 0.7 and cut at the
//   bottom); measured again when the window, the task's panels, the console, the emulator's side panel (folded, #2666)
//   or the board change (fitBoard). A zoom of the user's own (the emulator's Zoom In / Zoom Out, #6816: its root's
//   data-zoom) is kept until Zoom to Fit; the status line says the zoom (.emu-zoom-stat).
// - The emulator's side panel (Watch, the timing generics, the hints) is shown at first (#1020): at the right of the
//   board (#2666), over it on a narrow window, behind the bar's ☰ Properties (#2713); the VGA monitor wraps below the board when the width runs short, and the
//   board's area scrolls (web/css/tasks.css); the Design pane is not shown in Emulate.
// - Its Processes (#1204): the top module's I/O Pin Planning (its Table, Board and Text views, its Check, #5642; opened
//   in Emulate) and Emulate with its models, as in Implement: the task's side panel, as Implement's (web/js/tasks.js,
//   #1399); under the project, its device and its top module, no source's badge (#5789).
// - The emulator's own bar stays its controls (Model, Engine, Run, Step, Power cycle, Clock), right under the task's
//   bar; its status (the emulated time and rate) in its status line, its last line, as every document's and as in the
//   ISE style interface (#2763, #3920: no longer below the board, #1022); its Messages box is in the message centre (#798).
// - The ISE style interface's emulators (#5118): their boards fitted the same way, to the room of their documents, so
//   that both interfaces draw a board at the same size (the Silinx interface's is the reference).
// boardZoom has no DOM and is unit tested (test/tasks.test.js).

import { isPhone } from './narrow.js';

// (the whole board in its frame, however small, #6816: below 0.3 its parts no longer read, and the area scrolls; 0.7
// before, for a tablet's labels, #1999, cut a tall board in a short frame)
export const MAX_ZOOM = 1.5, MIN_ZOOM = 0.3;
// (on a phone, #5121: the board fitted to the width, whatever its size, its switches and buttons under it for a finger,
// web/js/emulator-touch.js; the pane scrolls down)
export const PHONE_MIN_ZOOM = 0.3;
// (a zoom of the user's own, #6816: Zoom In and Zoom Out by these steps, within these bounds)
const USER_ZOOM = { min: 0.3, max: 3, step: 1.25 };

/** The user's zoom after Zoom In (dir 1) or Zoom Out (-1) from `z`: a step, to the hundredth, within USER_ZOOM. */
export function zoomStep(z, dir) {
  const next = Math.round(100 * (dir > 0 ? z * USER_ZOOM.step : z / USER_ZOOM.step)) / 100;
  return Math.min(USER_ZOOM.max, Math.max(USER_ZOOM.min, next));
}
/** The status line's zoom: "Zoom 70 % (fit)", "Zoom 125 %". */
export const zoomText = (z, fit) => `Zoom ${Math.round(z * 100)} %${fit ? ' (fit)' : ''}`;
const GAP = 12;   // (.emu-main's padding and gap, web/js/emulator.js)
const BAR = 16;   // (a scrollbar's room: the area scrolling down once zoomed, #1399)

/** The zoom of a board of size `board` ({ w, h }) in the room `room` ({ w, h }): as large as fits, at most MAX_ZOOM,
 *  at least `min` (MIN_ZOOM; the room smaller still: the task's area scrolls). */
export function boardZoom(room, board, min = MIN_ZOOM) {
  if (!(board?.w > 0) || !(board?.h > 0) || !(room?.w > 0) || !(room?.h > 0)) return 1;
  // (to the hundredth below: a board that fills the room makes it scroll in neither direction)
  return Math.max(min, Math.floor(100 * Math.min(MAX_ZOOM, room.w / board.w, room.h / board.h)) / 100);
}

const shown = el => !!el && el.getClientRects().length > 0;
/** Zooms each open emulator's board to its room (`on`: the Tasks interface's Emulate, or the ISE style interface; else
 *  its own size). */
function fitBoard(on) {
  for (const emu of document.querySelectorAll('#workspace .doc .emu')) {
    const wrap = emu.querySelector('.emu-board-wrap');
    if (!wrap) continue;
    wrap.style.zoom = '';
    const own = Number(emu.dataset.zoom) || 0, stat = emu.querySelector('.emu-zoom-stat');
    if (own) { wrap.style.zoom = String(own); if (stat) stat.textContent = zoomText(own, false); continue; }
    if (!on || !shown(emu)) { if (stat) stat.textContent = zoomText(1, false); continue; }
    const main = emu.querySelector('.emu-main'), bar = emu.querySelector('.emu-bar'), line = emu.querySelector(':scope > .doc-status');
    // (the board's area, the side panel at its right or over it, #2666, #2713: the VGA monitor wraps below the board)
    const h = emu.clientHeight - (bar?.offsetHeight || 0) - (line?.offsetHeight || 0) - 2 * GAP, board = { w: wrap.offsetWidth, h: wrap.offsetHeight };
    // (a phone: to the width alone, the pane scrolling down to the switches and buttons under the board)
    const phone = isPhone();
    const z = boardZoom({ w: main.clientWidth - 2 * GAP - BAR, h: phone ? Infinity : h }, board, phone ? PHONE_MIN_ZOOM : MIN_ZOOM);
    wrap.style.zoom = String(z);
    if (stat) stat.textContent = zoomText(z, true);
  }
  for (const sys of document.querySelectorAll('#workspace .doc .sys-emu')) fitBoards(sys, on);
}
// Try it's boards (the System Emulator, web/js/system-emu-view.js, #8135: the Board Emulator's fit and zoom), zoomed
// together: one board as the Board Emulator's, to its room, at most MAX_ZOOM; several, side by side and wrapping, their
// largest to the room, never larger than drawn. Its status line's zoom from its root's data-zoom-text, said by an
// 'emu-fitted' event (its status line rebuilt by the view, web/js/system-emu-zoom.js).
// (its frame and its boards watched too: the frame narrowed by its side panel filling in, a board grown by a part, with
// the workspace's size the same; each element once, held weakly)
const watched = new WeakSet();
let watcher = null;
function watch(els) {
  for (const el of els) if (watcher && !watched.has(el)) { watched.add(el); watcher.observe(el); }
}
function fitBoards(sys, on) {
  const wrap = sys.querySelector('.sys-emu-boards'), main = sys.querySelector('.sys-emu-main');
  if (!wrap || !main) return;
  watch([main, ...wrap.children]);
  wrap.style.zoom = '';
  const own = Number(sys.dataset.zoom) || 0, kids = [...wrap.children];
  let z = own || 1;
  if (!own && on && shown(sys) && kids.length) {
    // (a board's size, to the fraction, its padding with it and a pixel more; the largest one's if several. The room the
    // frame's outer size, which a scrollbar does not change, less a scrollbar's room at the right: a scrollbar that took
    // room, as on Linux and Windows, made the fit shrink, then left with the room unfilled)
    const size = k => k.getBoundingClientRect(), pad = 2 * GAP + 1;
    const board = { w: Math.max(...kids.map(k => size(k).width)) + pad, h: Math.max(...kids.map(k => size(k).height)) + pad };
    const phone = isPhone();
    z = boardZoom({ w: main.offsetWidth - BAR, h: phone ? Infinity : main.offsetHeight }, board, phone ? PHONE_MIN_ZOOM : MIN_ZOOM);
    if (kids.length > 1) z = Math.min(1, z);
  }
  wrap.style.zoom = String(z);
  // (a phone's strip of switches and buttons under each board, web/js/emulator-touch.js: at its own size, a finger's)
  for (const t of wrap.querySelectorAll('.emu-touch')) t.style.zoom = String(1 / z);
  const text = zoomText(z, !own && on);
  if (sys.dataset.zoomText !== text) { sys.dataset.zoomText = text; sys.dispatchEvent(new Event('emu-fitted')); }
}

/** Fits the boards whenever the workspace's size changes or an emulator's board appears. */
export function initEmulate(on) {
  const ws = document.getElementById('workspace');
  let soon = false;
  const later = () => { if (soon) return; soon = true; requestAnimationFrame(() => { soon = false; fitBoard(on()); }); };
  new ResizeObserver(later).observe(ws);
  watcher = new ResizeObserver(later);
  addEventListener('resize', later);   // (also an emulator's side panel folded or expanded: side-fold.js)
  // (an emulator's zoom changed, #6816: its Zoom In, Zoom Out, Zoom to Fit)
  ws.addEventListener('emu-zoom', later);
  // (an emulator builds its board after its document opens, once its design is compiled: a board appearing is watched,
  // in both interfaces since #5118, by one observer and no timer, so that no closed document is kept: #879)
  const isBoard = n => n.nodeType === 1 && (n.matches('.emu-board-wrap, .sys-emu-board') || !!n.querySelector('.emu-board-wrap, .sys-emu-board'));
  new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes].some(isBoard))) later(); }).observe(ws, { childList: true, subtree: true });
  return later;
}

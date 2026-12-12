// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it's boards' zoom (the System Emulator, web/js/system-emu-view.js; #8135: the Board Emulator's #6816): fitted to the
// window (web/js/tasks-emu.js fitBoards), or the user's own, Zoom In and Zoom Out (its root's data-zoom), until Zoom to
// Fit; its status line says it ("Zoom 70 % (fit)", its root's data-zoom-text, an 'emu-fitted' event when it changes).
//
//   const zoom = mountEmuZoom(root, () => paint());   // zoom.el: its toolbar's group; zoom.field(): its status line's
import { h } from './dom.js';
import { ICON } from './editor-icons.js';
import { zoomStep } from './tasks-emu.js';

/** The zoom of `root` (the view's element, .sys-emu): { el (Zoom In, Zoom Out, Zoom to Fit), field() (the status
 *  line's field, null before it is fitted) }; `onFit()` when its text changes. */
export function mountEmuZoom(root, onFit) {
  const zoomed = () => root.dispatchEvent(new Event('emu-zoom', { bubbles: true }));
  const zoomBy = (dir) => {
    const z = Number(root.dataset.zoom) || Number(root.querySelector('.sys-emu-boards')?.style.zoom) || 1;
    root.dataset.zoom = String(zoomStep(z, dir));
    zoomed();
  };
  const zoomBtn = (act, title, onclick) => h('button', { type: 'button', class: `asm-btn emu-zoom emu-${act}`, title, 'aria-label': title, html: ICON[act], onclick });
  root.addEventListener('emu-fitted', () => onFit());
  return {
    el: h('div', { class: 'asm-group' }, zoomBtn('zin', 'Zoom In', () => zoomBy(1)), zoomBtn('zout', 'Zoom Out', () => zoomBy(-1)),
      zoomBtn('fit', 'Zoom to Fit: the whole board in the window', () => { delete root.dataset.zoom; zoomed(); })),
    field: () => (root.dataset.zoomText ? { text: root.dataset.zoomText, cls: 'emu-zoom-stat' } : null),
  };
}

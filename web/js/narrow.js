// Narrow screens (#266): an iPad in portrait, a narrow window. Under 1024 px wide (NARROW_QUERY:
// every iPad in portrait, 768 to 1023 px; at 1024 px, an iPad in landscape, the layout is the desktop's, #1418):
// - the side panel stays docked beside the document (web/css/tasks.css, #1463; the ISE style's drawer over the
//   workspace retired, #6414);
// - the diagram editors' side panels (properties; the schematic's symbols) go over the canvas, shown
//   and hidden by a button of the editor's toolbar (panelToggle);
// - the link banner of a drawing is one short line, its whole text in its tip.
// Whether each is open is remembered per viewer (localStorage). The look: asm-editor.css and sch-editor.css (the side
// panels); the same width there.

import { prefKey } from './prefs.js';
import { watchLeftTabs } from './left-tabs-fit.js';

export const NARROW_QUERY = '(max-width: 1023px)';
// a phone (#5121): under 600 px wide, one pane at a time (web/js/phone.js); the narrow screen's rules hold too
export const PHONE_QUERY = '(max-width: 599px)';
export const PROPS_KEY = prefKey('silinx.narrow.props');       // the diagram editors' properties panel
export const SYMBOLS_KEY = prefKey('silinx.narrow.symbols');   // the schematic editor's symbols
export const RESOURCES_KEY = prefKey('silinx.narrow.resources');   // I/O Pin Planning's board resources
export const PORTS_KEY = prefKey('silinx.narrow.ports');   // I/O Pin Planning's ports (#2715)
export const CIRCUIT_PARTS_KEY = prefKey('silinx.narrow.circuit.parts');   // the circuit editor's parts (#4062)
export const isNarrow = () => !!globalThis.matchMedia?.(NARROW_QUERY).matches;
export const isPhone = () => !!globalThis.matchMedia?.(PHONE_QUERY).matches;

// 'open' | 'closed' kept per viewer; `def` when nothing is kept (or no storage)
function readOpen(key, def) {
  try { const v = localStorage.getItem(key); return v === 'open' ? true : v === 'closed' ? false : def; } catch { return def; }
}
function writeOpen(key, open) { try { localStorage.setItem(key, open ? 'open' : 'closed'); } catch { /* storage unavailable */ } }

/** The side panel's tabs: no project, the Start and Collaboration tabs whole, where they fit (#4625). */
export function initLeftTabs() { watchLeftTabs(); }

// ------------------------------------------------------------------ the editors' side panels
/** An editor's side panel shown (#7568): unfolded (`fold`: web/js/side-fold.js mountSideFold's), and on a narrow screen
 *  opened over the canvas by its toolbar's `button` (panelToggle's, `cls` its root's class while open). */
export function showSidePanel(root, { fold = null, button = null, cls = 'side-open' } = {}) {
  fold?.setFolded(false);
  if (isNarrow() && button && !root.classList.contains(cls)) button.click();
}

/** Makes `button` show / hide a side panel of an editor over its canvas on a narrow screen: `root`
 *  has the class `cls` while it is shown (remembered under `key`; hidden the first time). On a wide
 *  screen the button is not shown (.narrow-only) and the panel is always there; `narrowOnly` false: shown by the
 *  editor's own style (the Board Emulator's, narrow by its own width, #2713). Returns the button. */
export function panelToggle(root, button, { cls = 'side-open', key, narrowOnly = true }) {
  const set = (open, remember = true) => {
    root.classList.toggle(cls, open);
    button.classList.toggle('on', open);
    button.setAttribute('aria-pressed', String(open));
    if (remember) writeOpen(key, open);
  };
  if (narrowOnly) button.classList.add('narrow-only');
  button.addEventListener('click', () => set(!root.classList.contains(cls)));
  set(readOpen(key, false), false);
  return button;
}

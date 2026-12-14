// Try it's panel (#8138), one shape and one behaviour in every editor and viewer that tries something out: the schematic,
// the circuit and the bench, the state diagram, the ASM chart, the Petri net, the part, a processor's program.
//   - at the bottom of the editor, its bar the light green one: a green dot and "Try it", its own buttons (Clock step,
//     Run, Reset…), and at its right always ⇆ (the panel moved between the bottom and the left: dock-panel.js) and ✕;
//     below the bar its body, what the source's Try it shows (its inputs, its outputs, its marking…);
//   - started, the editor's side panels collapse: one of use while trying it can be expanded again, the others stay
//     there, disabled; the view is left as it is (no centring; the bench's drawing fitted once when the panel first opens,
//     unless panned or zoomed by hand, #8459); ended, each panel is put back as it was.
// docs/UI-GUIDELINES.md "Try it"; the look: web/css/try-panel.css.
import { h } from './dom.js';
import { mountDockPanel } from './dock-panel.js';

/** A button of the bar, as the drawing editors' (`asm-btn`). */
export const tryBtn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`.trim(), title, onclick }, label);

/**
 * The panel's elements { panel, bar, title, tools, body, closeBtn }: `tools` the bar's buttons (put after "Try it"), `close()` its ✕,
 * `btn` the editor's button maker, `cls` the panel's own classes, `body` its body's children, `closeTitle` and `closeCls` its ✕'s tip and classes.
 */
export function tryPanel({ btn = tryBtn, tools = [], close, cls = '', body = [], closeTitle = 'Stop trying it out', closeCls = '' }) {
  const title = h('span', { class: 'asm-code-title try-title' }, 'Try it');
  const toolsEl = h('span', { class: 'try-tools' }, ...tools);
  const bar = h('div', { class: 'asm-codebar try-bar' }, title, toolsEl, h('div', { class: 'asm-spacer' }),
    btn('✕', closeTitle, () => close(), `asm-small try-close ${closeCls}`.trim()));
  const bodyEl = h('div', { class: 'try-body try-it-body' }, ...body);
  const panel = h('div', { class: `asm-codepanel try-panel try-it ${cls}`.trim(), hidden: true }, bar, bodyEl);
  return { panel, bar, title, tools: toolsEl, body: bodyEl, closeBtn: bar.lastElementChild };
}

/**
 * The panel `panel` (its bar `bar`) docked in `main`, below what it tries out (dock-panel.js: resized by its edge, moved
 * to the left by ⇆ or its bar dragged): `kind` its key, `size` its first size, `changed()` after its size changed, `fit()`
 * after its place changed. Each Try it starts at the bottom (#8138); ⇆ moves it for that Try it. The dock's API.
 */
export function mountTryDock({ main, panel, bar, btn = tryBtn, kind, size, changed, fit }) {
  main.classList.add('try-host');
  return mountDockPanel({ main, panel, bar, btn, kind, size, changed, fit, remember: false });
}

/** A side panel folded by side-fold.js or sch-panels.js: { el, folded(), setFolded(folded, remember), useful }. */
export const foldPanel = (el, { root, cls, setFolded }, useful) => ({ el, useful, folded: () => root.classList.contains(cls), setFolded });

/** A panel over the canvas on a narrow screen (narrow.js panelToggle: `root` has `cls` while it is shown, `button` its ☰). */
export const overlayPanel = (el, root, cls, button, useful) => ({
  el, useful, folded: () => !root.classList.contains(cls),
  setFolded: (f) => { root.classList.toggle(cls, !f); button?.classList.toggle('on', !f); button?.setAttribute('aria-pressed', String(!f)); },
});

/** The panels shown over the canvas of `root` on a narrow screen (narrow.js panelToggle's ☰ buttons, pressed): closed by
 *  their button while Try it runs, opened again by it after (its choice remembered as it was). */
const overlays = (root) => [...(root?.querySelectorAll?.('.narrow-only[aria-pressed="true"]') ?? [])].map((b) => ({
  el: b, useful: true, folded: () => b.getAttribute('aria-pressed') !== 'true', setFolded: (f) => { if ((b.getAttribute('aria-pressed') !== 'true') !== f) b.click(); },
}));

/**
 * The side panels of an editor while it is tried out (#8138): `panels()` its panels ({ el, folded(), setFolded(f,
 * remember), useful }), `root` the editor (its panels over the canvas on a narrow screen closed too). start(): each
 * collapsed, the ones of no use disabled (inert, dimmed); end(): each as it was.
 */
export function trySides(panels, { root = null } = {}) {
  let before = null;
  return {
    start() {
      if (before) return;
      const ps = [...panels().filter(Boolean), ...overlays(root)];
      before = ps.map((p) => [p, p.folded()]);
      for (const p of ps) {
        if (!p.folded()) p.setFolded(true, false);
        if (!p.useful) { p.el.inert = true; p.el.classList.add('try-off'); p.el.setAttribute('aria-disabled', 'true'); }
      }
    },
    end() {
      if (!before) return;
      for (const [p, folded] of before) {
        p.el.inert = false; p.el.classList.remove('try-off'); p.el.removeAttribute('aria-disabled');
        if (p.folded() !== folded) p.setFolded(folded, true);
      }
      before = null;
    },
    active: () => !!before,
  };
}

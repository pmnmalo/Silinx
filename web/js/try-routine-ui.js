// Try it an assembly routine in the code editor (#6577, #6541's phase 3a): a processor's .asm or .s, its editor's Try it
// opening the green Try it panel under the code (as the drawings' Try it): its routine chosen among the program's code
// labels, its input registers typed (r24=200, r22=100; a PIC24's W0=5), Call; the routine called on the emulated CPU
// (core/try-routine.js tryRoutine, the MCP's try_routine too) and what it did shown in the panel: its cycles, the
// registers and flags it changed, the memory, the pins; its line said in the console.
import { h } from './ui.js';
import { logError, uiLog } from './console.js';
import { shownSystem } from './design-system.js';
import { relInNode } from '/core/system-layout.js';
import { mcuBoard } from '/core/system-doc.js';
import { parseRegisters, routinesOf, tryRoutine } from '/core/try-routine.js';

// the processor board of the file `path`'s node (its folder's), or null
const boardOf = path => shownSystem()?.system?.nodes.find(n => mcuBoard(n.board) && relInNode(path, n.id) != null)?.board ?? null;

// the Try it panel of the editor document `d` (its element `el`, its file `path`) opened, or closed when it is; `btn` its
// button
async function toggleTryRoutine(d, el, path, btn) {
  if (d.tryPanel) { d.tryPanel.remove(); d.tryPanel = null; btn?.classList.remove('active'); return; }
  const board = boardOf(path);
  if (!board) { logError(`Try it: ${path} is in no processor node's folder`); return; }
  const pick = h('select', { class: 'try-routine-pick', title: 'The routine called: one of the program\'s labels', 'data-no-i18n': true });
  const regs = h('input', { type: 'text', class: 'try-routine-regs', spellcheck: 'false', title: 'Its input registers, as name=value' });
  const out = h('div', { class: 'try-routine-out' });
  const call = h('button', { type: 'button', class: 'btn try-routine-call', title: 'Call the routine with these registers, until it returns' }, 'Call');
  const close = h('button', { type: 'button', class: 'tb-btn try-routine-close', title: 'Close Try it' }, '✕');
  const panel = h('div', { class: 'try-routine try-it' },
    h('div', { class: 'try-routine-bar' }, h('span', { class: 'try-routine-title' }, 'Try it'), pick, regs, call, close), out);
  // (the program's routines as its text is now, again at each Call)
  const refresh = async () => {
    const r = await routinesOf(board, d.editor.getValue(), path);
    if (r.error) { pick.replaceChildren(); return r; }
    const was = pick.value;
    pick.replaceChildren(...r.routines.map(n => h('option', { value: n }, n)));
    regs.placeholder = r.example;
    if (r.routines.includes(was)) pick.value = was;
    return r;
  };
  call.onclick = async () => {
    const r = await refresh();
    if (r.error) { logError(`Try it: ${r.error}`); return; }
    const p = parseRegisters(regs.value);
    if (p.error) { logError(`Try it: ${p.error}`); return; }
    const t = await tryRoutine({ board, source: d.editor.getValue(), file: path, label: pick.value, regs: p.regs });
    if (t.error) { logError(`Try it: ${t.error}`); return; }
    out.replaceChildren(...t.lines.map(l => h('div', { class: 'try-routine-line' }, l)));
    uiLog(`Try it ${path}: ${t.lines[0]}`);   // (in the interface's language, #6274)
  };
  regs.addEventListener('keydown', e => { if (e.key === 'Enter') call.click(); });
  close.onclick = () => toggleTryRoutine(d, el, path, btn);
  const r = await refresh();
  if (r.error) logError(`Try it: ${r.error}`);
  d.tryPanel = panel;
  // (between the code and the status line, the document's last: docs/UI-GUIDELINES.md)
  const host = el.querySelector(':scope > .editor-host');
  if (host) host.after(panel); else el.append(panel);
  btn?.classList.add('active');
  pick.focus();
}

/** The code editor's Try it button of the document `d` (its element `el`, its file `path`): its panel opened or closed. */
export const tryButton = (d, el, path) => h('button', { class: 'btn try-routine-btn', style: { minWidth: '0' }, title: 'Try it: call a routine of this program with its input registers, see what it did',
  onclick: e => toggleTryRoutine(d, el, path, e.currentTarget) }, 'Try it');

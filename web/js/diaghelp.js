// Beginner help of the diagnostics in the web UI: the design checks (core/lint.js) with their
// on/off setting (Edit ▸ Design Checks), and the plain-language explanation + fix of a message
// (core/hints.js) shown under it in the Errors / Warnings tabs (expandable) and in the editor tooltip. A parser's, an elaboration's
// or a simulation's error and a design check are drawn in Portuguese there (#9788, #9995, web/js/i18n-hdl.js), the English
// original in its help.
import { getLanguage, diagText, t } from './i18n.js';
import { h } from './ui.js';
import { prefKey } from './prefs.js';

// core/hints.js (50 KiB) loaded after start-up, not in it (#8785): first needed when a message is shown; the console
// redraws its messages when it arrives (hintsLoaded)
let hints = null;
export const hintsLoaded = import('/core/hints.js').then((m) => { hints = m; });
const hintFor = d => hints?.hintFor(d) ?? null;

// the design checks (core/lint.js with VHDL's types, core/hdl-check.js) loaded on first use, not at start-up (#9697): each path
// that leads to them awaits loadDesignChecks() first; a call before that says so
let checks = null;
export async function loadDesignChecks() {
  if (checks) return;
  const [{ designChecks }, { hdlCheck }] = await Promise.all([import('/core/lint.js'), import('/core/hdl-check.js')]);
  checks = { designChecks, hdlCheck };
}
const loaded = () => { if (!checks) throw new Error('the design checks are not loaded yet: await loadDesignChecks() first'); return checks; };
/** core/hdl-check.js's hdlCheck, once loadDesignChecks() is done. */
export const hdlCheck = job => loaded().hdlCheck(job);

const KEY = prefKey('silinx.lint');
/** Lint warnings on (default) or off; the language rules (errors) always run. */
export function lintEnabled() {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}
export function setLintEnabled(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage unavailable */ }
}

/** Design-check diagnostics of an elaborated design (nothing when it has errors); sources: its sources, those in VHDL-2008
 *  marked (#9742). */
export function designDiags(lib, design, sources = []) {
  const { designChecks } = loaded();
  try { return designChecks(lib, design, { lint: lintEnabled(), sources }); } catch { return []; }
}

const lang = () => (getLanguage() === 'pt' ? 'pt' : 'en');
const SEV = { error: 'ERROR', warning: 'WARNING', info: 'INFO' };
/** ISE-style severity word of a diagnostic. */
export const sevWord = d => SEV[d.severity] || 'WARNING';

// (Silinx's own words: a check's, the simulator's or, #10421, an assembler's of Silinx; not a tool's line of the console, nor the message of a design's own
// assertion or $error, which carries its process)
const OWN_TOOL = /^(?:HDLCompiler|SSim|Silinx|SilinxAsm)$/;
const isOwn = d => (d.source === 'sim' ? !d.proc : d.source !== 'console')
  && (!d.tool || d.source === 'lint' || OWN_TOOL.test(d.tool) || (!!d.check && /^HDLParsers:/.test(d.tool)));   // (a design check's, a parser's with XST's number: #9995)
/** A diagnostic's message as it is drawn, in the interface's language; its `message` stays English (what finds its help and
 *  its quick fixes, and what the followers and the MCP get). */
export const drawnMessage = d => d.draw?.() ?? (isOwn(d) ? diagText(d.message) : d.message);
// (the English of a message drawn in Portuguese; null: drawn as it is, or a line of the interface's own)
const original = d => (!d.draw && drawnMessage(d) !== d.message ? d.message : null);

/** Help text appended to the editor tooltip ('' when there is none). */
export function hintTooltip(d) {
  const hn = hintFor(d), en = original(d), out = [];
  if (hn) { const L = hints.HINT_LABELS[lang()], x = hn[lang()]; out.push(`${L.explain}: ${x.explain}`, `${L.fix}: ${x.fix}`); }
  if (en) out.push(`${t('In English')}: ${en}`);
  return out.length ? `\n\n${out.join('\n')}` : '';
}

const open = new Set();   // messages whose help is expanded (kept when the list is redrawn)
/** { toggle, box } for a row of the Errors / Warnings tabs, or null when the message has no help. */
export function hintRow(d) {
  const hn = hintFor(d), en = original(d);
  if (!hn && !en) return null;
  const L = hn && hints.HINT_LABELS[lang()], x = hn?.[lang()], more = L?.more ?? t('In English');
  const key = `${d.file}:${d.line}:${d.message}`;
  const box = h('div', { class: 'diag-hint', 'data-no-i18n': true, 'data-hint': hn?.id ?? 'original' },
    ...(hn ? [h('div', {}, h('b', {}, `${L.explain}: `), x.explain), h('div', {}, h('b', {}, `${L.fix}: `), x.fix)] : []),
    en ? h('div', { class: 'diag-original', lang: 'en' }, h('b', { lang: 'pt' }, `${t('In English')}: `), en) : null);
  const toggle = h('span', { class: 'diag-more', 'data-no-i18n': true, role: 'button', 'aria-expanded': 'false', title: more });
  const show = (on) => { box.hidden = !on; toggle.setAttribute('aria-expanded', String(on)); toggle.textContent = `${on ? '▾' : '▸'} ${more}`; if (on) open.add(key); else open.delete(key); };
  show(open.has(key));
  toggle.addEventListener('click', (e) => { e.stopPropagation(); show(box.hidden); });
  return { toggle, box };
}

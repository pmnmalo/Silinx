// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module exported for a chip's flow (#11128): Export Project (.zip)…'s LibreLane fields (the module, the clock's period, kept
// per viewer, never in the project; the process), then Check for a Chip, its messages in the console, and the project's .zip
// (core/chip-export.js, as the MCP's export_chip). A design with an error makes no file; one whose reset was not checked to the
// end, only when its user says so, asked each time (#11192): the project is then marked.
import { dialog, h } from './ui.js';
import { t } from './i18n.js';
import { S } from './app.js';
import { appLog, commandError } from './console.js';
import { inView } from './design.js';
import { downloadBlob } from './download.js';
import { prefKey } from './prefs.js';
import { designState } from './state-design.js';
import { panes } from './state-panes.js';
import { fieldError } from './verify.js';
import { field, select } from './wizards.js';
import { PERIOD, PROCESSES, periodError, periodNote } from '/core/chip-process.js';
import { UNCHECKED_NOTE } from '/core/chip-unchecked.js';
import { naturalCompare } from '/core/hier-order.js';

const PERIOD_KEY = prefKey('silinx.chip-clock-period');
const keptPeriod = () => { try { const v = localStorage.getItem(PERIOD_KEY); return v && !periodError(v) ? v : String(PERIOD); } catch { return String(PERIOD); } };

/** The modules a chip can be made of: the design's (no test bench's), in natural order. */
function chipModules() {
  const role = new Map((designState.sources || []).filter(s => s.lang === 'vhdl' || s.lang === 'verilog').map(s => [s.path, s.role]));
  return [...new Set((designState.modules || []).filter(m => m.kind !== 'package' && role.has(m.file) && inView(role.get(m.file), false)).map(m => m.name))].sort(naturalCompare);
}

/** The window's fields: { el, ok() (valid, or what is wrong said beside them, and false), value() }; null with no module. */
export function chipFields() {
  const names = chipModules();
  if (!names.length) return null;
  const same = n => names.find(x => x.toLowerCase() === String(n ?? '').toLowerCase());
  const top = select(names, same(S.project?.top) ?? same(panes.sel?.module) ?? names[0]);
  top.dataset.field = 'chip-top';
  for (const o of top.options) o.dataset.noI18n = '';
  const period = h('input', { type: 'text', inputmode: 'decimal', 'data-field': 'chip-period', value: keptPeriod(), style: { width: '6em' } });
  const process = select(PROCESSES.map(p => [p.id, p.label]), PROCESSES[0].id);
  process.dataset.field = 'chip-process';
  const err = fieldError();
  return {
    el: h('div', { class: 'chip-fields' }, h('div', { class: 'form-grid' }, ...field('Top module:', top), ...field('Clock period (ns):', period), ...field('Process:', process)), err.el),
    ok: () => { const why = periodError(period.value); return why ? err.say(`${why[0].toUpperCase()}${why.slice(1)}`) : true; },
    value: () => ({ top: top.value, period: +period.value, process: process.value }),
  };
}

/** Whether to export the module `top` although the check of its reset stopped (`why`): Cancel is the window's first choice. */
const askUnchecked = (top, why) => dialog({
  title: 'Reset Not Checked', width: 520, className: 'chip-unchecked',
  body: h('div', { style: { whiteSpace: 'pre-wrap' } }, t(`Check for a Chip did not check the reset of ${top} to the end: ${why}.`), '\n\n',
    t('Export the project all the same? It is marked "reset not checked". A register that the reset does not set starts a chip at any value, and the tools that make the chip do not say so.')),
  buttons: [{ label: 'Export, Not Checked', value: true }, { label: 'Cancel', value: null, primary: true }],
});

/** The module checked and its project's .zip downloaded; what stops it is in the console. */
export async function exportChip({ top, period, process, kind = 'librelane' }) {
  try { localStorage.setItem(PERIOD_KEY, String(period)); } catch { /* this page only */ }
  try {
    if (!await (await import('./processes.js')).saveAll()) return;
    await (await import('./drawing-check.js')).checkProjectDrawings();
    const r = await (await import('./chip-check.js')).checkForChip(top, { kind, period, process, evenUnchecked: true });
    if (kind === 'tinytapeout' && !r?.plan || kind === 'librelane' && !r?.files?.length) return;
    if (r.unchecked && !await askUnchecked(top, r.why)) return;
    // (Tiny Tapeout's: what the check cannot know asked for now, #11129)
    const made = r.plan ? await (await import('./chip-tiny-tapeout.js')).tinyTapeoutDialog(r.plan) : { errors: [], warnings: [UNCHECKED_NOTE], notes: [...(r.unchecked ? [UNCHECKED_NOTE] : []), ...(r.clock ? [periodNote(period)] : [])], files: r.files };
    if (!made) return;
    if (made.errors.length) { commandError('Export Project', made.errors[0]); return; }
    const { createZip, browserCodec } = await import('/core/zip.js');
    const blob = new Blob([await createZip(made.files.map(f => ({ path: f.path, data: f.text })), browserCodec())], { type: 'application/zip' }), name = `${top}-${kind}.zip`;
    downloadBlob(name, blob);
    appLog(`Exported ${name}: ${kind === 'librelane' ? 'LibreLane' : 'Tiny Tapeout'} project of ${top} (${Math.max(1, Math.round(blob.size / 1024))} KB)${r.unchecked ? ', reset not checked' : ''}.`, 'ok');
    for (const n of made.notes) appLog(n, made.warnings.includes(n) ? 'warn' : undefined);
  } catch (e) { commandError('Export Project', e.message); }
}

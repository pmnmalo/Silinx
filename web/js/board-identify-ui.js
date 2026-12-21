// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify (#8232): which physical board is which, among the connected boards of a device's kind. Its dialog lists them
// (GET /projects/:p/identify: numbered, each with the device it is matched to now and the sign it gives), each with a
// Show Sign button (an FPGA board loaded with Silinx's identifying design: its LEDs blinking its number, its display showing
// "b N"; an Arduino reset; an STM32 board's LED blinking its number; an Explorer 16/32's PIC24 reset by its PKOB4, #8492; the job's lines in the console as a run of their own) and a choice; This One stores the one chosen as the
// device's board on this computer (PUT /projects/:p/board-serial), so Program takes it without asking. Opened from
// Program's Choose the Board, from Properties' USB serial and from a board's context menu on the bench. A device whose
// boards give no sign (an MSP430 LaunchPad's, a Pico's…) still lists them, said why. In the browser edition the boards
// are those this browser may use over WebUSB (web/js/api-local-identify.js): Add a Board… asks the browser's chooser for
// another (at its click, #4593) and lists them again.
import { S } from './app.js';
import { api, followJob } from './api.js';
import { logError, startRun } from './console.js';
import { procState } from './state-proc.js';
import { runState } from './state-run.js';
import { dialog, h } from './ui.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

// what Signal does to a board, by how it signals
const NOTES = {
  fpga: 'Show Sign loads Silinx\'s identifying design into that board\'s FPGA (not its flash): program it again afterwards.',
  reset: 'Show Sign resets that board: its sketch starts again, its flash untouched.',
  openocd: 'Show Sign halts that board\'s program a few seconds to blink its LED, then runs it again: its flash untouched.',
  // (an Explorer 16/32's, #8492: its PKOB4 holds its PIC24 in reset, then releases it)
  ipecmd: 'Show Sign holds that board\'s PIC24 in reset a moment, then releases it: its program starts again (its LEDs and LCD restart), its flash untouched.',
};
NOTES.stlink = NOTES.openocd;   // (the browser edition's, through its ST-Link)

// candidate `number` of the device `node` made to signal: a run of its own in the console; whether it ended well
async function signal(node, number) {
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  procState.busy = true;
  const R = startRun({ process: `Identify (${node}, board ${number})`, source: 'impl' });
  try {
    const { job } = await api.identify(S.project.name, node, number);
    runState.currentJob = job;
    const res = await followJob(job, line => R.log(line, cls(line)));
    if (res.status === 'ok') { R.log(`\nProcess "Identify" completed successfully`, 'ok'); return true; }
    R.log(`\nProcess failed: ${res.error || 'see log'}`, 'err');
    return false;
  } catch (e) {
    R.log(`Process "Identify" failed: ${e.message}`, 'err');
    return false;
  } finally { procState.busy = false; runState.currentJob = null; }
}

/** The Identify dialog of the device `node` (its id): the serial number of the board the user chose, stored on this
 *  computer as its board (This One; '' the only board of its kind, which has none: any board of its kind, #8482), or null
 *  (Cancel). */
export async function identifyBoard(node) {
  let c;
  try { c = await api.identifyCandidates(S.project.name, node); } catch (e) { logError(`Identify ${node}: ${e.message}`); return null; }
  if (!c.candidates.length && !c.add) { logError(`Identify ${node}: no ${c.board} connected`); return null; }
  // (a board's key: its serial number, or its port when another connected board shares it or it has none, the local
  // server's, #8487; one with none, the only one of its kind: '' (any board of its kind: Program takes the only one), #8482;
  // several with none: not stored)
  const keyOf = x => (x.key !== undefined ? x.key : x.device.serial) || (c.candidates.length === 1 ? '' : null);
  let chosen = c.candidates.find(x => keyOf(x) && keyOf(x) === c.serial) ? c.serial : null;
  const rows = c.candidates.map(x => {
    const key = keyOf(x);
    const radio = h('input', { type: 'radio', name: 'identify-board', value: key ?? '', class: 'identify-pick', disabled: key == null, checked: chosen != null && key === chosen });
    radio.addEventListener('change', () => { chosen = key; });
    const sig = h('button', { class: 'btn identify-signal', type: 'button', disabled: !!c.refused || x.signal === false, title: x.sign || '' }, 'Show Sign');
    sig.addEventListener('click', async () => { sig.disabled = true; try { await signal(node, x.number); } finally { sig.disabled = false; } });
    return h('div', { class: 'identify-row' }, h('label', {}, radio, ' ', h('b', { 'data-no-i18n': 'true' }, `${x.number}`), ' ', h('span', { 'data-no-i18n': 'true' }, x.text),
      x.of ? h('span', { class: 'identify-of' }, ' ', `(now ${x.of}'s)`) : null), ' ', sig, x.sign ? h('div', { class: 'identify-sign', 'data-no-i18n': 'true' }, x.sign) : null);
  });
  const body = h('div', { class: 'identify-dlg' },
    h('p', {}, c.add ? `The boards of ${node}'s kind (${c.board}) this browser may use:` : `The connected boards of ${node}'s kind (${c.board}):`), ...rows,
    c.refused ? h('p', { class: 'identify-refused' }, c.refused) : h('p', {}, NOTES[c.how] || NOTES.fpga));
  // (the browser edition's: another board asked of the browser's chooser at the click itself, #4593)
  let asked = null;
  const add = () => { try { asked = Promise.resolve(globalThis.navigator.usb.requestDevice({ filters: c.add })); } catch (e) { asked = Promise.reject(e); } return 'add'; };
  const v = await dialog({ title: 'Identify the Board', body, width: 560,
    buttons: [...(c.candidates.length ? [{ label: 'This One', value: 'pick', primary: true, validate: () => chosen != null }] : []),
      ...(c.add ? [{ label: 'Add a Board…', value: add, primary: !c.candidates.length }] : []), { label: 'Cancel', value: null }] });
  if (v === 'add') {
    try { await asked; } catch (e) { if (e?.name !== 'NotFoundError') logError(`Identify ${node}: ${e.message}`); }
    return identifyBoard(node);
  }
  if (v !== 'pick' || chosen == null) return null;
  try { await api.rememberBoard(S.project.name, node, chosen || null); } catch (e) { logError(`Identify ${node}: ${e.message}`); return null; }
  return chosen;
}

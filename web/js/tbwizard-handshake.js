// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Test Bench Wizard's handshake (#8696): the Clock and Reset page's Handshake row, for a module behind a block-level
// handshake (Silinx HLS's ap_start / ap_done, a C function's hardware): ticked when the module has one and a clock is
// chosen, each vector then a transaction (core/testbench-handshake.js: its inputs set and the start raised, the done
// waited for, at most the timeout's cycles, the outputs read then); the bench's `handshake` and the summary's line. The
// MCP's test_bench_wizard does the same (handshake).
import { h } from './ui.js';
import { guessHandshake, HS_TIMEOUT, HS_MAX_TIMEOUT } from '/core/testbench-handshake.js';

export const HS_NOTE = 'Transactions: each vector\'s inputs set and the start raised, the done waited for, the outputs read then (an output with a valid port of its own when that port says so).';

/** { box, guess(), sync(clock), active(), validate(), summary() } of testBenchWizard (ports(): its current ports). */
export function mountHandshake({ ports }) {
  const on = h('input', { type: 'checkbox', class: 'tbw-hs' });
  const timeout = h('input', { type: 'number', class: 'tbw-hs-timeout', min: 1, max: HS_MAX_TIMEOUT, value: HS_TIMEOUT, style: { width: '90px' } });
  const ports2 = h('span', { class: 'tbw-hs-ports', 'data-no-i18n': '' });   // (the ports' names: not translated, #4705)
  const box = h('div', { class: 'tbw-hs-row', style: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '10px' } },
    h('label', {}, on, h('span', { style: { marginLeft: '4px' } }, 'Handshake (each vector a transaction):')), ports2, h('span', {}, 'Timeout (cycles):'), timeout);
  let guessed = null, clocked = false;
  const sync = (clock) => {
    clocked = !!clock;
    box.style.display = guessed ? 'flex' : 'none';
    on.disabled = !clocked;
    timeout.disabled = !clocked || !on.checked;
  };
  on.addEventListener('change', () => sync(clocked));
  const active = () => (guessed && clocked && on.checked ? { ...guessed, timeoutCycles: Math.round(+timeout.value) } : null);
  return {
    box,
    // (the module's ports analysed: its handshake guessed, ticked when it has one)
    guess: () => {
      guessed = guessHandshake(ports());
      on.checked = !!guessed;
      ports2.textContent = guessed ? `${guessed.start} / ${guessed.done}` : '';
    },
    sync, active,
    validate: () => {
      const t = +timeout.value;
      return active() && !(Number.isInteger(t) && t >= 1 && t <= HS_MAX_TIMEOUT) ? 'The timeout must be 1 to 1000000 cycles.' : null;
    },
    summary: (hs) => (hs ? [`Handshake: ${hs.start} raised, ${hs.done} waited for (at most ${hs.timeoutCycles} cycle(s)), the outputs read then`] : []),
  };
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's note in a run (#8496; the Board Emulator's line under its board, web/js/emulator-board.js, before): its
// clock (its ports and their frequency on the board, assumed when its constraints have none; a manual clock's buttons;
// or none) and the parts its design uses that the run does not show. Isomorphic, no DOM.
import { vgaPins } from './vga.js';
import { uartPins } from './uart.js';
import { emulationBoards } from './bench-emu.js';
import { manualClocks } from './emulate.js';
import { BOARD_ART } from './circuit-boards.js';

// the kinds of part a run shows on its board (its LEDs, switches, buttons, digits, its rotary encoder)
const SHOWN = ['led', 'sw', 'btn', 'seg', 'dp', 'an', 'hex', 'rot'];

/** The note of `board` ({ id, resources }) run with its design's `wiring` (core/emulate.js) at its clock's `period` (ps),
 *  `manual` its manual clocks' bits; `lcd`: its character LCD shown, `vga`: its VGA monitor shown when its pins are wired;
 *  its serial port's lines, its terminal's (web/js/bench-emu-fpga.js), shown (#8496: the Board Emulator's said them not). */
export function fpgaNote({ board, wiring, period, manual = [], lcd = false, vga = true }) {
  const vgaWired = vgaPins(wiring, board), uart = uartPins(wiring), serial = [uart?.tx?.res, uart?.rx?.res].filter(Boolean);
  const notEmulated = board.resources.filter((r) => !SHOWN.includes(wiring.bits.find((b) => b.res === r)?.kind) && r.group !== 'Clock'
    && !(r.group === 'LCD' && lcd) && !(r.group === 'VGA' && vgaWired && vga) && !serial.includes(r)
    && wiring.bits.some((b) => b.res === r)).map((r) => r.name);
  return (wiring.clocks.length ? `Clock ${wiring.clocks.map((c) => c.port).join(', ')}: ${+(1e6 / period).toFixed(3)} MHz on the board${wiring.clocks[0].guessed ? ' (not in the UCF: assumed)' : ''}`
    : manual.length ? `Manual clock ${manual.map((b) => `${b.port} (${b.res.name.toUpperCase()})`).join(', ')}: one edge per press` : 'No clock input found')
    + (notEmulated.length ? ` · not emulated: ${notEmulated.join(', ')}` : '');
}

/** Each FPGA node's note in the run of the System `sys` prepared with `inputs` (core/bench-run's: its plan's clocks), as
 *  the bench's Try it says it (its LCD written on its board's drawing when it has one, `BOARD_ART`'s lcd; its VGA monitor
 *  in its box): [`<id>: <note>`]. */
export function fpgaNotes(sys, inputs) {
  return emulationBoards(sys, inputs).filter((b) => b.wiring).map((b) => {   // (an FPGA's: its design wired to its board)
    const board = { ...b.board.board, resources: b.board.resources }, period = inputs.plan.fpga.find((f) => f.id === b.id)?.clock.period ?? 20000;
    return `${b.id}: ${fpgaNote({ board, wiring: b.wiring, period, manual: manualClocks(b.wiring), lcd: !!BOARD_ART[board.id]?.lcd })}`;
  });
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The browser edition's note on programming a board (iMPACT's, #8519): by the board's USB as the browser drives it
// (core/usb-program.js): a Digilent Adept's (the Basys2 / Nexys2, no board), an FTDI chip's (the 7-series' Digilent
// FT2232H, the iCE40's, the ULX3S's FT231X, the Tang's BL702 / BL616 as an FTDI), the OrangeCrab's DFU bootloader; a board
// whose USB the browser does not drive: the refusal its Program and Initialize Chain say (#8494). Isomorphic module.
import { usbOf, adeptBoard, notDrivenText } from './usb-program.js';

/** The lines of the note on programming `board` (a core/boards.js board, or null) from the browser. */
export function browserProgramNote(board) {
  const refused = notDrivenText(board);
  if (refused) return [`${refused[0].toUpperCase()}${refused.slice(1)}.`];
  const cable = usbOf(board), adept = !cable && adeptBoard(board), dfu = cable === 'dfu';
  const chip = adept ? 'its Digilent Adept USB' : dfu ? 'its DFU bootloader' : `its ${board.programmer.tools.openFPGALoader.usb || 'FTDI chip'}`;
  const lines = [
    `The browser programs the FPGA through the board's own USB port (${chip}), with WebUSB: Chrome or Edge, not Firefox or Safari, nor any browser on an iPad or iPhone (all run on Safari's engine there).`,
    'The first time, choose the board in the list the browser shows.',
  ];
  if (adept) lines.push('• Windows: if Digilent Adept is installed, its driver holds the board; to use it from the browser, give it the WinUSB driver with Zadig (zadig.akeo.ie; Adept then no longer sees it until its driver is put back).');
  else if (!dfu) lines.push('• Windows: if FTDI\'s driver holds the board, give it the WinUSB driver with Zadig (zadig.akeo.ie; FTDI\'s tools then no longer see it until its driver is put back).');
  lines.push(`• Linux: allow access to the board (a udev rule: SUBSYSTEM=="usb", ATTR{idVendor}=="${adept ? '1443' : dfu ? '1209' : '0403'}", MODE="0666").`);
  lines.push(`• Close ${adept ? 'Adept, iMPACT' : 'openFPGALoader, Vivado\'s Hardware Manager'} or the Silinx application first: one program at a time can use the board.`);
  if (adept) lines.push('The Platform Flash (PROM) is programmed the same way: select it in the chain.');
  return lines;
}

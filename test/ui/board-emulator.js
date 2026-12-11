// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI tests' Board Emulator (#8051 phase 5b: Tools ▸ Board Emulator, the Processes' Emulate and its models, the toolbar's
// Emulate Behavioral Model retired, Try it in their place): the project's top module opened in it, on `model` (an FPGA's
// netlist: 'postsynth', 'posttrans', 'postmap', 'postpar'), as those did (web/js/viewers.js openEmulator, the app's: the
// standalone edition is one file), its run not waited for (a dialog it shows answered by the test). Its own tests' until
// phase 6 moves them to Try it or removes them with it.

/** The top module in the Board Emulator, on the model `model` (null: its HDL). */
export async function openBoardEmulator(page, model = null) {
  await page.eval((m) => { window.SilinxApp.openEmulator(window.Silinx.project.top, m ? { model: m } : {}); }, model);
}

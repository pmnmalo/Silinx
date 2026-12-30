// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA device of the bench programmed from the browser edition (#7984), as an FPGA project's board is (iMPACT's Program
// FPGA over WebUSB, core/usb-program.js): its bitstream its build's (build/nodes/<id>/build/<module>.bit), built first here
// when it is not built or out of date (web/js/api-local-device.js: the browser edition keeps a build for its session); a
// dialog before it, whose click asks the browser for the board's USB (Chrome shows its chooser only at a click, #4593);
// then the board's USB driver, its lines in the run. A browser with no WebUSB is said at once, nothing built.
import { api, followJob } from './api.js';
import { dialog, h } from './ui.js';
import { noWebUsb } from '/core/webusb-support.js';
import { nodeBoard } from '/core/bench-fpga-project.js';
import { NO_RECORD, needsBuild } from '/core/bench-plan.js';

/** The programmer an FPGA device is programmed by from this browser, as its summary says it. */
export const WEBUSB_PROGRAMMER = 'the board\'s USB (WebUSB)';
// (Build All's steps: down to the bitstream)
const BITGEN = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'];

/** Why the browser does not program the FPGA device of the plan's entry `e`, or null: what no build here mends (no
 *  WebUSB; it cannot be built: core/bench-plan.js programRefusal's). */
export function fpgaRefusal(e, programRefusal) {
  if (e.state === 'not buildable') return programRefusal(e);
  return noWebUsb() || null;
}

// the device's board's name and its device (its variant's)
const boardOf = (node) => { try { return nodeBoard(node); } catch { return null; } };

/**
 * The FPGA device `node` of the project `project` (its plan's entry `e`) programmed from this browser, its lines `log(line)`
 * (an ERROR line said with its message), `serial` its board's stored by Identify (#8232: taken among the boards this browser
 * may use, the browser's chooser asked only when it is not one; `ask`: always, which board is its own not known, #11362; `boards`: the run's, each one device's, #11752): { ok, error, skipped }.
 */
export async function programFpgaHere({ project, node, e, log, serial = null, ask = false, boards = null }) {
  const id = node.id, fail = (m) => { log(`ERROR: ${id}: ${m}`); return { ok: false, error: m }; };
  // (its bitstream built first: not built, or out of date by the record of its last build; one with no record programmed as it is)
  if (e.build && needsBuild(e) && e.reason !== NO_RECORD) {
    log(`Building ${id}'s bitstream first (${e.reason})`);
    let res;
    try {
      const { job } = await api.implement(project, { steps: BITGEN, node: id });
      res = await followJob(job, (l) => log(l));
    } catch (err) { return fail(err.message); }
    if (res.status !== 'ok') return fail(`its bitstream ${e.image} did not build`);
  } else if (e.state === 'out of date') log(`WARNING: ${id}: out of date (${e.reason}): its last build is programmed`);
  const board = boardOf(node);
  const device = board?.device ? { ...board.device } : null;
  const go = await dialog({
    title: 'Program the FPGA',
    body: h('p', {}, `${id}: program its ${e.image} on the ${board?.name || node.board} over its USB?`),
    // (the click asks for the board's USB at once, before any await: the browser's chooser, #4593)
    buttons: [{ label: 'Program', primary: true, value: () => { api.usbPick?.({ board: node.board, device, file: e.image, serial, ask, boards }); return true; } }, { label: 'Skip', value: null }],
  });
  if (!go) { log(`ERROR: ${id}: not programmed: skipped`); return { ok: false, error: 'skipped', skipped: true }; }
  log(`${id}: programming ${e.image}.`);
  let r;
  try {
    const { job } = await api.program({ project, bitfile: e.image, board: node.board, device, serial, ask, boards, id });
    r = await followJob(job, (l) => { if (!/^ERROR: /.test(l)) log(l); });
  } catch (err) { return fail(err.message); }
  if (r.status !== 'ok') return fail(r.error || 'its programming failed');
  log(`${id}: programmed.`);
  return { ok: true };
}

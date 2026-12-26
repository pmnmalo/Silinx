// Silinx HLS's report and options (out of web/js/c-source.js, #2674, so that the server reports them too): the clock,
// the delays and the multiplier blocks a C function is scheduled for (the board's, the device's); and the lines of
// View C Synthesis Report (the module, its ports, its states and registers, its processes, functions, memories, loops
// and multipliers) with its warnings, core/c-report-text.js's (#1862).
import { periodNs, deviceFamily, resourceCount } from '../packages/silinx-fpga/src/parts.js';
import { familyProfile } from './family-profile.js';
import { familyOf } from './c-timing.js';

export { cReportLines } from './c-report-text.js';

/** The clock Silinx HLS schedules a C function for (#1924): the period, in ns, of the board's oscillator (b: its record), else
 *  20 ns (50 MHz). */
export function hlsClockOf(b) {
  return boardClockNs(b) || 20;
}
const boardClockNs = (b) => { const r = b?.resources?.find((x) => x.group === 'Clock' && x.extra?.period); return r ? periodNs(r.extra.period) : 0; };

/** Where that clock comes from, as the report says it (#8150): the board's oscillator, else the default (no board, or a
 *  board with no oscillator). */
export const hlsClockSource = (b) => `the ${boardClockNs(b) ? 'board\'s oscillator' : 'default'}`;

/** The delays Silinx HLS schedules with (#2080): those of the device's family (core/c-timing.js), else the
 *  Artix-7's. */
export function hlsFamilyOf(device) {
  return familyOf(device ? deviceFamily(device) : null);
}

/** The multiplier blocks a cycle may take (#2125): the device's, else no limit. part: the device's part record
 *  (server/devices.js findPart, S.devices.parts; #2783: resourceCount needs the record, not the part's name). */
export function hlsMultsOf(device, part) {
  if (!device?.part || !part) return null;
  // (the family's multiplier, #2310; a family with no profile: the Spartan-3 generation's MULT18X18)
  try { return resourceCount(part, familyProfile(deviceFamily(device)).multiplier || 'mult18x18') || null; } catch { return null; }
}

/** The LUTs the hardware of a C function has (#2249): the device's, else no limit. part: the device's part record. */
export const hlsLutsOf = (device, part) => (device?.part && part?.luts) || null;

/** The registers and the block RAMs it has (core/c-room.js, #2454): { ffs, brams, bramSize (Kbits) }, the device's, else no
 *  limit. part: the device's part record. */
export const hlsRoomOf = (device, part) => (device?.part && part ? { ffs: part.ffs ?? null, brams: part.brams ?? null, bramSize: part.bramSize ?? 18 } : null);

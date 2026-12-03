// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit node programmed on a real micro:bit (#6646's phase 4, server/system-program.js): its .hex (its Build's,
// core/microbit-build.js) copied to the micro:bit's MICROBIT drive, as a user does; its interface chip (DAPLink) writes it
// into the nRF52833's flash and the micro:bit starts again with its program. The drive is the one mounted that DAPLink
// made (its DETAILS.TXT says "DAPLink"): SILINX_MICROBIT names its folder (the tests'), else where the operating system
// mounts it (macOS's Volumes folder, Linux's media folders, Windows a drive's root), as CIRCUITPY's are
// (server/circuitpy-copy.js). None: why, and how to copy it by hand.
import fs from 'node:fs';
import path from 'node:path';
import { driveCandidates } from './circuitpy-copy.js';

// whether `dir` is a micro:bit's drive: its DETAILS.TXT DAPLink's
function isMicrobitDrive(dir) {
  try { return /DAPLink/i.test(fs.readFileSync(path.join(dir, 'DETAILS.TXT'), 'latin1').slice(0, 512)); } catch { return false; }
}

/** The MICROBIT drives mounted (SILINX_MICROBIT's folder alone when it is set). */
export function microbitDrives(opts = {}) {
  if (process.env.SILINX_MICROBIT) return isMicrobitDrive(process.env.SILINX_MICROBIT) ? [process.env.SILINX_MICROBIT] : [];
  return driveCandidates({ ...opts, name: /^MICROBIT/i }).filter(isMicrobitDrive);
}

/** How to copy a node's .hex by hand. */
export const microbitHint = hex => `copy ${hex} to the micro:bit's MICROBIT drive (the micro:bit connected by its USB cable), or drag it there`;

/** The .hex `data` written on the drive `drive` as `name` (a file of its own: DAPLink takes any .hex copied there). The
 *  path written. */
export function copyHexToDrive(drive, name, data) {
  if (!/^[\w.-]+\.hex$/i.test(name)) throw new Error(`'${name}' is not a .hex's name`);
  const to = path.join(drive, name);
  fs.writeFileSync(to, typeof data === 'string' ? data : Buffer.from(data));
  return to;
}

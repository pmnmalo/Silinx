// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The input-only pins of a device's package (#10335), for Check Constraints: they have no
// output buffer. A Spartan-3's, -3E's, -3A's by Xilinx's pinout tables, an Intel device's dedicated clock inputs by Intel's
// pin-out files; the other families' packages list none. The family's table alone is loaded, when it is first asked for.
// Isomorphic module (browser + Node).
import { constraintsFormatOf } from '../packages/silinx-fpga/src/parts.js';

/** The input-only pins of `device` ({ part, package }) in capitals: [pin]; none for a package Silinx has no table of. */
export async function inputOnlyPins(device) {
  const part = String(device?.part ?? '').toLowerCase(), key = `${part}-${String(device?.package ?? '').toLowerCase()}`;
  let table = null;
  if (/^xc3s/.test(part)) table = (await import('./package-io-s3.js')).PACKAGE_IO_S3;
  else if (part && constraintsFormatOf(device) === 'qsf') table = (await import('./package-io-intel.js')).PACKAGE_IO_INTEL;
  return table && Object.hasOwn(table, key) && table[key].input ? table[key].input.split(' ') : [];
}

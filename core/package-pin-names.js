// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The user I/O pins of a device's package by name (#10807), for Check Constraints and pin_planning: a pin whose name has the
// package's form may be none of its pins (ZZ9 on a cp132). The generated tables core/package-pins.js reads, the family's alone
// loaded, when it is first asked for. Isomorphic module (browser + Node).
const TABLES = [
  [/^xc3s/, () => import('./package-io-s3.js')],
  [/^xc6s/, () => import('./package-io-s6.js')],
  [/^x[ac]7/, () => import('./package-io-xc7.js')],
  [/^xc[456]v/, () => import('./package-io-virtex.js')],
  [/^xc4v/, () => import('./package-io-ug075.js')],
  [/^ccgm/, () => import('./package-io-gatemate.js')],
  [/^gw/, () => import('./package-io-gowin.js')],
  [/^lfe5/, () => import('./package-io-ecp5.js')],
  [/^lcmxo/, () => import('./package-io-machxo.js')],
  [/^(lifcl|lfd2nx)/, () => import('./package-io-nexus.js')],
  [/^(ice|lp|hx|up|u4k)/, () => import('./package-io-ice40.js')],
  [/^(10m|ep|5c)/, () => import('./package-io-intel.js')],
];

/** The pins of `device`'s package ({ part, package }) a port may be on, in capitals: a Set; null for one Silinx has no table of. */
export async function packagePinNames(device) {
  const part = String(device?.part ?? '').toLowerCase(), key = `${part}-${String(device?.package ?? '').toLowerCase()}`;
  for (const [of, load] of TABLES) {
    if (!of.test(part)) continue;
    for (const table of Object.values(await load())) {
      if (!Object.hasOwn(table, key)) continue;
      const { io, input, clock } = table[key];
      return new Set([io, input, clock].flatMap(l => (l ? l.split(' ') : [])).map(p => p.toUpperCase()));
    }
  }
  return null;
}

/** The error of a pin that is none of those (`names`: packagePinNames'; null: not known), or null. */
export const notAPin = (names, pin, pkg) => (names && !names.has(String(pin).toUpperCase()) ? `${pin} is not a user I/O pin of the ${pkg} package` : null);

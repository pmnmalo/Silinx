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

// a pin's name with no Intel prefix, in capitals
const bare = pin => String(pin).toUpperCase().replace(/^PIN_/, '');

// Is a name a place of the package: a pin of a QFP, a ball's of a BGA's grid, one with no ball in it too (a grid drawn by its
// balls' count may lack others)? By its chip part (core/circuit-parts.js); null: not known, its drawing not that of its I/O pins.
async function placesOf(device, io) {
  const { chipPart } = await import('./circuit-parts.js');
  const names = chipPart(device.part, device.package)?.pins.map(p => bare(p.name));
  if (!names || [...io].some(p => !names.includes(p))) return null;
  const own = new Set(names), ball = n => /^([A-Z]+)(\d+)$/.exec(n), balls = names.map(ball).filter(Boolean);
  const rows = new Set(balls.map(b => b[1])), columns = Math.max(0, ...balls.map(b => +b[2]));
  return name => { const b = ball(name); return own.has(name) || !!b && rows.has(b[1]) && +b[2] >= 1 && +b[2] <= columns; };
}

/** The pins of `device`'s package ({ part, package }): { problem(pin) }, what is wrong with a port on `pin`, { severity, message }
 *  or null: an error for a name the package has not (ZZ9); a warning for one of its pins that is no user I/O, as the makers'
 *  tools take a transceiver's or a Zynq's PS's. null for a package Silinx has no table of. */
export async function packagePinNames(device) {
  const part = String(device?.part ?? '').toLowerCase(), key = `${part}-${String(device?.package ?? '').toLowerCase()}`;
  for (const [of, load] of TABLES) {
    if (!of.test(part)) continue;
    for (const table of Object.values(await load())) {
      if (!Object.hasOwn(table, key)) continue;
      const { io: pins, input, clock } = table[key];
      const io = new Set([pins, input, clock].flatMap(l => (l ? l.split(' ') : [])).map(bare)), isPlace = await placesOf(device, io);
      return { problem: pin => {
        if (!isPlace || io.has(bare(pin))) return null;
        return isPlace(bare(pin)) ? { severity: 'warning', message: `${pin} is not a user I/O pin of the ${device.package} package` }
          : { severity: 'error', message: `${pin} is not a pin of the ${device.package} package` };
      } };
    }
  }
  return null;
}

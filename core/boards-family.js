// Silinx - the device family of the boards and parts of core/devices.js (#405: out of it, shared with
// core/boards.js).

export const FAMILY = 'spartan3e';

/** A board's resource, an input on a header or a Pmod (its label's "(a breadboard)") pulled to off (#9752): nothing may be
 *  wired there, so its pull is the one of what the table says is wired, by its level: up when it is active low (to
 *  ground), down when it is active high (to the supply); a serial rx up, its line idle. A pull of its own is kept. */
export const headerPull = r => (r.dir !== 'in' || r.pull || !/\(a breadboard\)/.test(r.label || '') ? r
  : { ...r, pull: r.extra?.activeLow || r.group === 'UART' ? 'up' : 'down' });

// Silinx toolchain - the Gowin's LUTs of one to three inputs (LUT1, LUT2, LUT3) as nextpnr-himbaechel-gowin is to be given them (#12073).
// The chip databases of its pinned package have the delays of the LUT4 alone: a path through a smaller LUT is not timed, so the periods are
// reported too short, and neither the placer nor the router works on it. Here, in the netlist given to nextpnr, each is the LUT4 it
// is on the chip: the same function whatever its added inputs are, those at 0, which nextpnr leaves unconnected as any LUT's constants (no
// routing, no other LUT). nextpnr corrected it in its #1850 (2026-10-17); when the package is updated to one with it, this module goes:
// test/gowin-lut-timing.test.js fails then.

const SMALL = /^LUT([1-3])$/;

/** Yosys's JSON netlist of a Gowin design as nextpnr is to be given it: every LUT a LUT4. The same text when it has no smaller one. */
export function gowinTimedLuts(netlistText) {
  if (!/"LUT[1-3]"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) {
    for (const c of Object.values(m.cells || {})) {
      const inputs = +SMALL.exec(c.type)?.[1], size = 1 << inputs, init = c.parameters?.INIT;
      // (a LUT whose contents are no string of bits: left for nextpnr to say)
      if (!inputs || !/^[01]+$/.test(init ?? '')) continue;
      c.type = 'LUT4';
      c.parameters.INIT = init.padStart(size, '0').slice(-size).repeat(16 / size);
      for (let i = inputs; i < 4; i++) {
        c.connections[`I${i}`] = ['0'];
        (c.port_directions ||= {})[`I${i}`] = 'input';
      }
      changed = true;
    }
  }
  return changed ? JSON.stringify(j) : netlistText;
}

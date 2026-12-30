// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ports of a Zynq device's top module that the PL's top Silinx writes joins to its processor (#11742): its register
// map's registers, their strobes, its interrupt, and `clk` on the PS's clock when no pin has it (core/zynq-pl-top.js
// plTopWiring, the top's own rule). They never leave the chip: Check Constraints asks no pin for them, and one for every
// other port. Loaded on first use, for a device built from that top only. Isomorphic module (browser + Node).
import { readPins } from './constraints-format.js';
import { psTopped } from './project-devices.js';
import { readRegmap } from './regmap.js';
import { plTopWiring } from './zynq-pl-top.js';

// the ports the constraints text gives a pin, as plTopWiring takes them ({ port: pin }); none of a text it cannot read, which the check says
function pinsIn(device, text) {
  try { return Object.fromEntries(Object.entries(readPins(device, text).assignments ?? {}).filter(([, a]) => a?.loc).map(([k, a]) => [k, a.loc])); } catch { return {}; }
}

/**
 * The names of the ports (`ports`: the module's, ucfPort's) that are joined to the processor of `d` (a project read or a bench's
 * device: its device, `psMap`, `psFn`, `psEmio`), with its constraints file's `text`; `read(path)` a project's file's text. []
 * for a device built from its module alone. All of them when its register map cannot be read: which are is not known, and
 * its build says the map's error.
 */
export async function psJoinedPorts(d, { ports, text, read }) {
  if (!psTopped(d) || !ports.length) return [];
  let map = null;
  if (d.psMap) {
    map = readRegmap(await Promise.resolve(read(d.psMap)).catch(() => '')).regmap;
    if (!map) return ports.map((p) => p.name);
  }
  const { board } = plTopWiring({ name: d.top, ports }, map, pinsIn(d.device, text));
  return ports.filter((p) => !board.includes(p)).map((p) => p.name);
}

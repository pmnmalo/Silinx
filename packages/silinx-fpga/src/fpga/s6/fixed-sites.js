// Silinx - the sites of a Spartan-6 design that are decided before nextpnr places it with Silinx's Map (#4776: nextpnr
// places everything else, since Silinx's own placer, fpga/s6/place.js, was removed), by the rules Silinx's placer had,
// in its words (browser + Node): each I/O buffer with a LOC on its pad (bonded, one port a pad, the I/Os of a bank of one
// VCCO); a global buffer driven by a pad on the BUFGMUX that pad's dedicated clock path reaches (a GCLK pin: a clock
// input without a LOC takes a free one of its bank's VCCO, whose clock line reaches most of the device: clock-lines.js), other ones on the free BUFGMUX in order, a clock on
// a pad no dedicated path leaves a warning; every other port without a LOC on the first free bonded pad of its bank's
// VCCO (nextpnr would take an unbonded one for a site cell's I/O buffer, #4950: until its fork keeps them off); each
// BSCAN on the site of its JTAG chain (#3766). nextpnr's own packer (nextpnr's Map, fpga/s6/nextpnr-pack.js packInput)
// places the pads and global buffers itself, on bonded pads.
//
//   sidePadsS6(phys, sites) -> phys, a pad given to the outputs without a LOC whose drive only banks 1 and 3 have (#10865)
//   fixedSitesS6(phys, sites) -> { fixed: Map instance name -> site name, warnings }   (a PlaceError when one cannot be)
import { PlaceError } from '../place-common.js';
import { bankMixes, vccoOfStandard } from '../device-sites.js';
import { clockPad } from './clock-lines.js';
import { driveBits } from './pad-drives.js';

export { PlaceError };

/** The VCCO of an IOB: its I/O standard's (ISE's default LVCMOS25). */
const vccoOfIob = inst => vccoOfStandard(inst.cons?.iostandard || 'LVCMOS25');

/**
 * The physical design with a pad given to each output without a LOC whose drive only the side banks have (LVCMOS15's
 * and LVCMOS12's default of 12 mA: pad-drives.js), one of those banks, as ISE's map gives it (#10865): a bank of its VCCO
 * by the I/Os with a LOC, else one with none, a pad that is no clock's first. phys itself when there is none; a PlaceError
 * when no such pad is free.
 */
export function sidePadsS6(phys, sites) {
  const bits = (inst, bank) => driveBits(String(inst.cons?.iostandard || 'LVCMOS25').toUpperCase(), inst.cons?.drive || 12, bank);
  const side = phys.insts.filter(i => i.kind === 'iob' && !i.loc && i.dir !== 'in' && bits(i, 1) && !bits(i, 0));
  if (!side.length) return phys;
  const taken = new Set(), bankV = new Map(), given = new Map();
  const take = (pad, v) => { taken.add(pad.name); if (v != null && !bankV.has(pad.bank)) bankV.set(pad.bank, v); };
  for (const inst of phys.insts) if (inst.kind === 'iob' && sites.pads.has(inst.loc)) take(sites.pads.get(inst.loc), vccoOfIob(inst));
  const pads = [...sites.pads.values()].filter(p => p.bank === 1 || p.bank === 3).sort((a, b) => a.bufg.length - b.bufg.length);
  for (const inst of side) {
    const v = vccoOfIob(inst), free = pads.filter(p => !taken.has(p.name));
    const pad = free.find(p => bankV.get(p.bank) === v) ?? free.find(p => !bankV.has(p.bank));
    if (!pad) throw new PlaceError(`place: ${inst.name}: no free pad of ${v} V in bank 1 or 3, the ones that have ${inst.cons.iostandard} at ${inst.cons.drive || 12} mA, as in ISE`);
    take(pad, v);
    given.set(inst, { ...inst, loc: pad.name });
  }
  return { ...phys, insts: phys.insts.map(i => given.get(i) ?? i) };
}

/** The fixed sites of a physical design (fpga/s6/phys.js) on the device's sites (fpga/s6/sites.js): see above. */
export function fixedSitesS6(phys, sites) {
  const { insts } = phys, fixed = new Map(), owner = new Map(), bankV = new Map(), warnings = [];
  const bankOk = (pad, v) => v == null || !bankV.has(pad.bank) || bankV.get(pad.bank) === v;
  const fix = (inst, site) => { owner.set(site, inst.name); fixed.set(inst.name, site); };
  const fixPad = (inst, pad) => { const v = vccoOfIob(inst); if (v != null && !bankV.has(pad.bank)) bankV.set(pad.bank, v); fix(inst, pad.name); };
  for (const inst of insts) {
    if (inst.kind !== 'iob' || !inst.loc) continue;
    const pad = sites.pads.get(inst.loc), v = vccoOfIob(inst);
    if (!pad) throw new PlaceError(`place: ${inst.name}: LOC ${inst.loc} is not a bonded pad of ${sites.part}`);
    if (owner.has(pad.name)) throw new PlaceError(`place: two ports on pad ${pad.name} (${owner.get(pad.name)}, ${inst.name})`);
    if (!bankOk(pad, v)) throw new PlaceError(bankMixes(insts.filter(i => i.kind === 'iob' && sites.pads.has(i.loc)).map(i => ({ name: i.name, pad: i.loc, bank: sites.pads.get(i.loc).bank, std: i.cons?.iostandard })))[0]);
    fixPad(inst, pad);
  }
  // the global buffers
  const bufgs = insts.filter(i => i.kind === 'bufg');
  if (bufgs.length > sites.bufgs.length) throw new PlaceError(`place: ${bufgs.length} global clock buffers, the ${sites.part} has ${sites.bufgs.length}`);
  const inputOf = i => phys.nets.find(n => n.loads.some(l => l.inst === i && l.pin === 'I0'));
  for (const inst of bufgs) {
    const src = inputOf(insts.indexOf(inst))?.driver;
    const io = src && insts[src.inst].kind === 'iob' ? insts[src.inst] : null;
    if (io && !fixed.has(io.name)) {
      // a clock input without a LOC: a free clock-capable pad whose buffer is free, its line reaching most of the device (#9905)
      const pad = clockPad(sites, { pad: p => !owner.has(p.name) && bankOk(p, vccoOfIob(io)), bufg: b => !owner.has(b) });
      if (pad) fixPad(io, pad);
    }
    const pad = io && fixed.has(io.name) ? sites.pads.get(fixed.get(io.name)) : null;
    let b = pad ? pad.bufg.find(x => !owner.has(x)) : null;
    if (!b) {
      b = sites.bufgs.map(x => x.name).find(x => !owner.has(x));
      if (pad) warnings.push(`${io.name}: the clock enters on pad ${pad.name}, ${pad.bufg.length ? 'whose global buffer is taken' : 'not a clock-capable pin (GCLK)'}: its global buffer ${b} is reached through general routing`);
    }
    fix(inst, b);
  }
  // the other ports without a LOC: the first free bonded pad of their bank's VCCO, in the device's order (#4950)
  for (const inst of insts) {
    if (inst.kind !== 'iob' || fixed.has(inst.name)) continue;
    const pad = [...sites.pads.values()].find(p => !owner.has(p.name) && bankOk(p, vccoOfIob(inst)));
    if (!pad) throw new PlaceError(`place: no free pad for ${inst.name}`);
    fixPad(inst, pad);
  }
  // the JTAG's user access: a BSCAN on the site of its JTAG chain (the site decides the chain: ISE's bitgen sets the
  // bit of the site that holds it, whatever its JTAG_CHAIN)
  const bscans = new Set((sites.bscans || []).map(b => b.name));
  for (const inst of insts.filter(i => i.kind === 'bscan')) {
    const b = `BSCAN_X0Y${(inst.chain ?? 1) - 1}`;
    if (!bscans.has(b)) throw new PlaceError(`place: ${inst.name}: its JTAG_CHAIN ${inst.chain} is not one of the ${sites.part}'s 1 to ${bscans.size}`);
    if (owner.has(b)) throw new PlaceError(`place: two BSCANs on the JTAG chain ${inst.chain} (${owner.get(b)}, ${inst.name})`);
    fix(inst, b);
  }
  return { fixed, warnings };
}

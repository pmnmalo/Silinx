// Silinx toolchain - the Gowin's back end (#2303), a family of open-flow-backends.js's: Yosys's synth_gowin, then
// nextpnr-himbaechel-gowin's place and route (Apicula's chip databases) into its routed netlist (open/routed.json), then
// gowin_pack's bitstream (<top>.fs): Silinx's JavaScript port of Apicula's (fpga/gowin/pack.js; the package's own is Python, which
// runs in a browser only through Pyodide); the constraints are CST (cst.js). Both come through io.nextpnr.gowin { run(args,
// files, onLine) -> files, pack(routedJson, family) -> .fs text } (nextpnr-gowin-io.js: YoWASP's @yowasp/nextpnr-himbaechel-gowin).
// nextpnr-himbaechel-gowin places no port without a pin: such a port is an error here, named, before nextpnr runs; so is what it does
// not place or keep (gowin-checks.js, #4352). A differential pair's N port takes the second pin of its P port's IO_LOC ("p" 62,61:
// Gowin's convention, #4351). A dual-port block RAM with both output registers on is given to nextpnr with port B's made of flip-flops
// (gowin-dual-port.js, #9864), a narrow one read with an enable with its OCE joined to its CE (gowin-read-enable.js, #10551),
// and every one with its unused address bits at 1 (gowin-unused-address.js); every LUT is a LUT4, the only one it times (gowin-lut-timing.js, #12073). In nextpnr's routed design, a carry chain's carry in from
// the logic is corrected (gowin-carry-in.js, #11824).
import { scriptSynthesis } from './synth-script.js';
import { PAD_CELLS } from './pad-cells.js';
import { CST } from './cst.js';
import { portBits, bitConstraints, portClocks, clockPortsOf } from './nextpnr-ports.js';
import { mountNextpnrTiming, constrainedNets } from './nextpnr-timing.js';
import { gowinClocks } from './gowin-clocks.js';
import { gowinChecks } from './gowin-checks.js';
import { gowinDualPortRegisters } from './gowin-dual-port.js';
import { gowinBlockSelects } from './gowin-block-select.js';
import { gowinReadEnables } from './gowin-read-enable.js';
import { gowinMixedWidths } from './gowin-mixed-widths.js';
import { gowinUnusedAddresses } from './gowin-unused-address.js';
import { gowinWriteData } from './gowin-write-data.js';
import { gowinTimedLuts } from './gowin-lut-timing.js';
import { gowinCarryIns } from './gowin-carry-in.js';
import { otherNetlist } from './nextpnr-netlist.js';
import { GOWIN_DEVICES, GOWIN_PARTS, GOWIN_STEPS } from './open-flow-steps.js';
import { bestOfSeeds, netlistCells, seedPlan } from './nextpnr-seeds.js';
export { GOWIN_DEVICES, GOWIN_PARTS, GOWIN_STEPS };

// the synthesis's resources, from synth_gowin's cells
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const gowinUtilization = counts => ({
  luts: sum(counts, /^LUT[1-4]$/), flipFlops: sum(counts, /^DFF/), latches: sum(counts, /^DL/), ios: sum(counts, /^(I|O|T|IO)BUF$/), carry: sum(counts, /^ALU$/),
  muxes: sum(counts, /^MUX2_LUT[5-8]$/), distributedRam: sum(counts, /^RAM16S/),
  blockRam: sum(counts, /^(SP|SPX9|DP|DPX9|SDPB|SDPX9B|pROM|pROMX9)$/), multipliers: sum(counts, /^MULT/), clockBuffers: sum(counts, /^(BUFG|DQCE|DCS)$/), dcms: sum(counts, /^[rP]PLL/),
  cells: sum(counts, /./),
});
const NAMES = { luts: 'Number of LUT4s', ffs: 'Number of flip-flops', iob: 'Number of IOBs' };

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// a clock as the report names its net: clk_IBUF_I_O (the input buffer's output) -> clk
const bufferedName = n => n.replace(/_IBUF_I_O$/, '');

/** nextpnr's clocks (its report's fmax; lines: its log) with their constraints: a clock's own when nextpnr says it constrains its
 *  net ("constraining clock net 'fast' to 54.00 MHz", "Derived frequency constraint of 27.0 MHz for net x"), else null (no
 *  constraint of its own: not nextpnr's --freq or 12 MHz, #3488). clockName: a net as the reports name its clock. */
export function gowinFmax(r, lines, clockName = bufferedName) {
  const named = constrainedNets(lines);
  return Object.entries(r.fmax || {}).map(([net, f]) => {
    const constrained = named.has(net) || named.has(clockName(net));
    return { clock: clockName(net), achieved: +f.achieved.toFixed(2), constraint: constrained ? +f.constraint.toFixed(2) : null };
  });
}

// nextpnr's bels that are no resource of the device (#2300): its constants (GND, VCC), the global set / reset every design has
// (GSR), its placeholders (DUMMY_CELL, of none available)
const NOT_RESOURCES = /^(GND|VCC|GSR|DUMMY_CELL)$/;
/** The resources a design takes, of nextpnr's report's utilization: [[bel, { used, available }]], those it uses of the device's. */
export const gowinPlaced = r => Object.entries(r.utilization || {}).filter(([name, u]) => u.used && u.available && !NOT_RESOURCES.test(name));

/** The device of a spec: its --device and family, or null. */
export const gowinDevice = spec => GOWIN_DEVICES[`${String(spec.device || '').toLowerCase()}/${String(spec.pkg || '').toLowerCase()}${spec.speed || '-6'}`] || null;

// a differential buffer's P pin and its N pin: O / OB (the outputs), I / IB (the inputs), IO / IOB (the bidirectional's)
const PAIR_PINS = { O: 'OB', I: 'IB', IO: 'IOB' };
/** (#4351) The CST's assignments with each differential pair's N port at the second pin of its P port's IO_LOC ("p" 62,61, the
 *  P port's pairLoc): its N port the one the differential buffer at the P port pairs it with, in Yosys's netlist. Returns
 *  { assignments (with no pairLoc: nextpnr's), errors }: a pairLoc on no buffer's P port, or on one whose N port has an IO_LOC of another pin, an error. */
function gowinPairs(netlistText, top, assignments) {
  const pairs = Object.entries(assignments).filter(([, a]) => a?.pairLoc);
  if (!pairs.length) return { assignments, errors: [] };
  const mods = JSON.parse(netlistText).modules || {};
  const mod = mods[top] || Object.values(mods).find(m => m.attributes?.top) || {};
  const portOf = new Map(portBits(netlistText, top).map((b, i) => [Object.values(mod.ports || {}).flatMap(p => p.bits)[i], b.name]));
  // (synth_gowin's I/O buffer between a port and the differential buffer: its other side's net is the port's too)
  for (const c of Object.values(mod.cells || {})) {
    if (!/^(I|O|T|IO)BUF$/.test(c.type)) continue;
    const pins = Object.entries(c.connections || {}).filter(([k, b]) => k !== 'OEN' && b.length === 1);
    const port = pins.map(([, [b]]) => portOf.get(b)).find(Boolean);
    if (port) for (const [, [b]] of pins) if (!portOf.has(b)) portOf.set(b, port);
  }
  const out = { ...assignments }, errors = [];
  for (const [p, a] of pairs) {
    let n = null;
    for (const c of Object.values(mod.cells || {})) {
      const pin = Object.keys(PAIR_PINS).find(k => c.connections?.[k]?.length === 1 && portOf.get(c.connections[k][0]) === p && c.connections[PAIR_PINS[k]]);
      if (pin) { n = portOf.get(c.connections[PAIR_PINS[pin]][0]) ?? null; break; }
    }
    if (!n) errors.push(`IO_LOC "${p}" ${a.loc},${a.pairLoc}: ${p} is no differential buffer's P port, so ${a.pairLoc} is no port's pin`);
    else if (out[n]?.loc && out[n].loc !== a.pairLoc) errors.push(`IO_LOC "${p}" ${a.loc},${a.pairLoc}: its N port ${n} has IO_LOC ${out[n].loc}, not ${a.pairLoc}`);
    else {
      // (nextpnr reads "62,61" as another pin: its P port at the first, its N port at the second, each an IO_LOC of its own)
      const { pairLoc, ...rest } = a;
      out[p] = rest;
      out[n] = { ...out[n], loc: pairLoc };
    }
  }
  return { assignments: out, errors };
}

function mountGowin(ctx) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  // (a clock by its port, whatever the net past its input buffer is called: a bus's bit's ck_IBUF_I_1_O, an alias's, #9929)
  let ports = null;
  const clockName = n => {
    ports ||= clockPortsOf(netlistText() ?? io.read(`open/${top}.json`) ?? '{}', top, { type: 'IBUF', i: 'I', o: 'O' });   // (the timing step alone: the earlier run's)
    return ports.get(n) ?? bufferedName(n);
  };
  const timing = mountNextpnrTiming(ctx, { tool: 'nextpnr-himbaechel-gowin', clockName });
  const tool = () => {
    if (!io.nextpnr?.gowin) throw new StepError('nextpnr-himbaechel-gowin is not in this installation (io.nextpnr.gowin)', [], 'Install it: npm install @yowasp/nextpnr-himbaechel-gowin');
    return io.nextpnr.gowin;
  };

  // one placement and routing: { out, lines, clocks }
  async function placeRoute(nextpnr, args, files) {
    let out, lines = [];
    try {
      out = await nextpnr.run(args, files, l => lines.push(l));
    } catch (e) {
      // (a clock slower than its constraint, #2300: placed and routed again, allowed to fail, its timing reported; not at once,
      // which would change every routed design, the examples' references, by its setting)
      const slow = lines.some(l => /^ERROR: Max frequency for clock .* \(FAIL at /.test(l));
      if (!slow) throw new StepError(`nextpnr-himbaechel-gowin failed: ${e.message}`, lines.filter(l => /^ERROR:/.test(l)), '');
      lines = [];
      try {
        out = await nextpnr.run([...args, '--timing-allow-fail'], files, l => lines.push(l));
      } catch (e2) {
        throw new StepError(`nextpnr-himbaechel-gowin failed: ${e2.message}`, lines.filter(l => /^ERROR:/.test(l)), '');
      }
    }
    return { out, lines, clocks: gowinFmax(JSON.parse(text(out['report.json'])), lines, clockName) };
  }

  async function runPar() {
    const dev = gowinDevice(spec);
    if (!dev) throw new StepError(`${spec.device}-${spec.pkg}${spec.speed || ''}: not a Gowin device of nextpnr-himbaechel-gowin here (${Object.keys(GOWIN_DEVICES).join(', ')})`, [], '');
    const t = now();
    const checks = gowinChecks(netlistText(), top);
    if (checks.errors.length) throw new StepError(checks.errors.join('; '), [], 'Divide the clock with a CLKDIV, or a PLL\'s output; for a bidirectional LVDS pair, an ELVDS_IOBUF on an emulated pair.');
    for (const w of checks.warnings) log(`WARNING:Place - ${w}`);
    const bits = portBits(netlistText(), top);
    const read = constraints(), each = read && bitConstraints(read, bits, io.ucfName || 'the CST'), named = each && each.model;
    for (const w of each?.warnings || []) log(`WARNING:Place - ${w}`);
    const paired = named && gowinPairs(netlistText(), top, named.assignments || {});
    if (paired?.errors.length) throw new StepError(paired.errors.join('; '), [], 'Give the differential buffer\'s N port the pair\'s second pin.');
    const cst = named && { ...named, assignments: paired.assignments };
    const pins = cst?.assignments || {};
    const free = bits.map(b => b.name).filter(p => !pins[p]?.loc);
    if (free.length) {
      throw new StepError(`${free.length} port(s) with no pin (IO_LOC in the CST): ${free.slice(0, 12).join(', ')}${free.length > 12 ? ', …' : ''}: nextpnr-himbaechel-gowin places no port without one`, [],
        'Assign them in I/O Pin Planning.');
    }
    // the clocks at their own frequencies (#3488): the CST's, past their buffers (#9929), the rPLLs' and the oscillators' (an SDC); a clock the SDC does not name,
    // nextpnr's --freq (the fastest of the CST's clocks, as before: the routed designs unchanged) or its 12 MHz, reported with no constraint
    const asked = portClocks(cst?.clocks || [], bits, io.ucfName || 'the CST');
    for (const w of asked.warnings) log(`WARNING:Place - ${w}`);
    const sdc = gowinClocks(netlistText(), top, dev.family, asked.clocks);
    const mhz = Math.max(0, ...asked.clocks.map(c => 1000 / c.period));
    const args = seed => ['--device', dev.device, '--vopt', `family=${dev.family}`, ...(dev.vopts || []).flatMap(v => ['--vopt', v]), '--vopt', 'cst=design.cst', '--json', 'netlist.json', '--write', 'routed.json',
      '--report', 'report.json', '--seed', String(seed), ...(mhz ? ['--freq', String(+mhz.toFixed(6))] : []),
      ...(sdc.sdc ? ['--sdc', 'design.sdc'] : [])];
    const nextpnr = tool(), netlist = [gowinMixedWidths, gowinDualPortRegisters, gowinBlockSelects, gowinReadEnables, gowinUnusedAddresses, gowinWriteData, gowinTimedLuts].reduce((t, fix) => fix(t, dev.family, StepError), netlistText());
    const files = { 'netlist.json': netlist, 'design.cst': CST.write(cst), ...(sdc.sdc && { 'design.sdc': sdc.sdc }) };
    // (Optimization Speed: several seeds, the fastest routed one kept, #9536; Maximum: up to 40, #9522; else one)
    const { run: { out, lines, clocks: fmax }, seed, seeds } = await bestOfSeeds({
      first: spec.seed || 1, ...seedPlan(spec, netlistCells(netlistText(), top)), now, tool: 'nextpnr-himbaechel-gowin', top, log,
      attempt: async n => placeRoute(nextpnr, args(n), files),
    });
    for (const l of lines.filter(l => /^Warning:/.test(l))) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    const r = JSON.parse(text(out['report.json']));
    routed = gowinCarryIns(text(out['routed.json']));
    report.files.routed = io.write('open/routed.json', routed);
    const items = gowinPlaced(r).map(([name, u]) => ctx.util(name, u.used, u.available));
    report.map = { utilization: items, warnings: 0, errors: 0 };
    log('Device utilization (nextpnr-himbaechel-gowin):');
    for (const i of items) log(`  ${i.name}: ${i.used} out of ${i.total} ${i.percent}%`);
    for (const f of fmax) log(`Clock ${f.clock}: ${f.achieved} MHz (${f.constraint == null ? 'no constraint' : `${f.achieved >= f.constraint ? 'met' : 'NOT met'}, ${f.constraint} MHz asked`})`);
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', ...(seeds && { seed, seeds }), fmax, constraintsMet: fmax.every(f => f.constraint == null || f.achieved >= f.constraint) };
    timing.record(r, fmax, seeds);
    // (nextpnr's routed design: the Post-Place & Route model's, #4362)
    ctx.setRouted?.(routed);
    log(`Placed and routed by nextpnr-himbaechel-gowin in ${ms(t)}: ${report.files.routed}`);
  }

  // gowin_pack (Silinx's port) on the routed design, this run's or an earlier one's
  async function runBitgen() {
    const dev = gowinDevice(spec);
    if (!dev) throw new StepError(`${spec.device}-${spec.pkg}${spec.speed || ''}: not a Gowin device of nextpnr-himbaechel-gowin here (${Object.keys(GOWIN_DEVICES).join(', ')})`, [], '');
    // (an earlier run's, of a Silinx before #11824 maybe)
    if (routed == null) routed = io.read('open/routed.json');
    if (routed != null) routed = gowinCarryIns(text(routed));
    if (routed == null) throw new StepError('no routed design: run Place & Route first', [], '');
    const t = now();
    let fs;
    try { fs = await tool().pack(routed, dev.family, dev.pack); } catch (e) { throw new StepError(`gowin_pack failed: ${e.message}`, [], ''); }
    const bytes = new TextEncoder().encode(fs);
    report.bit = { path: io.write(`${top}.fs`, bytes), size: bytes.length };
    log(`Bitstream: build/${top}.fs (${bytes.length} bytes, gowin_pack in ${ms(t)})`);
  }

  let routed = null;
  return { steps: { translate: ctx.readNetlist, par: runPar, trce: timing.runTiming, bitgen: runBitgen }, placeRouteNetlist: otherNetlist(mountGowin, ctx) };
}

export const GOWIN = {
  id: 'gowin', mount: mountGowin, steps: GOWIN_STEPS, constraints: CST,
  // (the GW5A's cells: synth_gowin's family gw5a, with no distributed RAM, as Apicula's examples synthesize it; the GW1NZ-1's, #6984:
  // no DSP, the multipliers in the logic). -nowidelut (#9541): wide functions in LUT4s, not on the MUX2_LUT5 to LUT8, which made the
  // examples' circuits larger and slower (without them, 23 % faster on average on the Tang Nano 9K)
  synth: scriptSynthesis({ script: (top, { device } = {}) => `synth_gowin${/^gw5a/i.test(device ?? '') ? ' -family gw5a -nolutram' : /^gw1nz/i.test(device ?? '') ? ' -nodsp' : ''} -nowidelut -top ${top}`, utilization: gowinUtilization, pads: PAD_CELLS.gowin }),
  synthName: (id, resource) => resource?.report || NAMES[id] || id,
  // (a memory's ram_style "distributed": none on the GW5A, #7065)
  lutram: device => !/^gw5a/i.test(device ?? ''),
};

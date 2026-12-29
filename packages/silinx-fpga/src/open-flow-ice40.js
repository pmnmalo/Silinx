// Silinx toolchain - the iCE40's back end (#2295), a family of open-flow-backends.js's: Yosys's synth_ice40, nextpnr-ice40's
// place and route into the IceStorm text bitstream (open/routed.asc), icepack's bitstream (<top>.bin); the constraints are
// PCF (pcf.js). nextpnr and icepack come through io.nextpnr.ice40 { run(args, files, onLine) -> files, pack(asc) -> bytes }
// (nextpnr-ice40-io.js: YoWASP's package, @yowasp/nextpnr-ice40).
import { scriptSynthesis } from './synth-script.js';
import { PAD_CELLS } from './pad-cells.js';
import { PCF } from './pcf.js';
import { portBits, padsOfNoPort, nextpnrNames } from './nextpnr-ports.js';
import { mountNextpnrTiming, nextpnrClocks, clockLine, clocksMet } from './nextpnr-timing.js';
import { otherNetlist } from './nextpnr-netlist.js';
import { bestOfSeeds, netlistCells, seedPlan } from './nextpnr-seeds.js';
import { ICE40_PARTS, ICE40_STEPS } from './open-flow-steps.js';
export { ICE40_PARTS, ICE40_STEPS };

// the synthesis's resources, from synth_ice40's cells
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const ice40Utilization = counts => ({
  luts: sum(counts, /^SB_LUT4$/), flipFlops: sum(counts, /^SB_DFF/), latches: 0, ios: sum(counts, /^SB_IO/), carry: sum(counts, /^SB_CARRY$/),
  blockRam: sum(counts, /^SB_RAM40_4K/), multipliers: sum(counts, /^SB_MAC16$/), clockBuffers: sum(counts, /^SB_GB/), dcms: sum(counts, /^SB_PLL40/),
  cells: sum(counts, /./),
});
const NAMES = { luts: 'Number of LUT4s', ffs: 'Number of flip-flops', ramb16: 'Number of RAM4Ks', mult18x18: 'Number of DSPs', bufgmux: 'Number of global buffers', dcm: 'Number of PLLs', iob: 'Number of IOs' };

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// a clock as the report names its net: clk$SB_IO_IN_$glb_clk (an input's, on a global buffer) -> clk
const clockName = n => n.replace(/(\$SB_IO_IN)?(_\$glb_clk|\$glb_clk)?$/, '');

function mountIce40(ctx) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  const part = String(spec.device || '').toLowerCase().replace(/^ice40/, '');
  const timing = mountNextpnrTiming(ctx, { tool: 'nextpnr-ice40', clockName });
  let asc = null;
  const ascOrEarlier = () => {
    if (asc == null) asc = io.read('open/routed.asc');
    if (asc == null) throw new StepError('no routed design: run Place & Route first', [], '');
    return asc;
  };
  const tool = () => {
    if (!io.nextpnr?.ice40) throw new StepError('nextpnr-ice40 is not in this installation (io.nextpnr.ice40)', [], 'Install it: npm install @yowasp/nextpnr-ice40');
    return io.nextpnr.ice40;
  };

  async function runPar() {
    if (!ICE40_PARTS.includes(part)) throw new StepError(`${spec.device}: not an iCE40 part of nextpnr-ice40 (ice40${ICE40_PARTS.join(', ice40')})`, [], '');
    const t = now();
    const bits = portBits(netlistText(), top);
    const lost = padsOfNoPort(netlistText(), top);
    if (lost) throw new StepError(lost, [], '');
    const read = constraints(), pcf = read && nextpnrNames(read, bits);
    const pins = pcf?.assignments || {};
    const free = bits.map(b => b.name).filter(p => !pins[p]?.loc);
    for (const p of free) log(`WARNING:Place - the port ${p} has no pin (set_io in the PCF): nextpnr places it anywhere.`);
    const args = seed => [`--${part}`, ...(spec.pkg ? ['--package', spec.pkg] : []), '--json', 'netlist.json', '--asc', 'routed.asc', '--write', 'routed.json', '--report', 'report.json',
      '--seed', String(seed), '--timing-allow-fail', ...(pcf ? ['--pcf', 'design.pcf'] : []), ...(free.length ? ['--pcf-allow-unconstrained'] : [])];
    const nextpnr = tool(), files = { 'netlist.json': netlistText(), ...(pcf && { 'design.pcf': PCF.write(pcf) }) };
    // (Optimization Speed: several seeds, the fastest routed one kept, #9536; Maximum: up to 40, #9522; else one)
    const { run: { out, lines, clocks: fmax }, seed, seeds } = await bestOfSeeds({
      first: spec.seed || 1, ...seedPlan(spec, netlistCells(netlistText(), top)), now, tool: 'nextpnr-ice40', top, log,
      async attempt(n) {
        const lines = [];
        let out;
        try {
          out = await nextpnr.run(args(n), files, l => lines.push(l));
        } catch (e) {
          throw new StepError(`nextpnr-ice40 failed: ${e.message}`, lines.filter(l => /^ERROR:/.test(l)), '');
        }
        return { out, lines, clocks: nextpnrClocks(JSON.parse(text(out['report.json'])), lines, clockName) };
      },
    });
    for (const l of lines.filter(l => /^Warning:/.test(l))) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    const r = JSON.parse(text(out['report.json']));
    asc = text(out['routed.asc']);
    report.files.routed = io.write('open/routed.asc', asc);
    // (nextpnr's routed design, its JSON: the Post-Place & Route model's, #2299)
    ctx.setRouted?.(text(out['routed.json']));
    io.write('open/routed.json', text(out['routed.json']));
    const items = Object.entries(r.utilization || {}).filter(([, u]) => u.used).map(([name, u]) => ctx.util(name, u.used, u.available));
    report.map = { utilization: items, warnings: 0, errors: 0 };
    log('Device utilization (nextpnr-ice40):');
    for (const i of items) log(`  ${i.name}: ${i.used} out of ${i.total} ${i.percent}%`);
    for (const f of fmax) log(clockLine(f));
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', ...(seeds && { seed, seeds }), fmax, constraintsMet: clocksMet(fmax) };
    timing.record(r, fmax, seeds);
    log(`Placed and routed by nextpnr-ice40 in ${ms(t)}: ${report.files.routed}`);
  }

  async function runBitgen() {
    const bytes = await tool().pack(ascOrEarlier());
    report.bit = { path: io.write(`${top}.bin`, bytes), size: bytes.length };
    log(`Bitstream: build/${top}.bin (${bytes.length} bytes, icepack)`);
  }

  return { steps: { translate: ctx.readNetlist, par: runPar, trce: timing.runTiming, bitgen: runBitgen }, placeRouteNetlist: otherNetlist(mountIce40, ctx) };
}

export const ICE40 = {
  id: 'ice40', mount: mountIce40, steps: ICE40_STEPS, constraints: PCF,
  synth: scriptSynthesis({ script: top => `synth_ice40 -top ${top}`, utilization: ice40Utilization, pads: PAD_CELLS.ice40, offBuffers: true }),
  synthName: (id, resource) => resource?.report || NAMES[id] || id,
};

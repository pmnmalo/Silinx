// Silinx toolchain - the Spartan-6's Place & Route by nextpnr (#2138; the plan: #2131), the one engine since Silinx's
// own router was removed (#2824). Silinx's Map stays (open-flow-s6.js: the netlist packed into sites); nextpnr-himbaechel with the spartan6
// micro-architecture (the fork pmnmalo/nextpnr-spartan, its WebAssembly package through io.nextpnr.spartan6) places those sites,
// and, the placed design written with its constants' sources (fpga/s6/xdl.js), routes it. Silinx's own placer is removed
// (#4776): with Silinx's Map nextpnr places every site but the pads, the global buffers and the BSCANs, which Silinx's
// rules fix (fpga/s6/fixed-sites.js); with nextpnr's Map it places them all.
import { parseXdl, writeXdl } from './xdl.js';
import { loadChipdb } from './nextpnr-io.js';
import { bankError, iosWithoutBits, refuseWithoutBits } from './open-flow-nextpnr.js';
import { bankMixes } from './fpga/device-sites.js';
import { s6Sites } from './fpga/s6/sites.js';
import { fixedSitesS6, sidePadsS6 } from './fpga/s6/fixed-sites.js';
import { placedXdlS6 } from './fpga/s6/xdl.js';
import { checkRoutingS6 } from './fpga/s6/route-check.js';
import { analyzeTimingS6 } from './fpga/s6/timing.js';
import { fasterPinsS6 } from './fpga/s6/faster-pins.js';
import { knownPipS6 } from './fpga/s6/bitgen.js';
import { padFeatsS6 } from './fpga/s6/pad-drives.js';
import { placementOf, routedDesignS6, siteNetlist } from './fpga/s6/nextpnr.js';
import { packInput, samePacking } from './fpga/s6/nextpnr-pack.js';
import { f7LoopS6 } from './fpga/s6/f7-loops.js';
import { memEdgesMixed } from './fpga/s6/pack.js';
import { clockPadsS6, clockRouteReason } from './fpga/s6/clock-lines.js';

const PLACE_SEEDS = 3;
// nextpnr's router goes round for ever where two nets need the same wire and neither has another (#10423): stopped after
// so many rounds (the examples' longest routing takes 17), counted rather than timed, so it is the same on every machine
export const ROUTE_ROUNDS = 300;
const ROUNDS_HINT = 'Another netlist is placed and routed another way: change the synthesis\'s Optimization Goal or Effort, move some of'
  + ' its ports to other pins, or make the design smaller.';
/** The onLine of a routing run: the line given to `each`; throws once the router has gone round ROUTE_ROUNDS times (once: the
 *  run's last lines may still come). */
export function routeRounds(each) {
  let stopped = false;
  return l => {
    each(l);
    const m = /^Info:\s+iter=(\d+) .*\boverused=(\d+)/.exec(l);
    if (stopped || !m || Number(m[1]) < ROUTE_ROUNDS || m[2] === '0') return;
    stopped = true;
    throw Object.assign(new Error(`${m[2]} wire${m[2] === '1' ? ' is' : 's are'} still taken by more than one net after ${ROUTE_ROUNDS} rounds of the router`), { hint: ROUNDS_HINT });
  };
}
// a routed design's minimum period by Silinx's timing model (ns; 0: no clocked paths)
const periodOf = (routed, device) => analyzeTimingS6(parseXdl(writeXdl(routed)), device).clocks.reduce((a, c) => Math.max(a, c.period), 0);

/** runPar of the Spartan-6 by nextpnr. ctx: mountS6Steps's, and its state() ({ packed, phys, sites }) after Map. */
export function mountNextpnrS6(ctx) {
  const { io, spec, log, report, now, ms, netlist, netlistText, constraints, StepError, setRouted, state } = ctx;
  const part = `${spec.device}${spec.pkg}`;

  // one run of nextpnr: { json, lines } (its problems: StepError, with nextpnr's ERROR lines, e.nextpnr)
  async function run(what, args, input, db) {
    const lines = [];
    const errors = () => lines.filter(l => /^ERROR:/.test(l)).slice(0, 20);
    let files;
    try {
      files = await io.nextpnr.spartan6.run(['--device', part, '--chipdb', 'chipdb.bin', '--json', 'design.json', '--write', 'out.json', ...args],
        { 'design.json': JSON.stringify(input), 'chipdb.bin': db }, routeRounds(l => lines.push(l)));
    } catch (e) {
      // (a WebAssembly exception has no message: nextpnr's own ERROR lines say why)
      throw Object.assign(new StepError(`nextpnr's ${what} failed: ${e?.message ?? 'it stopped on an error'}`, errors(), e?.hint), { nextpnr: true });
    }
    const out = files?.['out.json'];
    if (!out) throw Object.assign(new StepError(`nextpnr's ${what} wrote no design`, errors()), { nextpnr: true });
    return { json: JSON.parse(typeof out === 'string' ? out : new TextDecoder().decode(out)), lines };
  }

  // a routing with its critical connections on their LUTs' faster pins (#10332), by the switches whose bits are known
  function onFasterPins(routed, device) {
    const t = now(), db = io.bitDb?.(), none = { design: routed, moved: 0 };
    return { ...(db ? fasterPinsS6(routed, device, { allow: knownPipS6(device, db) }) : none), took: ms(t) };
  }

  async function runPar() {
    const device = io.device(), { packed } = state(), sites = state().sites || s6Sites(device), nl = netlist();
    let phys;
    try { phys = sidePadsS6(state().phys, sites); } catch (e) { throw new StepError(`placement failed: ${e.message}`, [], 'Give it a LOC on a pad of those banks, or a smaller DRIVE, in the constraints (UCF).'); }
    // (#10865) an I/O the bitstream cannot be made of: said by its port before the placement, as the Spartan-3E's (#9718)
    const ios = phys.insts.filter(inst => inst.kind === 'iob').map(({ port, loc, dir, cons = {} }) => ({
      name: port, loc, iostandard: cons.iostandard, mode: { in: 'I', out: 'O' }[dir] ?? 'IO', ...(cons.drive ? { drive: String(cons.drive) } : {}) }));
    refuseWithoutBits(iosWithoutBits(ios, [], padFeatsS6(sites.pads)), { spec, log, StepError });
    if (!io.nextpnr?.spartan6) throw new StepError('the nextpnr engine is not available here (io.nextpnr)');
    const t = now();
    const db = await loadChipdb(io.nextpnr.spartan6, part, log, StepError);
    // nextpnr's Map (#3138, the default since #3140): it packs Yosys's netlist into the sites of Silinx's Map and places
    // them, its pads and clocks by its own rules (#3135, #3136); with spec.s6Map 'silinx' it places the sites of Silinx's
    // Map, the pads, the global buffers and the BSCANs fixed by Silinx's rules (#4776, fixedSitesS6: the ports without a
    // LOC too, on bonded pads, #4950), the rest (the block RAMs and DSP48A1s, #3137) as with its own Map
    // (nextpnr's packer puts in one slice two RAMs that only their clock's edge tells apart, and a flip-flop's data on the
    // bypass input that a carry stage's constant needs; and it times an F7 multiplexer from its whole slice, a loop to it when
    // the output comes back to the slice, #11906: Silinx's Map then, #9905, #11904)
    const byPacker = spec.s6Map !== 'silinx' && !memEdgesMixed(packed) && !packed.held && !f7LoopS6(nl, packed);
    let fixed = new Map();
    if (!byPacker) {
      let r;
      try { r = fixedSitesS6(phys, sites); } catch (e) { throw new StepError(`placement failed: ${e.message}`, [], e.hint); }
      fixed = r.fixed;
      for (const w of r.warnings) log(`WARNING:Place - ${w}`);
    }
    // (an I/O buffer on a pad with no dedicated path to a global buffer: GENERAL_OK, spartan6.cc's)
    const generalOkOf = site => new Set(phys.insts.filter((inst, i) => inst.kind === 'iob' && site[i] && !sites.pads.get(site[i])?.bufg.length).map(i => i.name));
    const generalOk = generalOkOf(phys.insts.map(inst => fixed.get(inst.name)));
    const chains = phys.chains.filter(c => c.length > 1).map(c => c.map(i => phys.insts[i].name));
    let mhz = null;
    try { const c = constraints()?.clocks || []; if (c.length) mhz = 1000 / Math.min(...c.map(x => x.period)); } catch { /* translate's */ }
    const freq = [...(mhz ? ['--freq', mhz.toFixed(3)] : []), '--timing-allow-fail'];
    const unplaced = placedXdlS6(nl, packed, phys, { site: [], tile: [], pos: [] }, { part: spec.part, name: spec.top });
    // (a clock input without a LOC: on a clock pad whose line reaches the device, not nextpnr's first, #9905; where
    // Silinx's rules find no pads, nextpnr says so itself)
    const clockPads = () => { try { return clockPadsS6(phys, fixedSitesS6(phys, sites).fixed); } catch { return new Map(); } };
    // 1. the placements and their routings, of the placed design with its constants' sources. The seeds differ by up
    // to 20 %, and nextpnr's estimates do not rank them: PLACE_SEEDS of them, the one Silinx's timing model finds fastest.
    const netlistIn = byPacker ? packInput(netlistText(), phys, device, clockPads()) : siteNetlist(unplaced, { top: spec.top, fixed, chains, generalOk, device });
    // (a seed nextpnr cannot route, #2131: the next one; the step fails only when none routes)
    let best = null, failed = null;
    const seedOf = async seed => {
      const placedRun = await run(byPacker ? 'packing' : 'placement', ['--no-route', '--seed', seed, ...freq], netlistIn, db);
      // (nextpnr's sites are those of Silinx's Map, whose settings xdl.js writes: a difference is the packer's error)
      const differ = byPacker ? samePacking(placedRun.json, phys) : [];
      if (differ.length) throw new StepError(`nextpnr's packing differs from Silinx's Map in ${differ.length} site(s)`, differ.slice(0, 20));
      let placement, placed;
      try {
        placement = placementOf(placedRun.json, phys, device);
        placed = placedXdlS6(nl, packed, phys, placement, { part: spec.part, name: spec.top, device });
      } catch (e) { throw new StepError(`nextpnr's placement cannot be read: ${e.message}`); }
      const routedRun = await run('routing', ['--no-place', '--seed', seed, ...freq], siteNetlist(placed, { top: spec.top, generalOk: generalOkOf(placement.site), chains: [], device }), db)
        .catch(e => { throw Object.assign(e, { clock: clockRouteReason(placed, sites, e.list?.[0] ?? e.message) }); });
      let routed;
      try { routed = routedDesignS6(routedRun.json, placed, device); } catch (e) { throw new StepError(`nextpnr's routed design cannot be read: ${e.message}`); }
      const faster = onFasterPins(routed, device);
      return { period: periodOf(routed, device), kept: periodOf(faster.design, device), faster, placed, placement, routed: faster.design, lines: [...placedRun.lines, ...routedRun.lines] };
    };
    for (let k = 0; k < PLACE_SEEDS; k++) {
      const seed = String((spec.seed || 1) + k);
      let r;
      try { r = await seedOf(seed); } catch (e) {
        if (!e.nextpnr) throw e;
        // (a clock no placement routes: the reason at once, #9905)
        if (e.clock?.final) throw new StepError(e.clock.reason, e.list, e.clock.hint);
        // (a bank at two VCCO, the same with every seed: nextpnr names the second I/O it meets, not the one with no standard, #10539)
        const mixes = /whose other I\/Os need VCCO/.test([e.message, ...e.list].join('\n')) ? bankMixes(ios.filter(x => sites.pads.has(x.loc)).map(x => ({ name: x.name, pad: x.loc, bank: sites.pads.get(x.loc).bank, std: x.iostandard }))) : [];
        if (mixes.length) throw bankError(mixes, StepError);
        failed ||= e;
        const why = e.list[0]?.replace(/^ERROR:\s*/, '').replace(/\.$/, '');   // (unless the message says it, #4260)
        log(`nextpnr, seed ${seed}: ${e.message}${why && !e.message.includes(why) ? ` (${why})` : ''}.`);
        continue;
      }
      log(`nextpnr, seed ${seed}: ${r.period ? `minimum period ${r.period.toFixed(3)} ns` : 'no clocked paths'}.`);
      if (!best || r.kept < best.kept) best = r;   // (the fastest after its critical connections were routed again)
    }
    if (!best) throw failed.clock ? new StepError(`${failed.message.replace(/\.$/, '')}: ${failed.clock.reason}`, failed.list, failed.clock.hint) : failed;
    // (the kept seed's warnings; a clock's frequency: the timing step's)
    for (const l of best.lines) if (/^Warning:/.test(l) && !/Max frequency/.test(l)) log(`WARNING:nextpnr - ${l.replace(/^Warning:\s*/, '')}`);
    const { placed, placement, routed, faster } = best, worst = periods => Math.max(...periods.values()).toFixed(3);
    if (faster.moved) log(`Critical connections routed again on faster LUT pins: ${faster.moved}, ${faster.pins} of them on another pin; minimum period ${worst(faster.before)} -> ${worst(faster.after)} ns, in ${faster.took}.`);
    report.files.placed = io.write('open/placed.xdl', writeXdl(placed));
    log(`${byPacker ? 'Packed and placed' : 'Placed'} ${placement.site.length} sites by nextpnr in ${ms(t)}: ${report.files.placed}`);
    const text = writeXdl(routed);
    report.files.routed = io.write('open/routed.xdl', text);
    const check = checkRoutingS6(parseXdl(text), device);
    if (!check.ok) throw new StepError('the routing check failed', check.problems.slice(0, 50));
    setRouted(text);
    const pips = routed.nets.reduce((n, x) => n + x.pips.length, 0);
    report.par = { routed: true, unroutedSignals: 0, nets: routed.nets.length, pips, iterations: null, done: true, engine: 'nextpnr' };
    log(`Routed ${routed.nets.length} nets (${pips} PIPs) by nextpnr: ${report.files.routed}`);
    log('All signals are completely routed.');
  }

  return { runPar };
}

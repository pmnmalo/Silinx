// The routed delay of the open synthesis's connections, against what the netlist says of them (#6682, #6793): every
// HDL example on the Basys2-250 and the Nexys2-1200 at Optimization Fast and Speed, through the application's flow
// (synthesis, nextpnr's placement and routing), then each connection of the netlist with its driver's kind, its fan-out,
// its load's kind, whether nextpnr put its two cells in one slice, its routed delay and criticality (Silinx's static
// timing, fpga/timing.js analyzeTiming), and its delay in the estimate (path-delays.js):
//   node research/synth-quality/net-delay.mjs <work folder> [--examples a,b] [--targets basys2-250,nexys2-1200] [--goals fast,speed]
// The flows are cached in the work folder (a design built once); the connections go to <work folder>/conns.jsonl and a
// table of their means by driver, fan-out and load to the standard output, then the estimate (criticalDelay) against each
// flow's routed period and, for each design and board, its ranking of Speed's netlist against Fast's.
import fs from 'node:fs';
import path from 'node:path';
import { HDL_EXAMPLES, exampleProject, silinxFlow, targetName } from '../../test/examples-lib.mjs';
import { GOAL_IMPL } from '../../packages/silinx-fpga/src/synth-open.js';
import { parseXdl } from '../../packages/silinx-fpga/src/xdl.js';
import { analyzeTiming } from '../../packages/silinx-fpga/src/fpga/timing.js';
import { criticalDelay } from '../../packages/silinx-fpga/src/synth-open-path.js';
import { loadDeviceCache } from '../../packages/silinx-fpga/src/fpga/device-node.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const work = path.resolve(args[0] || '.cache/net-delay');
const examples = opt('--examples', HDL_EXAMPLES.join(',')).split(',');
const targets = opt('--targets', 'basys2-250,nexys2-1200').split(',').map(t => { const [board, variant] = t.split('-'); return { board, variant }; });
const goals = opt('--goals', 'fast,speed').split(',');
fs.mkdirSync(work, { recursive: true });

// (XDL's names: Yosys's with ':' as '_')
const norm = s => String(s).replace(/:/g, '_');
const kindOf = t => (/^(FD|LD)/.test(t) ? 'ff' : /^(LUT\d|INV|BUF)$/.test(t) ? 'lut' : /^MUXF/.test(t) ? 'muxf' : /^(MUXCY|XORCY)$/.test(t) ? 'carry' : /^RAM\d+X/.test(t) ? 'lutram' : /^SRL/.test(t) ? 'srl' : /^(IBUF|OBUF|BUFG)/.test(t) ? 'io' : 'other');

/** The connections of one routed design: [{ drv, fo, load, pin, same, delay, crit }]. */
function connections(netlistJson, top, xdlText, device) {
  const mod = JSON.parse(netlistJson).modules[top];
  const cells = Object.entries(mod.cells);
  const driver = new Map(), loads = new Map(), netName = new Map();
  for (const [n, c] of cells) for (const [p, bits] of Object.entries(c.connections)) for (const b of bits) if (typeof b === 'number') {
    if (c.port_directions[p] === 'output') driver.set(b, { name: norm(n), cell: c });
    else loads.set(b, (loads.get(b) || 0) + 1);
  }
  // (a bus's bit as XDL names it: name[i], from its offset)
  for (const [n, nn] of Object.entries(mod.netnames || {})) {
    nn.bits.forEach((b, i) => {
      if (typeof b !== 'number') return;
      const k = norm(nn.bits.length > 1 ? `${n}[${(nn.offset || 0) + i}]` : n);
      if (!netName.has(k)) netName.set(k, b);
      if (nn.bits.length === 1 && !netName.has(norm(`${n}[${nn.offset || 0}]`))) netName.set(norm(`${n}[${nn.offset || 0}]`), b);
    });
  }
  const design = parseXdl(xdlText);
  const sta = analyzeTiming(design, device);
  const out = [];
  for (const c of sta.conns) {
    const [toInst, toPin] = [c.to.slice(0, c.to.lastIndexOf('.')), c.to.slice(c.to.lastIndexOf('.') + 1)];
    const [fromInst] = [c.from.slice(0, c.from.lastIndexOf('.'))];
    const bit = netName.get(norm(c.net));
    const d = bit === undefined ? null : driver.get(bit);
    const load = /^[FG][1-4]$/.test(toPin) ? 'lut' : /^(BX|BY)$/.test(toPin) ? 'bxy' : /^(CE|SR)$/.test(toPin) ? 'ctrl' : /^(I|O|T)/.test(toPin) ? 'io' : 'other';
    out.push({ drv: d ? kindOf(d.cell.type) : 'unknown', fo: bit === undefined ? null : loads.get(bit) || 0, load, pin: toPin, same: fromInst === toInst,
      delay: +c.delay.toFixed(3), crit: +(c.crit ?? 0).toFixed(3) });
  }
  return out;
}

const rows = [], flows = new Map();   // (flows: goal/design-target -> { est, routed })
for (const goal of goals) for (const t of targets) for (const name of examples) {
  const dir = path.join(work, goal, `${name}-${targetName(t)}`);
  const open = path.join(dir, 'build', 'open');
  if (!fs.existsSync(path.join(open, 'routed.xdl'))) {
    const { dir: d, project } = exampleProject(name, t, path.join(work, goal));
    project.impl = { ...(project.impl || {}), ...GOAL_IMPL[goal] };
    fs.writeFileSync(path.join(d, 'silinx.json'), `${JSON.stringify(project, null, 2)}\n`);
    const job = await silinxFlow(d, project, ['synth', 'translate', 'map', 'par']);
    if (!fs.existsSync(path.join(open, 'routed.xdl'))) { console.error(`${goal} ${name} ${targetName(t)}: ${job.status}, no routed design`); continue; }
  }
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const device = loadDeviceCache(`${project.device.part}${project.device.package}${project.device.speed}`);
  const conns = connections(fs.readFileSync(path.join(open, `${project.top}.json`), 'utf8'), project.top, fs.readFileSync(path.join(open, 'routed.xdl'), 'utf8'), device);
  for (const c of conns) rows.push({ goal, design: name, target: targetName(t), ...c });
  const routed = Math.max(0, ...JSON.parse(fs.readFileSync(path.join(open, 'paths.json'), 'utf8')).paths.map(x => x.period || 0));
  const netlist = fs.readFileSync(path.join(open, `${project.top}.json`), 'utf8');
  if (routed > 0) flows.set(`${goal}/${name}-${targetName(t)}`, { est: criticalDelay(netlist, project.top), routed, netlist });
  console.error(`${goal} ${name} ${targetName(t)}: ${conns.length} connections`);
}
fs.writeFileSync(path.join(work, 'conns.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n');

// the table: by driver, load and fan-out; all connections and the critical ones (crit >= 0.9)
const bucket = fo => (fo == null ? '?' : fo <= 1 ? '1' : fo <= 4 ? '2-4' : fo <= 16 ? '5-16' : '17+');
const groups = new Map();
for (const r of rows) {
  const k = `${r.drv.padEnd(7)} -> ${r.load.padEnd(5)} fo ${bucket(r.fo).padEnd(4)}`;
  const g = groups.get(k) || { n: 0, sum: 0, same: 0, sameSum: 0, cn: 0, csum: 0, csame: 0 };
  g.n++; g.sum += r.delay; if (r.same) { g.same++; g.sameSum += r.delay; }
  if (r.crit >= 0.9) { g.cn++; g.csum += r.delay; if (r.same) g.csame++; }
  groups.set(k, g);
}
console.log('connection                   n     mean   same%  same-mean  | critical: n   mean   same%');
for (const [k, g] of [...groups].sort()) {
  if (g.n < 20) continue;
  const f = (x, w = 6) => x.toFixed(3).padStart(w);
  console.log(`${k} ${String(g.n).padStart(6)} ${f(g.sum / g.n)} ${f(100 * g.same / g.n, 6)} ${g.same ? f(g.sameSum / g.same, 9) : '        -'}  | ${String(g.cn).padStart(6)} ${g.cn ? f(g.csum / g.cn) : '     -'} ${g.cn ? f(100 * g.csame / g.cn, 6) : '     -'}`);
}

// the estimate against the routed period, each flow; and Speed's netlist against Fast's (same design and board, the netlists
// different): the ranking right when both say the same (or the routed periods within 1 %), the error of the ratio
const pct = x => `${(100 * x).toFixed(1)} %`;
const stats = xs => { const m = xs.reduce((a, x) => a + x, 0) / xs.length; return [m, Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length)]; };
const [m, sd] = stats([...flows.values()].map(f => f.est / f.routed - 1));
console.log(`\nthe estimate against the routed period, ${flows.size} flows: mean ${pct(m)}, sd ${pct(sd)}`);
const pairs = [];
for (const [k, a] of flows) {
  if (!k.startsWith('fast/')) continue;
  const b = flows.get(k.replace(/^fast/, 'speed'));
  if (!b || b.netlist === a.netlist) continue;
  const re = b.est / a.est, rr = b.routed / a.routed;
  pairs.push({ k: k.slice(5), re, rr, right: Math.sign(re - 1) === Math.sign(rr - 1) || Math.abs(rr - 1) < 0.01 });
}
if (pairs.length) {
  const [pm, psd] = stats(pairs.map(x => Math.log(x.re / x.rr)));
  console.log(`Speed's netlist against Fast's, ${pairs.length} pairs: ranking right ${pairs.filter(x => x.right).length}, the ratio's error mean ${pct(pm)}, sd ${pct(psd)}`);
  for (const x of pairs.filter(y => !y.right)) console.log(`  wrong: ${x.k}: estimated ${x.re.toFixed(3)}, routed ${x.rr.toFixed(3)}`);
}

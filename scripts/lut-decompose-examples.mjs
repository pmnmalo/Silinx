#!/usr/bin/env node
// The few-input decomposition (#9250, scripts/lut-decompose.mjs) on Silinx's own examples, in 4-LUTs: what it would be
// worth in the product's synthesis. Each example is synthesised for the iCE40 as Silinx does (Yosys's synth_ice40), its
// logic cut at the registers, the memories and the carry chains (a LUT that reads a carry is placed with it: kept), and
// the groups of small cones between the cuts decomposed, kept where they lose LUTs. The LUTs and the levels of logic
// before and after, the result proved equal by SAT.
//
//   node scripts/lut-decompose-examples.mjs [--examples pong-fpga,…] [--cone 10] [--restarts 8]
//     [--budget seconds (#8180's windows after, 0 none)] [--json file]
import fs from 'node:fs';
import { exampleVerilog } from './exact-place.mjs';
import { lutCount, proveSame } from './exact-resynth.mjs';
import { portfolio } from './lut-decompose.mjs';

const EXAMPLES = ['gates', 'traffic', 'blinky', 'pong', 'stopwatch', 'clock', 'vga', 'isqrt', 'uart', 'micro80', 'lock', 'selftest'].map(x => `${x}-fpga`);

/** The logic of a synth_ice40 netlist (Yosys's JSON module) between its cuts: { net, kept }: a LUT netlist whose inputs
 * are what registers, memories, carries and ports drive and whose outputs are what they read, and the LUTs left out,
 * those that read a carry. */
export function logicBetweenCuts(mod) {
  const cells = Object.values(mod.cells), name = b => `n${b}`;
  const carries = new Set(cells.filter(c => c.type === 'SB_CARRY').flatMap(c => c.connections.CO));
  const pins = c => ['I0', 'I1', 'I2', 'I3'].map(p => c.connections[p]?.[0] ?? '0');
  const free = c => c.type === 'SB_LUT4' && !pins(c).some(b => carries.has(b));
  const nodes = new Map(), read = new Set();
  for (const c of cells) {
    if (free(c)) {
      // (its constant pins folded into the table, as its unused ones)
      const init = [...String(c.parameters.LUT_INIT)].reverse(), all = pins(c), ins = [...new Set(all.filter(b => typeof b === 'number'))], tt = [];
      for (let t = 0; t < 1 << ins.length; t++) {
        const at = all.reduce((a, b, j) => a | ((typeof b === 'number' ? (t >> ins.indexOf(b)) & 1 : +(b === '1')) << j), 0);
        tt.push(+(init[at] === '1'));
      }
      nodes.set(name(c.connections.O[0]), { ins: ins.map(name), tt });
    } else {
      for (const [p, bits] of Object.entries(c.connections)) if (c.port_directions[p] !== 'output') for (const b of bits) if (typeof b === 'number') read.add(name(b));
    }
  }
  for (const p of Object.values(mod.ports)) if (p.direction !== 'input') for (const b of p.bits) if (typeof b === 'number') read.add(name(b));
  const inputs = [...new Set([...nodes.values()].flatMap(n => n.ins))].filter(x => !nodes.has(x));
  return { net: { inputs, outputs: [...read].filter(x => nodes.has(x)), nodes }, kept: cells.filter(c => c.type === 'SB_LUT4' && !free(c)).length };
}

/** The levels of LUTs of a netlist's longest path. */
export function levels(net) {
  const memo = new Map();
  const at = x => {
    const n = net.nodes.get(x);
    if (!n) return 0;
    if (!memo.has(x)) memo.set(x, Math.max(0, ...n.ins.map(at)) + (n.ins.length > 1 || (n.ins.length === 1 && n.tt[0]) ? 1 : 0));
    return memo.get(x);
  };
  return Math.max(0, ...net.outputs.map(at));
}

async function main(argv) {
  const opt = (key, d) => { const i = argv.indexOf(`--${key}`); return i < 0 ? d : argv[i + 1]; };
  const o = { k: 4, whole: 0, cone: +opt('cone', 10), restarts: +opt('restarts', 8) * 4,
    windows: +opt('budget', 0) ? { luts: 6, support: 10, outputs: 3, largest: true, dc: 16, fewest: true, seconds: 5, budget: +opt('budget', 0) } : null }, results = [];
  const { runYosys } = await import('@yowasp/yosys'), quiet = { stdout: null, stderr: null, fetchProgress: () => {} };
  console.log('| Example | LUTs | with a carry | Logic | Decomposed | Gain of the design | Levels | Steps | Seconds | Check |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const e of opt('examples', EXAMPLES.join()).split(',')) {
    const { verilog, top } = await exampleVerilog(e);
    const y = await runYosys(['-q', '-p', `read_verilog -sv d.v; synth_ice40 -top ${top} -json n.json`], { 'd.v': verilog }, quiet);
    const json = typeof y['n.json'] === 'string' ? y['n.json'] : new TextDecoder().decode(y['n.json']);
    const { net, kept } = logicBetweenCuts(JSON.parse(json).modules[top]);
    const t = Date.now(), r = portfolio(net, o), s = (Date.now() - t) / 1000;
    const proof = r.steps.length ? await proveSame(net, r.net) : 'unchanged';
    const [a, b] = [lutCount(net), lutCount(r.net)], all = a + kept;
    results.push({ name: e, luts: all, kept, logic: a, decomposed: b, levels: [levels(net), levels(r.net)], steps: r.steps, seconds: s, proof });
    console.log(`| ${e} | ${all} | ${kept} | ${a} | ${b} | ${(100 * (a - b) / all).toFixed(1)} % | ${levels(net)} → ${levels(r.net)} | ${r.steps.join('; ') || '–'} | ${s.toFixed(0)} | ${proof} |`);
  }
  if (opt('json', null)) fs.writeFileSync(opt('json'), JSON.stringify({ options: o, results }, null, 2) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { console.error(e.stack); process.exit(1); });

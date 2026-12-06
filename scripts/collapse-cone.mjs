#!/usr/bin/env node
// Collapse or rewrite, chosen per cone (#6624, the research line #6091). On LEKU-CD' collapsing to BDDs maps 30-46
// times smaller than every rewriting flow, on LEKO it loses (#6566); on the EPFL suite either wins, by circuit. Here
// every output's cone is mapped by both flows; the cones are ranked by what collapsing saves them, and the circuit
// is mapped as two groups (the first cones of the ranking collapsed together, the others rewritten together) for a
// few cuts of the ranking, so that the cones keep the logic they share within each group. The result is the best
// of the whole circuit's flows and of the cuts. The circuits: LEKO/LEKU (scripts/leko-leku.mjs's cache) and the
// EPFL suite, downloaded at a pinned commit; its best results (6-LUTs) beside them.
//
//   node scripts/collapse-cone.mjs [--k 4|6] [--circuits ctrl,router,…|leko] [--json file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EPFL = 'lsils/benchmarks';
const EPFL_COMMIT = '82d8cc6910419298e713a46644ed59fd3df53038';
export const PINNED = [{ kind: 'commit', name: 'EPFL combinational benchmark suite (collapse or rewrite per cone, #6624)', repo: EPFL, commit: EPFL_COMMIT }];

/** The EPFL circuits measured, with the suite's best 6-LUT count for size (best_results/README.md, at the pin). */
export const EPFL_CIRCUITS = [
  ['arbiter', 'random_control', 259], ['cavlc', 'random_control', 46], ['ctrl', 'random_control', 25], ['dec', 'random_control', 264],
  ['i2c', 'random_control', 173], ['int2float', 'random_control', 17], ['mem_ctrl', 'random_control', 1669], ['priority', 'random_control', 86],
  ['router', 'random_control', 18], ['adder', 'arithmetic', 129], ['bar', 'arithmetic', 512],
].map(([name, dir, best6]) => ({ name, file: `${dir}/${name}.blif`, best6 }));

const REWRITE = 'strash; balance; rewrite; refactor; balance; rewrite; rewrite -z; balance; refactor -z; rewrite -z; balance';
const MAP = k => `&get -n; &dch -f; &if -a -K ${k}; &satlut -N 64; &put; mfs2`;
/** The two flows (Yosys commands after read_blif): rewriting, and collapsing to BDDs; both end with SAT area recovery. */
export function flows(k) {
  const abc = s => `lut2mux; abc -lut ${k} -script +${s.replace(/ /g, ',').replace(/,?;,?/g, ';')}`;
  return { rewrite: abc(`${REWRITE}; ${MAP(k)}`), collapse: abc(`strash; collapse; strash; ${MAP(k)}`) };
}

/** A BLIF's primary outputs. */
export function outputsOf(blif) {
  const m = /^\.outputs((?:[^\n]*\\\n)*[^\n]*)$/m.exec(blif);
  return m ? m[1].replace(/\\\n/g, ' ').trim().split(/\s+/).filter(Boolean) : [];
}

const esc = n => n.replace(/([[\]\\$])/g, '\\$1');
/** Yosys commands keeping only the named outputs (the others' logic removed). */
const keepOutputs = names => `select -set k ${names.map(n => `w:${esc(n)}`).join(' ')}; delete -port o:* @k %d; opt_clean`;
const lutCount = t => { const m = /^\s*(\d+)\s+\$lut\s*$/m.exec(new TextDecoder().decode(t)); return m ? +m[1] : 0; };

/** The flow's time limit, in seconds (SILINX_CONE_TIMEOUT): collapsing a big cone's BDDs may never end. */
const TIMEOUT = +(process.env.SILINX_CONE_TIMEOUT || 600);

const WORKER = `import { parentPort, workerData } from 'node:worker_threads';
const { runYosys } = await import(workerData.yosys);
try {   // (-q: with ABC's log on, YoWASP's ABC crashes)
  parentPort.postMessage(await runYosys(['-q', '-p', workerData.script], { 'in.blif': workerData.blif }, { stdout: null, stderr: null, decodeASCII: false, fetchProgress: () => {} }));
} catch { parentPort.postMessage(null); }`;

/** Yosys in a worker thread, stopped after the time limit: its files, or null when it fails or takes too long. */
export async function yosys(blif, script, seconds = TIMEOUT) {
  const { Worker } = await import('node:worker_threads');
  const w = new Worker(new URL(`data:text/javascript,${encodeURIComponent(WORKER)}`), { workerData: { blif, script: `read_blif in.blif; ${script}`, yosys: import.meta.resolve('@yowasp/yosys') } });
  return new Promise(resolve => {
    const t = setTimeout(() => { w.terminate(); resolve(null); }, seconds * 1000);
    const done = r => { clearTimeout(t); w.terminate(); resolve(r); };
    w.once('message', done); w.once('error', () => done(null));
  });
}

/** The LUTs of a group of outputs mapped together by one flow's commands: Infinity when the flow fails or passes the time limit. */
export async function groupLuts(blif, names, cmd, seconds = TIMEOUT) {
  if (!names.length) return 0;
  const f = await yosys(blif, `${keepOutputs(names)}; ${cmd}; tee -q -o s.txt stat`, seconds);
  return f ? lutCount(f['s.txt']) : Infinity;
}

/** A cone's time limit when the cones are mapped one by one (SILINX_CONE_TIMEOUT_EACH): hundreds of cones whose BDDs
 * blow up would otherwise take hours each. */
const TIMEOUT_EACH = +(process.env.SILINX_CONE_TIMEOUT_EACH || 30);

/** Every output's cone alone through one flow: one Yosys run for all, or cone by cone when one fails. */
export async function coneLuts(blif, outs, cmd) {
  const parts = outs.map((n, i) => `design -load base; ${keepOutputs([n])}; ${cmd}; tee -q -o c${i}.txt stat`);
  const f = await yosys(blif, `design -save base; ${parts.join('; ')}`);
  if (f) return outs.map((_, i) => lutCount(f[`c${i}.txt`]));
  const r = [];
  for (const n of outs) r.push(await groupLuts(blif, [n], cmd, TIMEOUT_EACH));
  return r;
}

/** The cuts of the ranking tried: the cones collapsing saves something on, their first quarter, half, three quarters. */
export function cuts(gains) {
  const order = gains.map((g, i) => [g, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, i]) => i);
  const pos = gains.filter(g => g > 0).length;
  return [...new Set([1, 2, 3, 4].map(q => Math.ceil(pos * q / 4)).filter(n => n > 0 && n < gains.length))].map(n => order.slice(0, n));
}

/** A circuit's LUTs: each whole flow, the cones' choice, each cut, and the best. */
export async function perCone(blif, k) {
  const fl = flows(k), outs = outputsOf(blif);
  const whole = { rewrite: await groupLuts(blif, outs, fl.rewrite), collapse: await groupLuts(blif, outs, fl.collapse) };
  const r = await coneLuts(blif, outs, fl.rewrite), c = await coneLuts(blif, outs, fl.collapse);
  const gains = outs.map((_, i) => r[i] - c[i]);
  const tried = [];
  for (const cut of cuts(gains)) {
    const inC = new Set(cut);
    const luts = await groupLuts(blif, outs.filter((_, i) => inC.has(i)), fl.collapse) + await groupLuts(blif, outs.filter((_, i) => !inC.has(i)), fl.rewrite);
    tried.push({ collapsed: cut.length, luts });
  }
  const best = Math.min(whole.rewrite, whole.collapse, ...tried.map(t => t.luts));
  return { outputs: outs.length, whole, cuts: tried, best };
}

async function fetchEpfl(dir, file) {
  const local = path.join(dir, file);
  if (!fs.existsSync(local)) {
    const r = await fetch(`https://raw.githubusercontent.com/${EPFL}/${EPFL_COMMIT}/${file}`);
    if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
    fs.mkdirSync(path.dirname(local), { recursive: true });
    fs.writeFileSync(local, await r.text());
  }
  return fs.readFileSync(local, 'utf8');
}

const show = n => n === Infinity ? 'failed' : String(n);

async function main(argv) {
  const opt = k => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
  const k = +(opt('k') || 6);
  const ids = opt('circuits')?.split(',');
  const list = [];
  if (ids?.includes('leko')) {
    const { CIRCUITS, fetchFile, LEKO_DIR } = await import('./leko-leku.mjs');
    for (const c of CIRCUITS.filter(c => c.files.length === 1 && c.id !== 'cd')) list.push({ name: c.name, bound: c.bound, blif: () => fetchFile(LEKO_DIR, c.files[0]) });
  }
  const dir = path.join(os.homedir(), '.cache', 'silinx', 'epfl', EPFL_COMMIT.slice(0, 12));
  for (const c of EPFL_CIRCUITS.filter(c => !ids || ids.includes(c.name))) list.push({ name: c.name, best6: c.best6, blif: () => fetchEpfl(dir, c.file) });
  const results = [];
  console.log(`| Circuit | Reference | Rewrite | Collapse | Cuts (collapsed cones: LUTs) | Best |\n|---|---|---|---|---|---|`);
  for (const c of list) {
    const t = Date.now(); const r = await perCone(await c.blif(), k);
    results.push({ name: c.name, k, ...r, seconds: (Date.now() - t) / 1000 });
    const ref = c.bound ? `${c.bound} (LEKO/LEKU)` : k === 6 ? `${c.best6} (EPFL best)` : '–';
    console.log(`| ${c.name} | ${ref} | ${show(r.whole.rewrite)} | ${show(r.whole.collapse)} | ${r.cuts.map(t => `${t.collapsed}: ${show(t.luts)}`).join(', ') || '–'} | ${r.best} |`);
  }
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify({ epfl: EPFL_COMMIT, results }, null, 2) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });

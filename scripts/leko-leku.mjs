#!/usr/bin/env node
// LEKO/LEKU rerun (#6566, phase 2 of the research line #6091): Cong and Minkovich's circuits with a known optimum
// (LEKO) or a known upper bound (LEKU), for 4-LUTs, through today's Yosys and ABC (YoWASP's, the Yosys Silinx ships).
// Their 2005 tools (DAOmap, ABC, Quartus 5.0, ISE 7.1i) mapped LEKO 3-22 % above the optimum and LEKU up to 500
// times above the bound; nobody had rerun them. The circuits (BLIF, 230 MB with their VHDL) are not in the
// repository: they are downloaded from the authors' repository, at a pinned commit, into a cache folder.
//
//   node scripts/leko-leku.mjs [--flows map,area,…] [--circuits g25,…] [--json file]
//
// Each flow reads the BLIF, turns its LUTs into multiplexers (lut2mux, so that ABC sees gates) and maps it with one
// ABC script; the result is the number of 4-LUTs. The table gives each flow's LUTs and its ratio to the bound,
// beside the 2005 tools' (the project page's tables). LEKU-CD' is LEKU-CD split per output, as the 2005 study did
// for ISE: its LUTs are the sum of its 25 parts'.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = 'minkovich/LEKO_LEKU';
const COMMIT = '7a281b3f97735d50acf29eb5a660c730d9cd0de2';
export const PINNED = [{ kind: 'commit', name: 'LEKO/LEKU benchmarks (the optimality study\'s rerun, #6566)', repo: REPO, commit: COMMIT }];

/** The cache folder of the circuits. */
export const LEKO_DIR = process.env.SILINX_LEKO_DIR || path.join(os.homedir(), '.cache', 'silinx', 'leko-leku', COMMIT.slice(0, 12));

const CD_PARTS = Array.from({ length: 25 }, (_, i) => `leku/LEKU-CD'/25_${i + 1}.blif`);
/** The circuits: their files, the optimum (LEKO) or the upper bound (LEKU) in 4-LUTs, the 2005 tools' LUTs. */
export const CIRCUITS = [
  { name: 'LEKO(G25)', id: 'g25', files: ['leko-g5/g25.blif'], bound: 70, kind: 'optimum', y2005: { DAOmap: 83, ABC: 80, Quartus: 72, ISE: 80 } },
  { name: 'LEKO(G125)', id: 'g125', files: ['leko-g5/g125.blif'], bound: 525, kind: 'optimum', y2005: { DAOmap: 650, ABC: 609, Quartus: 561, ISE: 588 } },
  { name: 'LEKO(G625)', id: 'g625', files: ['leko-g5/g625.blif'], bound: 3500, kind: 'optimum', y2005: { DAOmap: 4435, ABC: 4072, Quartus: 3737, ISE: 3974 } },
  { name: 'LEKO(G36)', id: 'g36', files: ['leko-g6/g36.blif'], bound: 120, kind: 'optimum', y2005: { DAOmap: 139, ABC: 149, Quartus: 121, ISE: 158 } },
  { name: 'LEKO(G216)', id: 'g216', files: ['leko-g6/g216.blif'], bound: 1080, kind: 'optimum', y2005: { DAOmap: 1301, ABC: 1336, Quartus: 1082, ISE: 1078 } },
  { name: 'LEKO(G1296)', id: 'g1296', files: ['leko-g6/g1296.blif'], bound: 8640, kind: 'optimum', y2005: { DAOmap: 10695, ABC: 10650, Quartus: 8645, ISE: 8626 } },
  { name: 'LEKU-CB(G25)', id: 'cb', files: ['leku/LEKU-CB.blif'], bound: 70, kind: 'upper bound', y2005: { DAOmap: 322, ABC: 191, Quartus: 239, ISE: 280 } },
  { name: 'LEKU-CD(G25)', id: 'cd', files: ['leku/LEKU-CD.blif'], bound: 70, kind: 'upper bound', y2005: { DAOmap: 22717, ABC: 30511, Quartus: 10381, ISE: null } },
  { name: 'LEKU-CD\'(G25)', id: 'cd1', files: CD_PARTS, bound: 70, kind: 'upper bound', y2005: { DAOmap: 25247, ABC: 35271, Quartus: 5005, ISE: 9717 } },
];

const lut4 = script => `lut2mux; abc -lut 4 -script +${script.replace(/ /g, ',').replace(/,?;,?/g, ';')}`;
/** The flows: Yosys commands after read_blif. */
export const FLOWS = {
  map: { what: 'the mapper alone (if -K 4)', cmd: lut4('strash; if -K 4') },
  area: { what: 'area mapping alone (if -a -K 4)', cmd: lut4('strash; if -a -K 4') },
  yosys: { what: 'Yosys\'s abc -lut 4 (its default script)', cmd: 'lut2mux; abc -lut 4' },
  strong: { what: 'resyn2, choices, area mapping, mfs2', cmd: lut4('strash; balance; rewrite; refactor; balance; rewrite; rewrite -z; balance; refactor -z; rewrite -z; balance; dch -f; if -a -K 4; mfs2') },
  satlut: { what: 'mapping, then SAT-based area recovery (&satlut, windows of 64)', cmd: lut4('strash; &get -n; &if -K 4; &satlut -N 64; &put') },
  speed: { what: 'Silinx\'s SPEED_ABC (LUT4 library)', cmd: 'lut2mux; abc -luts 1,1,1,1 -script +strash;&get,-n;&fraig,-x;&put;scorr;dc2;dretime;strash;dch,-f;if;speedup;if;mfs2;lutpack,-S,1' },
  depth2: { what: 'Silinx\'s DEPTH_ABC2 (LUT4 library)', cmd: 'lut2mux; abc -luts 1,1,1,1 -script +strash;dc2;balance;dch,-f;if,-g;strash;dc2;dch,-f;if,-g;strash;dc2;dch,-f;if;mfs2;strash;dch,-f;if;mfs2' },
  collapse: { what: 'collapse to BDDs, then choices and area mapping', cmd: lut4('strash; collapse; strash; dch -f; if -a -K 4; mfs2') },
};

/** The number of $lut cells of Yosys's stat. */
export function countLuts(stat) {
  const m = /^\s*(\d+)\s+\$lut\s*$/m.exec(stat);
  if (!m) throw new Error('no $lut cells in the statistics');
  return +m[1];
}

/** A BLIF mapped by a flow's commands: { luts, seconds }. */
export async function lutsOf(blif, cmd) {
  const { runYosys } = await import('@yowasp/yosys');
  let log = '';
  const out = b => { if (b) log += new TextDecoder().decode(b); };
  const t = Date.now();
  let files;
  try {   // (-q: with ABC's log on, YoWASP's ABC crashes)
    files = await runYosys(['-q', '-p', `read_blif in.blif; ${cmd}; tee -q -o stat.txt stat`], { 'in.blif': blif },
      { stdout: out, stderr: out, decodeASCII: false, fetchProgress: () => {} });
  } catch (e) {
    throw new Error(log.split('\n').filter(l => /ERROR/.test(l)).pop() || `Yosys failed (${e?.message || e})`);
  }
  return { luts: countLuts(new TextDecoder().decode(files['stat.txt'])), seconds: (Date.now() - t) / 1000 };
}

/** A circuit's file, downloaded once into the cache folder. */
export async function fetchFile(dir, file) {
  const local = path.join(dir, file);
  if (!fs.existsSync(local)) {
    const url = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/${file.split('/').map(encodeURIComponent).join('/')}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    fs.mkdirSync(path.dirname(local), { recursive: true });
    fs.writeFileSync(local, await r.text());
  }
  return fs.readFileSync(local, 'utf8');
}

/** A circuit through a flow: its LUTs (the sum of its parts') and seconds. */
async function runCircuit(c, flow, dir) {
  let luts = 0, seconds = 0;
  for (const f of c.files) {
    const r = await lutsOf(await fetchFile(dir, f), FLOWS[flow].cmd);
    luts += r.luts; seconds += r.seconds;
  }
  return { luts, seconds };
}

const ratio = (n, bound) => n == null ? '–' : n / bound >= 10 ? (n / bound).toFixed(0) : (n / bound).toFixed(2);

/** The results as a Markdown table: results[circuit id][flow] = { luts } (or { error }). */
export function table(results, flows, circuits = CIRCUITS) {
  const old = ['DAOmap', 'ABC', 'Quartus', 'ISE'];
  const head = ['Circuit', 'Bound', ...old.map(t => `${t} 2005`), ...flows];
  const rows = circuits.filter(c => results[c.id]).map(c => [
    c.name, `${c.bound} (${c.kind === 'optimum' ? 'opt.' : 'UB'})`,
    ...old.map(t => c.y2005[t] == null ? '–' : `${c.y2005[t]} (${ratio(c.y2005[t], c.bound)})`),
    ...flows.map(f => { const r = results[c.id][f]; return !r ? '–' : r.error ? 'failed' : `${r.luts} (${ratio(r.luts, c.bound)})`; }),
  ]);
  return [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n');
}

async function main(argv) {
  const opt = k => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
  const flows = (opt('flows') || Object.keys(FLOWS).join(',')).split(',');
  for (const f of flows) if (!FLOWS[f]) throw new Error(`unknown flow ${f} (${Object.keys(FLOWS).join(', ')})`);
  const ids = opt('circuits')?.split(',');
  const circuits = CIRCUITS.filter(c => !ids || ids.includes(c.id));
  const dir = LEKO_DIR;
  const results = {};
  for (const c of circuits) {
    results[c.id] = {};
    for (const f of flows) {
      try { results[c.id][f] = await runCircuit(c, f, dir); } catch (e) { results[c.id][f] = { error: e.message }; }
      const r = results[c.id][f];
      console.error(`${c.name} ${f}: ${r.error ? `failed: ${r.error}` : `${r.luts} LUTs, ${r.seconds.toFixed(1)} s`}`);
    }
  }
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify({ commit: COMMIT, flows: Object.fromEntries(flows.map(f => [f, FLOWS[f]])), results }, null, 2) + '\n');
  console.log(table(results, flows, circuits));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });

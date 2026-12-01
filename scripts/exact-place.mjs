#!/usr/bin/env node
// Exact placement against nextpnr (#6623, the research line #6091): how far is nextpnr-ice40's placement from the
// best one? A Verilog design is synthesised (Yosys synth_ice40) and placed and routed by nextpnr-ice40 on the HX1K;
// scripts/exact-place.py then re-places it window by window with CP-SAT (OR-Tools) under a delay model calibrated on
// nextpnr's routed paths, and nextpnr routes and times that placement again (--no-pack --no-place). The result is
// both frequencies, the model's critical paths and the run time.
//
//   node scripts/exact-place.mjs design.v top [--window 3] [--seconds 10] [--sweeps 3] [--json file]
//
// OR-Tools is not a dependency of Silinx: it is the research's, installed by hand (pip install ortools==9.15.6755).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ORTOOLS = '9.15.6755';
export const PINNED = [{ kind: 'reported', name: 'OR-Tools (CP-SAT) for the exact placement study (#6623)', current: ORTOOLS, note: 'pip install ortools, by hand; not a dependency' }];
const PY = path.join(path.dirname(fileURLToPath(import.meta.url)), 'exact-place.py');
const DEVICE = ['--hx1k', '--package', 'tq144', '--pcf-allow-unconstrained'];
const quiet = { stdout: null, stderr: null, fetchProgress: () => {} };

/** Yosys's synth_ice40 then nextpnr-ice40: the placed and routed netlist (JSON text) and its report. */
export async function placeAndRoute(verilog, top, seed = 1) {
  const { runYosys } = await import('@yowasp/yosys');
  const { runNextpnrIce40 } = await import('@yowasp/nextpnr-ice40');
  const y = await runYosys(['-q', '-p', `read_verilog d.v; synth_ice40 -top ${top} -json n.json`], { 'd.v': verilog }, quiet);
  const f = await runNextpnrIce40([...DEVICE, '--json', 'n.json', '--write', 'p.json', '--seed', String(seed), '--report', 'rep.json'], { 'n.json': y['n.json'] }, quiet);
  return { placed: text(f['p.json']), report: JSON.parse(text(f['rep.json'])) };
}

/** nextpnr routes and times a given placement (its cells' NEXTPNR_BEL), packing and placing nothing. */
export async function route(placed) {
  const { runNextpnrIce40 } = await import('@yowasp/nextpnr-ice40');
  const f = await runNextpnrIce40([...DEVICE, '--json', 'p.json', '--write', 'r.json', '--no-pack', '--no-place', '--report', 'rep.json'], { 'p.json': stripRouting(placed) }, quiet);
  return { routed: text(f['r.json']), report: JSON.parse(text(f['rep.json'])) };
}

const text = b => typeof b === 'string' ? b : new TextDecoder().decode(b);

/** A placed netlist without its nets' routing (ROUTING), so that nextpnr routes it again. */
export function stripRouting(json) {
  const j = typeof json === 'string' ? JSON.parse(json) : json;
  for (const m of Object.values(j.modules)) for (const n of Object.values(m.netnames || {})) delete n.attributes?.ROUTING;
  return JSON.stringify(j);
}

/** The frequency (MHz) of the design's clock in nextpnr's report: the slowest clock's when there are several. */
export function fmax(report) {
  const f = Object.values(report.fmax || {}).map(c => c.achieved);
  if (!f.length) throw new Error('no clock in the report');
  return Math.min(...f);
}

/** Runs scripts/exact-place.py: with out, the windowed re-placement (its log's last line); without, the model alone. */
export function exactPlace(placedFile, out, { window = 3, seconds = 10, sweeps = 3 } = {}) {
  const args = out ? [PY, placedFile, out, String(window), String(seconds), String(sweeps)] : [PY, '--crit', placedFile];
  const lines = execFileSync('python3', args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n');
  return JSON.parse(lines.at(-1));
}

/** Whether python3 has OR-Tools. */
export function hasOrTools() {
  try { execFileSync('python3', ['-c', 'import ortools.sat.python.cp_model'], { stdio: 'ignore' }); return true; } catch { return false; }
}

async function main(argv) {
  const opt = { window: 3, seconds: 10, sweeps: 3 }; const pos = []; let json;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') json = argv[++i];
    else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = +argv[++i];
    else pos.push(argv[i]);
  }
  const [file, top] = pos;
  if (!file || !top) { console.error('node scripts/exact-place.mjs design.v top [--window 3] [--seconds 10] [--sweeps 3] [--json file]'); process.exit(2); }
  if (!hasOrTools()) { console.error(`OR-Tools is not installed: pip install ortools==${ORTOOLS}`); process.exit(2); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exact-place-'));
  const base = await placeAndRoute(fs.readFileSync(file, 'utf8'), top);
  fs.writeFileSync(path.join(dir, 'p.json'), base.placed);
  const r = exactPlace(path.join(dir, 'p.json'), path.join(dir, 'w.json'), opt);
  const again = await route(fs.readFileSync(path.join(dir, 'w.json'), 'utf8'));
  const result = { design: path.basename(file), lcs: r.lcs, nextpnr: { mhz: fmax(base.report), ...r.nextpnr }, windowed: { mhz: fmax(again.report), ...r.windowed }, seconds: r.seconds };
  console.log(`${result.design}: ${result.lcs} LCs, nextpnr ${result.nextpnr.mhz.toFixed(2)} MHz, windows ${result.windowed.mhz.toFixed(2)} MHz (${(100 * (result.windowed.mhz / result.nextpnr.mhz - 1)).toFixed(1)} %), ${result.seconds} s`);
  if (json) fs.writeFileSync(json, JSON.stringify(result, null, 2) + '\n');
  fs.rmSync(dir, { recursive: true, force: true });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main(process.argv.slice(2));

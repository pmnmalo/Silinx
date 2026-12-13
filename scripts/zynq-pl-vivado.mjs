#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Zynq PL top Silinx writes (#4688 part 2, core/zynq-pl-top.js: the PS7, its M_AXI_GP0 bridged to the register map's
// AXI4-Lite slave, the student's module) built by AMD Vivado (#5985): the example regs-zynq's node (zybo/counter.vhd, its
// map zybo/cnt_regs.regs.json) on the Zybo Z7-20 and the Arty Z7-20, its top and its map's slave in VHDL and in Verilog,
// the PS7's fixed IO brought out through BIBUFs (the top for Vivado), and once with no fixed IO (the Silinx toolchain's
// top, server/system-implement.js's). Each through the application's Vivado flow (server/vivado.js's run.tcl: synth_design,
// opt_design, place_design, route_design, the timing, write_bitstream), with FCLK0 constrained as Vivado's
// processing_system7 wrapper does (a 20 ns clock on the PS7's FCLKCLK[0]): its warnings, utilisation, timing, DRC.
// Vivado runs on the ISE runner's machine (its Docker image with Vivado ML Standard), alone, one build after another in
// one container.
//
//   node scripts/zynq-pl-vivado.mjs [--filter zybo] [--out results.json]
//   --dry: the builds written in a work folder (kept, its path printed), Vivado not run
//   SILINX_ISE_HOST=user@host (else ~/.silinx/config.json's ssh user and host, read here, never written in a file),
//   SILINX_ISE_HOST=local: the image on this machine; SILINX_VIVADO_IMAGE (default xilinx/vitis-hls:2025.2);
//   SILINX_VIVADO_TIMEOUT (a build's, s, default 3600).
// Vivado's own files (its checkpoints, bitstreams, logs, reports) stay in a temporary folder on the host and here,
// deleted after the run: only numbers and Vivado's message lines are printed (never commit Xilinx files).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compile } from '../core/compile.js';
import { elaborate } from '../core/elaborate.js';
import { ucfPort } from '../core/board-constraints.js';
import { readRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { zynqPlTop } from '../core/zynq-pl-top.js';
import { nodeConstraints, nodeBoard } from '../core/bench-fpga-project.js';
import { jobContainers } from './xc7-timing-vivado.mjs';
import { buildNumbers } from './xc7-vivado-compare.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EX = path.join(ROOT, 'examples', 'regs-zynq', 'zybo');
const SETTINGS = ['/tools/Xilinx/*/Vivado/settings64.sh', '/tools/Xilinx/Vivado/*/settings64.sh', '/opt/Xilinx/*/Vivado/settings64.sh', '/opt/Xilinx/Vivado/*/settings64.sh'];
const STEPS = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'];

/** The builds: both Zynq boards of Vivado's, both languages, the PS7's fixed IO brought out; and the Silinx toolchain's top. */
export const DESIGNS = [
  ...[['zybo', 'zybo-z7'], ['arty', 'arty-z7']].flatMap(([b, board]) => ['vhdl', 'verilog'].map((lang) => ({ id: `${b}-${lang}`, board, variant: '20', lang, fixedIo: true }))),
  { id: 'zybo-vhdl-nofixed', board: 'zybo-z7', variant: '20', lang: 'vhdl', fixedIo: false },
];

/** FCLK0's clock, as Vivado's processing_system7 wrapper writes it: on the PS7's pin (the top's instance ps7_i), 50 MHz. */
export const FCLK0_XDC = 'create_clock -name clk_fpga_0 -period 20.000 [get_pins {ps7_i/FCLKCLK[0]}]';

/** A build's sources and constraints: { top, files: [{ path, lang, text }], xdc }; the module's LEDs on its board's. */
export function plDesign(d) {
  const counter = fs.readFileSync(path.join(EX, 'counter.vhd'), 'utf8');
  const e = elaborate(compile([{ path: 'counter.vhd', text: counter }]), 'counter');
  if (!e.top) throw new Error('counter.vhd does not elaborate');
  const ports = e.top.ports.map(ucfPort);
  const r = readRegmap(fs.readFileSync(path.join(EX, 'cnt_regs.regs.json'), 'utf8'));
  if (r.error) throw new Error(`cnt_regs.regs.json: ${r.error}`);
  const leds = nodeBoard({ board: d.board, variant: d.variant }).resources.find((x) => x.name === 'led').pins;
  const pins = Object.fromEntries(leds.map((p, i) => [`led<${i}>`, p]));
  const t = zynqPlTop({ module: { name: 'counter', ports }, map: r.regmap, pins, lang: d.lang, fixedIo: d.fixedIo });
  if (t.errors.length) throw new Error(t.errors.join('; '));
  const s = generateRegmap(r.regmap, { lang: d.lang });
  const c = nodeConstraints({ id: d.id, kind: 'fpga', module: 'counter', board: d.board, variant: d.variant, pins }, ports);
  return {
    top: t.top,
    files: [{ path: 'src/counter.vhd', lang: 'vhdl', text: counter }, { path: `src/${s.file}`, lang: d.lang, text: s.code }, { path: `src/${t.file}`, lang: d.lang, text: t.code }],
    xdc: `${c.text.trimEnd()}\n\n# FCLK0 (FCLK_CLK0), as processing_system7's wrapper constrains it\n${FCLK0_XDC}\n`,
  };
}

/** A build's project folder and its Vivado build folder (server/vivado.js's, run.tcl and run.sh): { top, part, buildDir }. */
export async function writeBuild(d, dir) {
  const { generateVivadoBuild } = await import('../server/vivado.js');
  const b = plDesign(d), board = nodeBoard({ board: d.board, variant: d.variant });
  for (const f of [...b.files, { path: 'top.xdc', text: b.xdc }]) {
    fs.mkdirSync(path.dirname(path.join(dir, f.path)), { recursive: true });
    fs.writeFileSync(path.join(dir, f.path), f.text);
  }
  const project = { name: `pl-${d.id}`, version: 1, device: { ...board.device }, board: d.board, boardVariant: d.variant, top: b.top, simTop: '',
    files: b.files.map(({ path: p, lang }) => ({ path: p, lang, role: 'design' })), constraints: 'top.xdc', stimuli: {}, impl: { optMode: 'Speed', optLevel: 1 } };
  const gen = await generateVivadoBuild(project, dir, { board });
  return { top: gen.top, part: gen.part, buildDir: gen.buildDir, warnings: gen.warnings };
}

/** run.sh: in the Vivado image, each build of <work>/designs.txt ("<id> <top>" a line) through its run.sh, one after
 *  another; its exit code in results/<id>/status.txt, its log and reports moved to results/<id>/; at the end, <work>/done. */
export function runSh() {
  return `#!/bin/bash
# Generated by Silinx (#5985, scripts/zynq-pl-vivado.mjs).   bash run.sh <work folder>
set -u
W=\${1:?usage: run.sh <work folder>}
T=\${SILINX_VIVADO_TIMEOUT:-3600}
S=\${VIVADO_SETTINGS:-$(ls -d ${SETTINGS.join(' ')} 2>/dev/null | head -1)}
[ -n "$S" ] || { echo "no Vivado settings64.sh found (set VIVADO_SETTINGS)"; exit 2; }
export VIVADO_SETTINGS="$S"
[ -n "\${HOME:-}" ] && [ -w "$HOME" ] || export HOME=/tmp
while read -r id top; do
  [ -n "$id" ] || continue
  D="$W/designs/$id"; R="$W/results/$id"
  mkdir -p "$R"
  ( cd "$D" && timeout "$T" bash run.sh ${STEPS.join(' ')} >/dev/null 2>&1 ); echo "$?" >"$R/status.txt"
  for f in vivado.log "$top"_synth_util.rpt "$top"_util.rpt "$top"_route.rpt "$top"_drc.rpt "$top"_timing.rpt "$top"_io.rpt "$top".bit; do [ -f "$D/$f" ] && mv "$D/$f" "$R/"; done
  rm -rf "$D/.Xil" "$D"/*.dcp
  echo "$id: $(cat "$R/status.txt")"
done <"$W/designs.txt"
touch "$W/done"
`;
}

async function main() {
  const argv = process.argv.slice(2), flag = (k) => argv.includes(k), opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
  const unknown = argv.filter((a, i) => a.startsWith('--') && !['--dry', '--filter', '--out'].includes(a) && !['--filter', '--out'].includes(argv[i - 1]));
  if (unknown.length) { console.error(`unknown option ${unknown[0]}\nusage: node scripts/zynq-pl-vivado.mjs [--filter <id's part>] [--out results.json] [--dry]`); process.exit(2); }
  const { iseWorkBase, configPath } = await import('../server/toolchain.js');
  const { DOCKER_ISOLATION } = await import('../server/ise.js');
  const { VIVADO_DOCKER_ARGS, collectVivadoReports } = await import('../server/vivado.js');
  const IMAGE = process.env.SILINX_VIVADO_IMAGE || 'xilinx/vitis-hls:2025.2';
  let HOST = process.env.SILINX_ISE_HOST, KEY = [];
  // (its key and port, the configuration's: ~ its home)
  if (!HOST) try {
    const s = JSON.parse(fs.readFileSync(configPath(), 'utf8')).ssh;
    if (s?.host) HOST = s.user ? `${s.user}@${s.host}` : s.host;
    if (s?.identity) KEY = ['-i', s.identity.trim().replace(/^~(?=\/|$)/, os.homedir())];
    if (s?.port) KEY.push('-p', String(s.port));
  } catch { /* no config */ }
  if (!HOST && !flag('--dry')) { console.error('set SILINX_ISE_HOST=user@host (the machine with the Vivado image, reached by ssh with a key), or SILINX_ISE_HOST=local'); process.exit(2); }
  const designs = DESIGNS.filter((d) => !opt('--filter') || d.id.includes(opt('--filter')));
  if (!designs.length) { console.error('no build selected (--filter)'); process.exit(2); }
  const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 256 << 20 });
  const SSH = [...KEY, '-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=4', '-o', 'ConnectTimeout=30'];
  const ssh = (cmd) => run('ssh', [...SSH, '--', HOST, `export PATH="$PATH:/usr/local/bin"; ${cmd}`]);
  const rsync = (...args) => run('rsync', ['-a', '-e', `ssh ${SSH.map((a) => `'${a}'`).join(' ')}`, ...args]);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-zynqpl-'));
  const name = path.basename(work), local = HOST === 'local';
  const docker = ['run', '--rm', ...DOCKER_ISOLATION, ...VIVADO_DOCKER_ARGS, '--platform', 'linux/amd64', '-e', `SILINX_VIVADO_TIMEOUT=${Number(process.env.SILINX_VIVADO_TIMEOUT) || 3600}`];
  let keep = false;
  try {
    const list = [], meta = {};
    for (const d of designs) {
      const b = await writeBuild(d, path.join(work, 'projects', d.id));
      fs.cpSync(b.buildDir, path.join(work, 'designs', d.id), { recursive: true });
      meta[d.id] = { ...d, top: b.top, part: b.part };
      list.push(`${d.id} ${b.top}`);
      console.log(`${d.id}: ${b.top} for ${b.part} written${b.warnings.length ? ` (${b.warnings.join('; ')})` : ''}`);
    }
    fs.writeFileSync(path.join(work, 'designs.txt'), `${list.join('\n')}\n`);
    fs.writeFileSync(path.join(work, 'run.sh'), runSh());
    fs.rmSync(path.join(work, 'projects'), { recursive: true, force: true });
    if (flag('--dry')) { console.log(`--dry: Vivado's builds written in ${work}, not run`); keep = true; return; }
    if (local) run('docker', [...docker, '-v', `${work}:/w`, IMAGE, 'bash', '/w/run.sh', '/w']);
    else {
      const busy = jobContainers(ssh("docker ps --format '{{.Image}}\t{{.Names}}'"), IMAGE);
      if (busy.length) { console.error(`another job is running on the host (${busy.join(', ')}): Vivado runs alone there, wait for it`); process.exit(4); }
      const remote = `${iseWorkBase('silinx-zynqpl')}/${name}`, mount = remote.startsWith('/') ? remote : `$HOME/${remote}`;
      ssh(`rm -rf ${remote} && mkdir -p ${remote}`);
      rsync(`${work}/`, `${HOST}:${remote}/`);
      try {
        process.stdout.write(ssh(`docker run ${docker.slice(1).join(' ')} -v "${mount}":/w ${IMAGE} bash /w/run.sh /w`));
        rsync(`${HOST}:${remote}/results/`, `${work}/results/`);
      } finally { ssh(`rm -rf ${remote}`); }
    }
    // Vivado's numbers, its reports read as the application reads them
    const results = {};
    for (const d of Object.values(meta)) {
      const R = path.join(work, 'results', d.id), read = (f) => (fs.existsSync(path.join(R, f)) ? fs.readFileSync(path.join(R, f), 'utf8') : '');
      const status = read('status.txt').trim() || null;
      const n = buildNumbers(status, fs.existsSync(R) ? await collectVivadoReports(R, d.top, d.part) : {}, read('vivado.log'));
      results[d.id] = { ...d, vivado: n, errors: read('vivado.log').split(/\r?\n/).filter((l) => /^ERROR: \[/.test(l)) };
      console.log(`${d.id.padEnd(18)} ${n.ok ? `${n.luts} LUTs, ${n.regs} registers, ${n.fmaxMHz ?? '-'} MHz (${n.met ? 'met' : 'NOT met'}), ${n.warnings.length} warnings, DRC ${n.drcErrors} errors, bitstream ${n.bit ? 'written' : 'none'}` : n.error}`);
      for (const l of [...results[d.id].errors, ...n.warnings]) console.log(`    ${l}`);
    }
    if (opt('--out')) fs.writeFileSync(opt('--out'), `${JSON.stringify(results, null, 2)}\n`);
  } finally { if (!keep) fs.rmSync(work, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });

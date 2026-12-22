#!/usr/bin/env node
// Silinx - the test rig (#1830, docs/TEST-RIG.md): the examples built, programmed on the real boards of a rig and checked:
// what a board answers on its serial port against Try it's run of the same inputs. The rig is this computer's
// (~/.silinx/rig.json, never committed); the projects are made in a temporary workspace, removed at the end.
//
//   node scripts/rig.mjs [--rig <file>] [--board uno-1,…] [--example uart-arduino,…] [--json out.json] [--download]
//   node scripts/rig.mjs --list                                    the cases, nothing run
//   node scripts/rig.mjs --dry-run [--simulate uno-1=arduino-uno[:fault],…]   simulated boards: no board is touched
//
// Nothing is downloaded (a compiler or a firmware not kept yet: the case fails, saying so) without --download. The exit
// status: 0 every case passed or was skipped, 2 one failed, 1 the command or the rig's description is wrong.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadRig, redactor, rigFile } from './rig/description.mjs';
import { simulatedRig } from './rig/simulated.mjs';
import { rigCases } from './rig/cases.mjs';

const args = process.argv.slice(2);
const FLAGS = ['--dry-run', '--list', '--download'], OPTIONS = ['--rig', '--board', '--example', '--json', '--simulate'];
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const names = (k) => opt(k)?.split(',').filter(Boolean) ?? null;

function check() {
  for (let i = 0; i < args.length; i++) {
    if (FLAGS.includes(args[i])) continue;
    if (!OPTIONS.includes(args[i])) throw new Error(`no option ${args[i]} (${[...FLAGS, ...OPTIONS].join(', ')})`);
    if (args[++i] === undefined || args[i].startsWith('--')) throw new Error(`${args[i - 1]}: its value`);
  }
  if (opt('--simulate') && !args.includes('--dry-run')) throw new Error('--simulate: with --dry-run');
  if (opt('--rig') && args.includes('--dry-run')) throw new Error('--rig: not with --dry-run, whose boards are simulated');
}

// the compilers' and firmwares' folders this computer keeps, read by a dry run from its own configuration folder
async function keptFolders() {
  const [{ avrGccDir }, home] = [await import('../server/avr-gcc.js'), process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx')];
  return { SILINX_AVR_GCC_DIR: avrGccDir(), SILINX_RP2040_CACHE: process.env.SILINX_RP2040_CACHE || path.join(home, 'rp2040') };
}

async function main() {
  check();
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-rig-')));
  try {
    let rig;
    if (args.includes('--dry-run')) {
      const boards = (names('--simulate') ?? ['uno-1=arduino-uno', 'esp32-1=esp32-devkitc']).map((x) => {
        const m = /^([a-z][a-z0-9-]*)=([\w-]+)(?::(\w+))?$/.exec(x);
        if (!m) throw new Error(`--simulate ${x}: <name>=<board>[:<fault>]`);
        return { id: m[1], board: m[2], fault: m[3] };
      });
      const kept = await keptFolders(), sim = simulatedRig(path.join(tmp, 'sim'), boards);
      Object.assign(process.env, kept, sim.env);
      rig = sim.rig;
      console.log('DRY RUN: simulated boards, no real board is touched.');
    } else rig = loadRig(opt('--rig') ?? rigFile());
    const cases = rigCases(rig, { boards: names('--board'), examples: names('--example') });
    if (args.includes('--list')) { for (const c of cases) console.log(`${c.example} on ${c.board.id}`); return 0; }
    if (!cases.length) throw new Error('no example for the boards chosen (--list shows the cases)');

    process.env.SILINX_WORKSPACE = path.join(tmp, 'workspace');
    fs.mkdirSync(process.env.SILINX_WORKSPACE);
    if (args.includes('--download')) process.env.SILINX_RIG_DOWNLOAD = '1';
    else globalThis.fetch = async (url) => { throw new Error(`the rig downloads nothing without --download (${url})`); };
    const { runCase, reportLines } = await import('./rig/run.mjs');
    const clean = redactor(rig, { [tmp]: '<rig>' });
    const results = [];
    for (const c of cases) {
      console.log(`${c.example} on ${c.board.id}:`);
      results.push(await runCase(c, { log: (l) => console.log(clean(l)), limits: args.includes('--dry-run') ? { answer: 25000 } : {} }));
    }
    for (const l of reportLines(results)) console.log(clean(l));
    if (opt('--json')) fs.writeFileSync(opt('--json'), `${clean(JSON.stringify({ dryRun: args.includes('--dry-run'), results }, null, 2))}\n`);
    return results.some((r) => r.status === 'fail') ? 2 : 0;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

main().then((code) => process.exit(code), (e) => { console.error(`rig: ${e.message}`); process.exit(1); });

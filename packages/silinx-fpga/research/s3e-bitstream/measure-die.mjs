// The bit database's own files of one Spartan-3E die, measured from nothing (#10099): the tile types' features are shared
// by the family (bitdb/s3e-tiles.json, stage F), so a die needs only where its columns, rows, LUTs, block RAMs and pads
// are, and its long-line splitters. Each stage writes its designs (gen-*.mjs), has ISE turn them into bitstreams, and
// reads them; a stage whose bitstreams are there runs nothing again. The files go to W/bitdb, a copy of the package's
// without the die's own, never to the package's: they are copied by hand once whole designs agree with ISE.
//   PART=xc3s1200efg320-4 SILINX_FUZZ_HOST=user@host node measure-die.mjs W [--list] [-P 2] stage…
//     --list: the stages' designs written and counted, nothing run (a stage that reads an earlier one's result needs it)
//     -P: the conversions at a time, in the one container of fuzz-remote.sh
//   The stages, in order:
//     graph   the device description: W/device.xdlrc.gz (or .xdlrc), ISE's `xdl -report -pips -all_conns` of the part,
//             built into W/config/devices (nothing to do for a part that has one)
//     map     every slice's number in its LUT, the empty design: the frames' columns and rows, the format
//     clock   the clock rows' bits (clock-rows.mjs), then the layout
//     bram    every bit of every block RAM
//     pads    LVCMOS33 and LVCMOS25 inputs and outputs of every bonded pad
//     design  a counter and flip-flops beside every clock row, implemented by ISE from HDL (gen-clockrows.mjs)
//             (impl-remote.sh), its bitstream compared with Silinx's
//     clkh    the splitters of the centre row (CLKH_LL), on a die that has them
//     ll      the other splitters, round after round until every one is measured (at most 16 of each kind)
//     mix     the pads' other settings as the other dies' pads have them (predict-pads.mjs), checked by designs that put every
//             one on every pad (gen-iob.mjs --mix): in the database only when every bitstream is ISE's; in place of iostd
//     iostd   the other standards, drives, slews and pulls of every pad
//     absent  the shared types' switches the die's tiles do not have (pip-exceptions.mjs; no ISE run): W/bitdb's
//             s3e-tiles.json and the other dies' lists change too, when the die has a switch that the others all miss
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadDeviceCache, findDeviceGraph } from '../../src/fpga/device-node.js';
import { DB_DIR as PACKAGE_DB } from '../../src/fpga/bitdb-node.js';
import { splitPart } from '../../src/fpga/bitdb.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const STAGES = ['graph', 'map', 'clock', 'bram', 'pads', 'design', 'clkh', 'll', 'mix', 'iostd', 'absent'];
const DEFAULT = STAGES.filter(s => s !== 'iostd');   // (mix does its work in 30 designs)
// the splitters besides CLKH_LL: the centre column's, one tile per row, and those of one tile each
const COLUMN = ['CLKV_LL'], SINGLE = ['CLKT_LL', 'CLKB_LL', 'CLKL_IOIS_LL', 'CLKR_IOIS_LL', 'CLKLH_DCM_LL', 'CLKRH_DCM_LL'];
const SWITCHES = 48;   // the long lines joined by a splitter tile: 24, each in both directions
const ROUNDS = 16;
const clockRowsIn = names => new Set([...names].map(n => /GCLKH_X\d+Y(\d+)$/.exec(n)).filter(m => m && /(^|\s)GCLKH_X/.test(m.input)).map(m => +m[1]));

/**
 * Measures `part` in the folder `dir`. run(folder): has every .xdl of the folder converted to a .bit beside it; implement
 * (folder): has the HDL design of the folder implemented (top.xdl, top.bit); list: only writes the designs of the stages.
 * Returns { stage: designs run or, with list, to run }.
 */
export function measureDie({ part, dir, stages = DEFAULT, run, implement, list = false, log = () => {} }) {
  const { device } = splitPart(part), W = path.resolve(dir), db = path.join(W, 'bitdb');
  const at = (...f) => path.join(W, ...f);
  const own = f => f.startsWith(`${device}-`);
  if (!fs.existsSync(db)) {
    fs.mkdirSync(db, { recursive: true });
    for (const f of fs.readdirSync(PACKAGE_DB)) if (f.endsWith('.json') && !own(f)) fs.copyFileSync(path.join(PACKAGE_DB, f), path.join(db, f));
  }
  const built = at('config', 'devices', `${part}.json.gz`);
  const graph = () => { const f = fs.existsSync(built) ? built : findDeviceGraph(part); if (!f) throw new Error(`no device description of ${part}: stage graph first`); return f; };
  const env = { ...process.env, PART: part, SILINX_BITDB: db, SILINX_CONFIG_DIR: at('config') };
  const tool = (name, args, { out = null, ok = [0] } = {}) => {
    const r = spawnSync(process.execPath, [path.join(HERE, name), ...args.map(String)], { env, encoding: 'utf8', maxBuffer: 1 << 29 });
    if (!ok.includes(r.status)) throw new Error(`${name} ${args.join(' ')}: ${r.stderr || r.error || r.stdout}`);
    if (out) fs.writeFileSync(out, r.stdout);
    return r;
  };
  const count = {};
  // the designs of a folder, run when a bitstream is missing; false: only listed
  const ise = (stage, folder) => {
    const xdl = fs.readdirSync(at(folder)).filter(f => f.endsWith('.xdl'));
    const todo = xdl.filter(f => !fs.existsSync(at(folder, f.replace(/xdl$/, 'bit'))));
    count[stage] = (count[stage] || 0) + (list ? xdl.length : todo.length);
    if (list) return false;
    if (todo.length) run(at(folder));
    const missing = xdl.filter(f => !fs.existsSync(at(folder, f.replace(/xdl$/, 'bit'))));
    if (missing.length) throw new Error(`${stage}: no bitstream of ${missing.join(', ')}`);
    return true;
  };
  const merge = (file, ...opts) => tool('merge-db.mjs', [...opts, file]);
  const types = () => new Set(loadDeviceCache(graph()).templates.map(t => t.type));
  const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

  const STAGE = {
    graph() {
      if (fs.existsSync(built) || findDeviceGraph(part)) return;
      const report = [at('device.xdlrc.gz'), at('device.xdlrc')].find(f => fs.existsSync(f));
      count.graph = 1;
      if (list) return;
      if (!report) throw new Error(`stage graph: no ${at('device.xdlrc.gz')} (ISE's xdl -report -pips -all_conns ${part}, gzipped)`);
      tool('../s3e-route/build-device.mjs', [report, built]);
      const got = loadDeviceCache(built).part;
      if (got !== part) { fs.renameSync(built, `${built}.other`); throw new Error(`stage graph: the report is of ${got}, not of ${part}`); }
    },
    map() {
      tool('gen-map.mjs', [at('map')]);
      if (!ise('map', 'map')) return;
      const r = tool('decode-map.mjs', [at('map')]);
      if (!/ 0 missing, 0 found more than once/.test(r.stdout) || !/one bit per slice row\): yes/.test(r.stdout)) throw new Error(`stage map: ${r.stdout}`);
      fs.copyFileSync(at('map', 'lut.json'), path.join(db, `${device}-lut.json`));
    },
    clock() {
      tool('gen-clock.mjs', [graph(), at('clock')]);
      if (!ise('clock', 'clock')) return;
      const r = tool('clock-rows.mjs', [at('clock'), at('map', 'map.json')], { out: at('clock-rows.json') });
      log(r.stderr.trim());
      tool('gen-layout.mjs', [at('map', 'map.json'), at('map', 'EMPTY.bit'), '--graph', graph(), '--clock-rows', at('clock-rows.json')], { out: path.join(db, `${device}-layout.json`) });
    },
    bram() {
      tool('gen-bram.mjs', [graph(), at('bram')]);
      if (ise('bram', 'bram')) tool('ana-bram.mjs', [at('bram')], { out: path.join(db, `${device}-bram.json`) });
    },
    pads() {
      tool('gen-iob.mjs', [graph(), at('pads-third'), '--third']);
      tool('gen-iob.mjs', [graph(), at('pads-sparse'), '--sparse']);
      if (![ise('pads', 'pads-third'), ise('pads', 'pads-sparse')].every(Boolean)) return;
      const r = tool('ana-pads.mjs', [at('pads-third'), at('pads-sparse')], { out: at('pads.json') });
      log(r.stderr.trim());
      merge(at('pads.json'));
    },
    design() {
      tool('gen-clockrows.mjs', [graph(), at('design')]);
      count.design = list || !fs.existsSync(at('design', 'top.bit')) ? 1 : 0;
      if (list) return;
      if (count.design) implement(at('design'));
      // (a clock row that the design does not cross would not be checked)
      const crossed = clockRowsIn(fs.readFileSync(at('design', 'top.xdl'), 'utf8').match(/^\s*pip GCLKH_X\d+Y\d+/gm) || []);
      const uncrossed = [...clockRowsIn(loadDeviceCache(graph()).tileNames)].filter(y => !crossed.has(y));
      if (uncrossed.length) throw new Error(`stage design: no clock through the rows at Y ${uncrossed.join(', ')}`);
      const r = tool('check-writer.mjs', ['-v', at('design', 'top.xdl'), at('design', 'top.bit')]);
      log(r.stdout.trim());
      if (!/BYTE-IDENTICAL/.test(r.stdout)) throw new Error(`stage design: not ISE's bitstream: ${r.stdout}`);
    },
    clkh() {
      if (!types().has('CLKH_LL')) return;
      tool('gen-pipcover.mjs', [graph(), at('clkh'), '--types', 'CLKH_LL', '--long', 1, '--k', 8, '--radius', 9]);
      if (!ise('clkh', 'clkh')) return;
      tool('ana-pipdrop.mjs', [at('clkh'), graph()], { out: at('clkh', 'pips.json') });
      tool('clkh-ll.mjs', [at('clkh', 'pips.json')], { out: at('clkh-ll.json') });
      const n = Object.keys(read(at('clkh-ll.json')).types.CLKH_LL.features).length;
      if (n !== SWITCHES) throw new Error(`stage clkh: ${n} switches of ${SWITCHES}`);
      merge(at('clkh-ll.json'), '--device');
      splitters(['CLKH_LL']);
    },
    ll() {
      const have = types();
      for (const [name, all, opts] of [['column', COLUMN, ['--k', 8]], ['single', SINGLE, ['--k', 24, '--L', 12, '--w', 3]]]) {
        const want = all.filter(t => have.has(t)), folders = [];
        if (!want.length) continue;
        const file = at(`ll-${name}.json`), skip = at(`ll-${name}-skip.json`);
        const found = () => (fs.existsSync(file) ? read(file).types : {});
        const left = () => want.filter(t => Object.keys(found()[t]?.features || {}).length < SWITCHES);
        fs.rmSync(file, { force: true });
        for (let k = 0; k < ROUNDS && left().length; k++) {
          // (every other round for the switches the router takes to no sink; those measured are not asked again)
          const nosink = k % 2, folder = `ll-${name}-${k}`;
          fs.writeFileSync(skip, JSON.stringify(Object.fromEntries(Object.entries(found()).map(([t, v]) => [t, Object.keys(v.features)]))));
          if (!fs.existsSync(at(folder, 'key.json'))) tool('gen-pipcover.mjs', [graph(), at(folder), '--types', want.join(','), '--long', 1, ...opts, '--radius', nosink ? 12 : 9, '--nosink', nosink, '--seed', k + 1, '--skip', skip]);
          if (!ise('ll', folder)) break;   // (the next round depends on this one's result)
          folders.push(at(folder));
          tool('ll-splitters.mjs', folders, { out: file });
          log(`${folder}: ${want.map(t => `${t} ${Object.keys(found()[t]?.features || {}).length}`).join(', ')} of ${SWITCHES}`);
        }
        if (list) continue;
        if (left().length) throw new Error(`stage ll: ${left().join(', ')} not whole after ${ROUNDS} rounds`);
        merge(file, '--device');
        splitters(want);
      }
    },
    mix() {
      // (the count alone, before the pads are measured: every pad's designs)
      if (list && !fs.existsSync(path.join(db, `${device}-${splitPart(part).pkg}-pads.json`))) { tool('gen-iob.mjs', [graph(), at('mix'), '--mix']); ise('mix', 'mix'); return; }
      log(tool('predict-pads.mjs', [], { out: at('predicted.json') }).stderr.trim());
      // a pad with any setting the other dies do not give is left whole to stage iostd
      const { padFeatures, without, split } = read(at('predicted.json'));
      const rest = [...new Set([...without, ...split.map(s => s.split(' ')[0])])].sort();
      for (const p of rest) delete padFeatures[p];
      fs.writeFileSync(at('predicted.json'), JSON.stringify({ padFeatures }));
      fs.writeFileSync(at('without.json'), JSON.stringify(rest));
      tool('gen-iob.mjs', [graph(), at('mix'), '--mix', at('without.json')]);
      // (on a copy of the database until ISE has agreed with every setting)
      const trial = at('bitdb-predicted');
      fs.rmSync(trial, { recursive: true, force: true });
      fs.cpSync(db, trial, { recursive: true });
      env.SILINX_BITDB = trial;
      try {
        merge(at('predicted.json'));
        const hidden = JSON.parse(tool('predict-pads.mjs', ['--hidden', at('mix'), at('predicted.json')]).stdout);
        if (hidden.length) throw new Error(`stage mix: ${hidden.length} predicted bits that no design would show wrong (${hidden.slice(0, 3).join(', ')})`);
        if (!ise('mix', 'mix')) return;
        const xdl = fs.readdirSync(at('mix')).filter(f => f.endsWith('.xdl')).sort();
        const { stdout } = tool('check-writer.mjs', ['-v', ...xdl.flatMap(f => [at('mix', f), at('mix', f.replace(/xdl$/, 'bit'))])], { ok: [0, 1] });
        const same = (stdout.match(/BYTE-IDENTICAL/g) || []).length;
        log(`${same} of ${xdl.length} designs byte-identical`);
        if (same !== xdl.length) { fs.writeFileSync(at('mix-differences.txt'), stdout); throw new Error(`stage mix: ${xdl.length - same} designs are not ISE's (mix-differences.txt): nothing taken`); }
      } finally { env.SILINX_BITDB = db; }
      merge(at('predicted.json'));
      if (rest.length) log(`still to measure: ${rest.join(' ')} (stage iostd)`);
    },
    iostd() {
      for (const m of ['perpad', 'perstd']) {
        tool('gen-iob.mjs', [graph(), at(m), `--${m}`]);
        if (!ise('iostd', m)) continue;
        log(tool('ana-perpad.mjs', [at(m)], { out: at(`${m}.json`) }).stderr.trim());
        merge(at(`${m}.json`));
      }
    },
    absent() { if (!list) log(tool('pip-exceptions.mjs', []).stdout.trim()); },
  };
  // the router takes a splitter where it is faster, the placer's delay table leaves them out (#23, #709)
  function splitters(list) {
    const f = path.join(db, `${device}-tiles.json`), t = read(f);
    for (const k of list) t.types[k].splitter = true;
    fs.writeFileSync(f, JSON.stringify(t));
  }
  for (const s of stages) {
    if (!STAGE[s]) throw new Error(`no stage ${s} (${STAGES.join(', ')})`);
    STAGE[s]();
    log(`${s}: ${count[s] || 0} ISE runs${list ? ' at most' : ''}`);
  }
  return count;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), i = args.indexOf('-P'), P = i < 0 ? '2' : args.splice(i, 2)[1];
  const list = args.includes('--list'), [dir, ...stages] = args.filter(a => a !== '--list');
  const { PART: part } = process.env;
  if (!dir || !part) { console.error('usage: PART=… measure-die.mjs W [--list] [-P 2] [stage…]'); process.exit(2); }
  const remote = (script, folder, extra) => {
    const r = spawnSync('bash', [path.join(HERE, script), '-P', P, path.basename(folder)], { env: { ...process.env, W: path.dirname(folder), ...extra }, stdio: 'inherit' });
    if (r.status) throw new Error(`${script}: exit ${r.status}`);
  };
  const rw = `${process.env.RWBASE ? `${process.env.RWBASE.replace(/\/$/, '')}/` : ''}silinx-die-${splitPart(part).device}`;
  measureDie({ part, dir, list, stages: stages.length ? stages : DEFAULT, log: console.log,
    run: folder => remote('fuzz-remote.sh', folder, { RW: rw }),
    implement: folder => remote('impl-remote.sh', folder, { RW: `${rw}-impl`, PART: part.replace(/^(xc3s\d+e)/, '$1-') }) });
}

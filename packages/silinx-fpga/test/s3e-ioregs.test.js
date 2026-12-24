// #10099: the pads' registers, input delays and bidirectional settings of a Spartan-3E die, predicted from the other dies and
// checked by designs (research/s3e-bitstream: predict-pads.mjs --registers, gen-ioregs.mjs, solve-ioregs.mjs). Silinx's bitgen,
// with the shipped database, takes ISE's place on the XC3S100E.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { use } from '../research/s3e-bitstream/gen-ioregs.mjs';
import { loadDb, DB_DIR } from '../src/fpga/bitdb-node.js';
import { bitgen } from '../src/fpga/bitgen.js';
import { parseXdl } from '../src/xdl.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), TOOLS = path.join(ROOT, 'research/s3e-bitstream');
const part = 'xc3s100ecp132-4', PADS = 'xc3s100e-cp132-pads.json';
const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));

/** The bits a pad's use writes: those set and not cleared, and those cleared. */
function written(settings, features) {
  const bits = features.flatMap(f => settings[f]), off = new Set(bits.filter(b => b[0] === '!').map(b => b.slice(1)));
  return JSON.stringify([[...new Set(bits.filter(b => b[0] !== '!' && !off.has(b)))].sort(), [...off].sort()]);
}

test('the XC3S100E\'s pad registers predicted from the other dies, the wrong ones refused, the right ones the shipped bits (#10099)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ioregs-'));
  try {
    const db = path.join(dir, 'bitdb'), out = path.join(dir, 'd'), pred = path.join(dir, 'pred.json'), solved = path.join(dir, 'solved.json');
    const run = (name, ...args) => spawnSync(process.execPath, [path.join(TOOLS, name), ...args], { env: { ...process.env, PART: part, SILINX_BITDB: db }, encoding: 'utf8', maxBuffer: 1 << 28 });
    fs.cpSync(DB_DIR, db, { recursive: true });
    const shipped = json(path.join(db, PADS)), own = shipped.padFeatures;
    // the die as measure-die.mjs leaves it: the pads' standards, no register, delay or bidirectional setting
    fs.writeFileSync(path.join(db, PADS), JSON.stringify({ ...shipped, padFeatures: Object.fromEntries(Object.entries(own).map(([p, l]) => [p, Object.fromEntries(Object.entries(l).filter(([f]) => /^[IO]:/.test(f)))])) }));
    const p = JSON.parse(run('predict-pads.mjs', '--registers').stdout), has = (pad, l) => Object.fromEntries(Object.entries(l).filter(([f]) => own[pad][f]));
    fs.writeFileSync(pred, JSON.stringify({ padFeatures: Object.fromEntries(Object.entries(p.padFeatures).map(([pad, l]) => [pad, has(pad, l)])), candidates: Object.fromEntries(Object.entries(p.candidates).map(([pad, l]) => [pad, l.map(c => has(pad, c))])) }));

    const g = run('gen-ioregs.mjs', path.join(ROOT, 'devices', `${part}.json.gz`), out, pred);
    assert.match(g.stdout, /^\d+ designs; (\d+) of \1 settings and bits show(; \d+ uses not routed, tried again)?\n$/, g.stdout + g.stderr);
    const files = fs.readdirSync(out).filter(f => f.endsWith('.xdl')).sort(), full = loadDb(part);
    // (B2 has two bits in its shipped values that no pad of another die has, and no candidate: left out of this comparison)
    const odd = new Set(['2,17', '2,21']);
    for (const f of ['R:ICLK1INV:#OFF', 'R:OTCLK1INV:#OFF']) for (const l of [full.padFeats.B2, own.B2]) l[f] = l[f].filter(b => !odd.has(b));
    for (const f of files) {
      const text = fs.readFileSync(path.join(out, f), 'utf8'), on = new Set([...text.matchAll(/(?:in|out)pin "(p_\w+)" (\w+)/g)].map(m => `${m[1]} ${m[2]}`));
      // (every clock, enable, set / reset and data pin on a net: ISE leaves out the settings of one that has none)
      for (const [, inst, cfg] of text.matchAll(/inst "(p_\w+)" [^;]*?cfg "([^"]*)"/g)) for (const [, pin] of cfg.matchAll(/ (ICLK\d|OTCLK\d|[IOT]CE|SR|REV|[OT]\d)INV:/g)) assert.ok(on.has(`${inst} ${pin}`), `${f} ${inst} ${pin}`);
      const r = bitgen(parseXdl(text), full, {});
      assert.deepEqual(r.unknown, [], f);
      fs.writeFileSync(path.join(out, f.replace(/xdl$/, 'bit')), r.bytes);
    }
    const s = run('solve-ioregs.mjs', out, pred, solved);
    assert.equal(s.status, 0, s.stdout + s.stderr);
    const got = json(solved), taken = Object.keys(got.padFeatures);
    assert.ok(taken.length > 60 && got.refused.length > 0, s.stdout);
    // every use of a pad taken writes the shipped bits (two settings that always go together may share theirs otherwise)
    const wrong = new Set();
    for (const pad of taken) {
      const mine = { ...own[pad], ...got.padFeatures[pad] };
      for (let k = 0; k < 300; k++) {
        const { features } = use(false);
        if (features.every(f => own[pad][f]) && written(mine, features) !== written(own[pad], features)) wrong.add(pad);
      }
    }
    assert.deepEqual([...wrong], []);

    // one of ISE's bits otherwise, away from any pad: nothing is taken
    const first = path.join(out, files[0]), text = fs.readFileSync(first, 'utf8');
    fs.writeFileSync(first, text.replace(/D=\(A1\*A2\*A3\*A4\)/, 'D=(A1*A2*A3)'));
    fs.rmSync(solved);
    const bad = run('solve-ioregs.mjs', out, pred, solved);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /^\d+ differences no pad explains \(R000\.xdl \d+,\d+.*\): nothing taken\n$/);
    assert.equal(fs.existsSync(solved), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The chips' equality tests' helpers (#8219): a project folder of the repository as the project store reads it, seeded
// random stimuli, a module's input bits as the chips name them, a live model's outputs over them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { elaborate } from '../core/compile.js';
import { liveModel } from '../core/circuit-live-model.js';

// a project folder of the repository as the project store reads it (read only)
export function diskStore(dir, edit = (pj) => pj) {
  const walk = (d, rel = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), `${rel}${e.name}/`) : [`${rel}${e.name}`]));
  const files = walk(dir);
  const pj = edit(JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')));
  const readFile = async (_, f) => { if (!files.includes(f)) throw new Error(`${f}: no such file`); return fs.readFileSync(path.join(dir, f), 'utf8'); };
  return {
    readProject: async () => pj, fileTree: async () => files, readFile,
    readSources: async () => Promise.all((pj.files || []).map(async (f) => { try { return { ...f, text: await readFile(null, f.path) }; } catch { return { ...f, text: '', missing: true }; } })),
  };
}
// a seeded generator (the stimuli the same at every run)
export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
// the module `name`'s input bits as a live model names them (`port` or `port[i]`)
export function inputBits(lib, name) {
  const d = elaborate(lib, name);
  return d.top.ports.filter((p) => p.dir === 'in').flatMap((p) => {
    const t = p.sig.t, n = String(p.name).toLowerCase();
    if (t.scalar || t.w === 1) return [n];
    return Array.from({ length: t.w }, (_, k) => `${n}[${t.desc ? t.left - k : t.left + k}]`);
  });
}
/** The outputs of the live model `m` (run(inputs) → outputs) over `steps` random vectors of the input bits `bits` (a
 *  seed's), each step's. */
export function runOver(m, bits, seed, steps = 64) {
  const r = rng(seed), out = [];
  for (let i = 0; i < steps; i++) out.push(m.run(Object.fromEntries(bits.map((b) => [b, r() < 0.5 ? '0' : '1']))));
  return out;
}
// the outputs of the module `name` of `lib` (its HDL's live model) over `steps` random vectors
export function run(lib, name, seed, steps = 64) {
  const m = liveModel(lib, name);
  assert.equal(m.reason, undefined, `${name}: ${m.reason}`);
  return runOver(m, inputBits(lib, name), seed, steps);
}

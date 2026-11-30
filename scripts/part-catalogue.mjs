#!/usr/bin/env node
// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The online catalogue of part packages (#6563, core/part-catalogue.js): its index built and checked from its parts, for
// the catalogue's own CI (pmnmalo/silinx-parts runs it from Silinx's main), and Silinx's pin moved to a commit of it.
//   node scripts/part-catalogue.mjs <catalogue folder>           its index.json checked: each part read as any import
//                                                                  reads it, its tests run, the index the one they make
//   node scripts/part-catalogue.mjs <catalogue folder> --write   index.json written from its parts
//   node scripts/part-catalogue.mjs --pin <commit>               core/part-catalogue.js's CATALOGUE_PIN moved to the
//                                                                  commit, its index.json's SHA-256 (fetched, checked);
//                                                                  test/fixtures/part-catalogue its files at the commit
// A file of parts/ that is not a package, a part that fails, whose tests fail or that cannot be used: printed, exit 1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogueIndexOf, checkCatalogue, catalogueUrl, cataloguePart } from '../core/part-catalogue.js';
import { PART_EXT, PART_LIMITS } from '../core/part-check.js';
import { sha256Hex } from '../core/kicad-pcm.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A catalogue folder's index built: { text, problems } (its parts/ read: a file that is not a package a problem). */
export async function buildIndex(dir) {
  const files = {}, problems = [];
  const at = path.join(dir, 'parts');
  for (const e of fs.existsSync(at) ? fs.readdirSync(at, { withFileTypes: true }) : []) {
    const rel = `parts/${e.name}`;
    if (!e.isFile() || !e.name.endsWith(PART_EXT)) { problems.push(`${rel}: not a part package (${PART_EXT})`); continue; }
    if (fs.statSync(path.join(at, e.name)).size > PART_LIMITS.bytes) { problems.push(`${rel}: over ${PART_LIMITS.bytes / 1024} KB`); continue; }
    files[rel] = fs.readFileSync(path.join(at, e.name), 'utf8');
  }
  const r = await catalogueIndexOf(files);
  return { text: r.text, problems: [...problems, ...r.problems] };
}

/** A catalogue folder checked: its problems (its index not the one its parts make one of them). */
export async function checkFolder(dir) {
  const { text, problems } = await buildIndex(dir);
  const file = path.join(dir, 'index.json');
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (now !== text) problems.push(now == null ? 'index.json: none (node scripts/part-catalogue.mjs <folder> --write)' : 'index.json: not the one its parts make (node scripts/part-catalogue.mjs <folder> --write)');
  else checkCatalogue(now);
  return problems;
}

async function pin(commit) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`--pin: a commit's 40 hexadecimal digits, not ${commit}`);
  const res = await fetch(catalogueUrl('index.json', commit));
  if (!res.ok) throw new Error(`index.json at ${commit}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const cat = checkCatalogue(new TextDecoder().decode(bytes));
  const sha = await sha256Hex(bytes), file = path.join(ROOT, 'core/part-catalogue.js');
  const t = fs.readFileSync(file, 'utf8').replace(/(CATALOGUE_PIN = Object\.freeze\(\{ repo: '[^']+', commit: ')[0-9a-f]{40}(', sha256: ')[0-9a-f]{64}/, `$1${commit}$2${sha}`);
  fs.writeFileSync(file, t);
  // (the tests' copy of the pinned catalogue: its index and its parts, each checked against the index)
  const fix = path.join(ROOT, 'test/fixtures/part-catalogue');
  fs.rmSync(fix, { recursive: true, force: true });
  fs.mkdirSync(path.join(fix, 'parts'), { recursive: true });
  fs.writeFileSync(path.join(fix, 'index.json'), bytes);
  const pinned = { commit, sha256: sha };
  for (const e of cat.parts) fs.writeFileSync(path.join(fix, e.file), (await cataloguePart(async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.text(); }, e, pinned)).text);
  console.log(`core/part-catalogue.js: the catalogue at ${commit}, ${cat.parts.length} part(s), its index ${sha}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [a, b] = process.argv.slice(2);
  try {
    if (a === '--pin') await pin(String(b ?? ''));
    else if (!a) throw new Error('usage: node scripts/part-catalogue.mjs <catalogue folder> [--write] | --pin <commit>');
    else if (b === '--write') {
      const { text, problems } = await buildIndex(a);
      fs.writeFileSync(path.join(a, 'index.json'), text);
      console.log(`index.json: ${JSON.parse(text).parts.length} part(s)`);
      for (const p of problems) console.log(`ERROR: ${p}`);
      process.exitCode = problems.length ? 1 : 0;
    } else {
      const problems = await checkFolder(a);
      for (const p of problems) console.log(`ERROR: ${p}`);
      if (!problems.length) console.log(`The catalogue is right: ${JSON.parse(fs.readFileSync(path.join(a, 'index.json'), 'utf8')).parts.length} part(s).`);
      process.exitCode = problems.length ? 1 : 0;
    }
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exitCode = 1; }
}

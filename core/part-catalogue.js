// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The online catalogue of part packages (#6563, #6394): a repository of its own, pmnmalo/silinx-parts, whose index.json
// lists its parts and each one's file's SHA-256:
//   { "format": "silinx-part-catalogue", "version": 1,
//     "parts": [{ "id": "maj3", "name": "…", "number": "MAJ3", "behaviour": "table", "category": "Logic", "revision": "1.0",
//                 "author": "…", "licence": "CC-BY-4.0", "description": "…", "file": "parts/maj3.silinx-part.json",
//                 "bytes": 1234, "sha256": "…" }, …] }
// Silinx pins the index at a commit and its SHA-256 (CATALOGUE_PIN; PINNED for pins.yml, #5649): the index is read only when its
// bytes are those, then each part's file only when its bytes are the index's, then read as any package
// (core/part-check.js): nothing the catalogue holds is trusted. New parts reach Silinx when a pull request moves the pin.
// The files are fetched by the caller (getFile(url, sha256): the browser's own from raw.githubusercontent.com, which sends CORS
// headers; the local server's from its allowed hosts, server/kicad-libraries.js fetchAllowed). The catalogue's own CI
// builds and checks its index with catalogueIndexOf (scripts/part-catalogue.mjs). Isomorphic module.
import { checkIdentity, checkPartText, PART_EXT, PART_LIMITS, PartError } from './part-check.js';
import { partProblem } from './part-package.js';
import { runPartTests } from './part-bits.js';
import { checkSha256, sha256Hex } from './kicad-pcm.js';

/** The catalogue's repository and its index, pinned: its commit and index.json's SHA-256. */
export const CATALOGUE_PIN = Object.freeze({ repo: 'pmnmalo/silinx-parts', commit: 'd6a3bcfc4bb5c8ef43a04c99199e20ec00475130', sha256: '2be2024d1ce545ecf9e90a04fc034e1d353c2bb041db943cdf99f5209da7c31b' });
/** The pin as scripts/check-pins.mjs follows it: the commit against the head of the catalogue's main. */
export const PINNED = [{ kind: 'commit', name: 'The parts catalogue (its index.json)', repo: CATALOGUE_PIN.repo, commit: CATALOGUE_PIN.commit, branch: 'main',
  update: 'core/part-catalogue.js CATALOGUE_PIN: the new commit and its index.json\'s SHA-256 (node scripts/part-catalogue.mjs --pin <commit>)' }];
const CATALOGUE_FORMAT = 'silinx-part-catalogue';
const CATALOGUE_LIMITS = Object.freeze({ bytes: 1 << 20, parts: 2000 });
const ENTRY_KEYS = ['id', 'name', 'number', 'behaviour', 'category', 'revision', 'author', 'licence', 'description', 'file', 'bytes', 'sha256'];
const IDENTITY = ['id', 'name', 'number', 'category', 'revision', 'author', 'licence', 'description'];
const BEHAVIOURS = ['drawn', 'table', 'fsm', 'hdl'];
const SHA = /^[0-9a-f]{64}$/;

const fail = (msg) => { throw new PartError(msg); };
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** A catalogue's file's URL at a commit (the pinned one by default). */
export const catalogueUrl = (file, commit = CATALOGUE_PIN.commit) => `https://raw.githubusercontent.com/${CATALOGUE_PIN.repo}/${commit}/${file}`;

/** A catalogue's index (its text) read and checked: { parts: [entry] }, sorted by id; throws PartError. */
export function checkCatalogue(t) {
  if (typeof t !== 'string' || new TextEncoder().encode(t).length > CATALOGUE_LIMITS.bytes) fail(`the catalogue's index is not a text of at most ${CATALOGUE_LIMITS.bytes >> 20} MB`);
  let m;
  try { m = JSON.parse(t); } catch (e) { fail(`the catalogue's index is not JSON (${e.message})`); }
  if (!plainObject(m) || Object.keys(m).some((k) => !['format', 'version', 'parts'].includes(k))) fail('the catalogue\'s index is not an object of format, version and parts');
  if (m.format !== CATALOGUE_FORMAT || m.version !== 1) fail(`the catalogue's index is not of format "${CATALOGUE_FORMAT}", version 1`);
  if (!Array.isArray(m.parts) || m.parts.length > CATALOGUE_LIMITS.parts) fail(`the catalogue's "parts" is not a list of at most ${CATALOGUE_LIMITS.parts} parts`);
  const ids = new Set();
  const parts = m.parts.map((e, i) => {
    const where = `the catalogue's part ${i + 1}`;
    if (!plainObject(e)) fail(`${where} is not an object`);
    for (const k of Object.keys(e)) if (!ENTRY_KEYS.includes(k)) fail(`${where} has "${k.slice(0, 40)}", which an entry may not have`);
    let id;
    try { id = checkIdentity(Object.fromEntries(IDENTITY.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]))); } catch (x) { fail(`${where}: ${x.message}`); }
    if (ids.has(id.id)) fail(`the catalogue lists the part ${id.id} twice`);
    ids.add(id.id);
    if (!BEHAVIOURS.includes(e.behaviour)) fail(`${where}'s "behaviour" is not one of ${BEHAVIOURS.join(', ')}`);
    if (e.file !== `parts/${id.id}${PART_EXT}`) fail(`${where}'s "file" is not parts/${id.id}${PART_EXT}`);
    if (!Number.isInteger(e.bytes) || e.bytes < 1 || e.bytes > PART_LIMITS.bytes) fail(`${where}'s "bytes" is not its file's size, 1 to ${PART_LIMITS.bytes}`);
    if (typeof e.sha256 !== 'string' || !SHA.test(e.sha256)) fail(`${where}'s "sha256" is not 64 lower-case hexadecimal digits`);
    return { ...id, behaviour: e.behaviour, file: e.file, bytes: e.bytes, sha256: e.sha256 };
  });
  return { parts: parts.sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

/** The catalogue, its pinned index fetched (getFile(url, its SHA-256): its text) and checked: { parts }. */
export async function readCatalogue(getFile, pin = CATALOGUE_PIN) {
  const t = await getFile(catalogueUrl('index.json', pin.commit), pin.sha256);
  await checkSha256(new TextEncoder().encode(t), pin.sha256, 'the catalogue\'s index');
  return checkCatalogue(t);
}

/** A catalogue's part (an index's entry) fetched: its file's text, checked against the index's size and SHA-256 and read
 *  as any package; { text, part }. */
export async function cataloguePart(getFile, entry, pin = CATALOGUE_PIN) {
  const t = await getFile(catalogueUrl(entry.file, pin.commit), entry.sha256);
  const bytes = new TextEncoder().encode(t);
  if (bytes.length !== entry.bytes) fail(`the catalogue's ${entry.file} is ${bytes.length} bytes, not the ${entry.bytes} of its index: not read`);
  await checkSha256(bytes, entry.sha256, `the catalogue's ${entry.file}`);
  const part = checkPartText(t);
  for (const k of IDENTITY) if (part[k] !== entry[k]) fail(`the catalogue's ${entry.file}: its ${k} is not its index's`);
  return { text: t, part };
}

/** The parts matching a search (its words, each in its id, name, number, category or description), the index's order. */
export function searchCatalogue(cat, query = '') {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return cat.parts.filter((e) => words.every((w) => [e.id, e.name, e.number, e.category, e.description].some((v) => v?.toLowerCase().includes(w))));
}

/**
 * The catalogue's index built from its parts' files (`files`: { 'parts/<id>.silinx-part.json': text }), for its own CI:
 * { text, problems }. Each part read as any import reads it, its tests run; a file that fails, whose name is not its id's,
 * whose tests fail or that cannot be used (partProblem) is a problem, left out of the index.
 */
export async function catalogueIndexOf(files) {
  const parts = [], problems = [];
  for (const [file, t] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) {
    try {
      const part = checkPartText(t);
      if (file !== `parts/${part.id}${PART_EXT}`) throw new PartError(`its id is ${part.id}: its file is parts/${part.id}${PART_EXT}`);
      const why = partProblem(part);
      if (why) throw new PartError(why);
      const r = runPartTests(part);
      if (r?.failed.length) throw new PartError(`its tests fail: ${r.failed.join('; ')}`);
      const bytes = new TextEncoder().encode(t);
      parts.push({ ...Object.fromEntries(IDENTITY.filter((k) => part[k] !== undefined).map((k) => [k, part[k]])), behaviour: part.behaviour.kind, file, bytes: bytes.length, sha256: await sha256Hex(bytes) });
    } catch (e) {
      if (!(e instanceof PartError)) throw e;
      problems.push(`${file}: ${e.message}`);
    }
  }
  const index = { format: CATALOGUE_FORMAT, version: 1, parts };
  return { text: `{\n  "format": "${CATALOGUE_FORMAT}",\n  "version": 1,\n  "parts": [\n${parts.map((p) => `    ${JSON.stringify(p)}`).join(',\n')}\n  ]\n}\n`, index, problems };
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The note of a change that takes several steps on the disk (#11406, #11407, #11517): written before the first one, removed after
// the last, so that a server stopped in between leaves it, and the change is finished, or taken back, the next time.
//   A file or a folder of a project renamed, moved or deleted, or a new source: .silinx/change.json in the project,
//     { version: 1, op: 'rename', from, to }, { version: 1, op: 'delete', path } or { version: 1, op: 'add', path }
//     settled when the project opens (server/bench-migrate.js migrateOnOpen, the MCP's too) or before its next such change.
//     It changes the project's description only: what a note names is never moved nor deleted because of it, but a rename
//     whose description cannot be saved, moved back.
//   A project renamed: project-renames.json in the configuration folder, out of the workspace as the trust records are (a
//     folder put in the workspace can bring no such note), { version: 1, renames: [{ ws, from, to, via, ino, id, key, trusted }] }:
//     the workspace, both names, the hidden folder a change of case goes through, the folder's own number on the disk, the
//     project's id, its trust record's key and whether it had one; settled when the projects are listed or one opens (server/projects.js
//     settleRenames).
//   A command of several writes made as one change (Rename Module's, #11544, core/whole-change.js): .silinx/command.json in the
//     project, { version: 1, change }, the change whole, its texts before and after; settled when the project opens or before its
//     next such change, after the first note (its steps are noted so too). It writes, moves and removes what the change names, the project's own
//     files alone, as its requests could, and only a file that is as the change had it before or left it.
// Not written (a full disk, a link at its place): the change is made all the same, as before it.
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import * as P from './projects.js';
import { configRecords } from './config-records.js';
import { readOwn, removeOwn, writeOwn } from './own-files.js';
import { renameEntries, deleteEntries, registerWritten } from '../core/project-entries.js';
import { changeFinished, changeLeft, changeTakenBack, changeUnsettled } from '../core/change-note.js';
import { applyChange, readChange, settleWhole } from '../core/whole-change.js';
import { untrash } from './command-store.js';

const FILE = '.silinx/change.json', COMMAND = '.silinx/command.json';

// A note is this computer's and this folder's: signed with a key of the configuration folder's, for the project's folder by its
// number on the disk. One that came with a folder (copied, pulled, a branch's) is no note: it does nothing.
const keys = configRecords('note-key.json', text => {
  let j = null;
  try { j = JSON.parse(text); } catch { /* none: made anew */ }
  return { version: 1, key: /^[0-9a-f]{64}$/.test(j?.key) ? j.key : null };
});
async function signature(name, file, body) {
  const { key } = keys.read();
  if (!key) return null;
  const { ino } = await fsp.stat(P.projectDir(name), { bigint: true });
  return crypto.createHmac('sha256', key).update(`${ino}\n${file}\n${body}`).digest('hex');
}
/** The text of the note `note` of the project `name`, in its file `file`. */
export async function noteText(name, note, file = FILE) {
  if (!keys.read().key) await keys.change(k => { k.key ??= crypto.randomBytes(32).toString('hex'); });
  const body = JSON.stringify({ version: 1, ...note });
  return `${JSON.stringify({ ...JSON.parse(body), signed: await signature(name, file, body) })}\n`;
}
// the note in `text`, or null: damaged, of another version, or not one this computer wrote for this folder
async function ownNote(name, text, file) {
  try {
    const { signed, ...n } = JSON.parse(text);
    return n.version === 1 && typeof signed === 'string' && signed === await signature(name, file, JSON.stringify(n)) ? n : null;
  } catch { return null; }
}

/** The note of a file's change written; whether it was. Called under the project's lock. */
async function noteChange(name, note, file = FILE) {
  try { await writeOwn(P.projectDir(name), file, await noteText(name, note, file)); return true; } catch { return false; }
}
// (its folder with it when it holds nothing else: rmdir removes no other)
const clear = async (name, file = FILE) => {
  await removeOwn(P.projectDir(name), file).catch(() => {});
  await fsp.rmdir(path.join(P.projectDir(name), path.dirname(file))).catch(() => {});
};

/** fn(note) run, a file's change under the project's lock: `note({ op, … })` writes its note just before its first step. The
 *  note removed once it is done, or nothing of it is left done; kept when some of it could not be, for the project's next opening. */
export async function noted(name, fn) {
  await settleChange(name);   // (one left by a stop: before another takes its place)
  let written = false;
  try {
    const out = await fn(async n => { written = await noteChange(name, n); });
    if (written) await clear(name);
    return out;
  } catch (e) {
    if (written && !e?.notBack?.length) await clear(name);   // (its first step refused, or all taken back)
    throw e;
  }
}

async function readNote(name) {
  let t;
  try { t = await readOwn(P.projectDir(name), FILE, 'utf8'); } catch { return null; }
  const n = await ownNote(name, t, FILE);
  const text = x => typeof x === 'string' && x !== '';
  return n && ((n.op === 'rename' && text(n.from) && text(n.to)) || (['delete', 'add'].includes(n.op) && text(n.path))) ? n : {};
}

// a path of the note, the project's, no hidden one: { full, there: whether it is there, by its very name }, else null
async function placeOf(dir, rel) {
  try {
    const full = P.safeJoin(dir, rel), key = P.relKey(dir, full);
    P.refuseHidden(dir, rel, full, 'read');
    if (key !== rel || P.isProjectFile(key)) return null;
    const names = await fsp.readdir(path.dirname(full)).catch(() => []);
    return { full, there: names.includes(path.basename(full)) };
  } catch { return null; }
}

// the description changed by fn, written when that changes it -> whether it did
async function described(name, fn) {
  const pj = await P.readProject(name), was = JSON.stringify(pj);
  fn(pj);
  if (JSON.stringify(pj) === was) return false;
  await P.updateProject(name, now => { fn(now); });
  return true;
}
// (a description half taken back: its names of after, the file under its name of before; none listed twice)
const backTo = ({ from, to }) => pj => {
  renameEntries(pj, to, from);
  pj.files = pj.files.filter((f, i, all) => all.findIndex(x => x.path === f.path) === i);
};

/** The change of a file that a stop left halfway in the project `name` finished: its description says what is on the disk.
 *  -> the line that says it, or null (none, or nothing left to do). */
async function settleChange(name) {
  if (!await readNote(name)) return null;
  return P.lockProject(name, async () => {
    const n = await readNote(name);   // (one under way when it was looked at: done now)
    if (!n) return null;
    let line = null;
    if (n.op === 'delete') {
      const at = await placeOf(P.projectDir(name), n.path);
      if (at && !at.there && await described(name, pj => { deleteEntries(pj, n.path); })) line = changeFinished(name, n);
    } else if (n.op === 'add') {   // (not there when it was noted: written since, by one rename, its text whole)
      const at = await placeOf(P.projectDir(name), n.path);
      if (at?.there && await described(name, pj => { registerWritten(pj, n.path); })) line = changeFinished(name, n);
    } else if (n.op === 'rename') {
      const [a, b] = [await placeOf(P.projectDir(name), n.from), await placeOf(P.projectDir(name), n.to)];
      if (a && b && !a.there && b.there) {
        try { if (await described(name, pj => { renameEntries(pj, n.from, n.to); })) line = changeFinished(name, n); } catch (e) {
          // (its failure thrown, with the first one: the note stays, for the next time)
          try { await fsp.mkdir(path.dirname(a.full), { recursive: true }); await P.renameOver(b.full, a.full); } catch (x) { throw Object.assign(x, { first: e }); }
          line = changeTakenBack(name, n, e.code || e.message);
        }
      } else if (a && b && a.there && !b.there) await described(name, backTo(n));
    }
    await clear(name);
    return line;
  });
}

// ----- a command's change, whole
const store = () => ({ ...P, untrash });
/** The change `c` of the project `name` (core/whole-change.js) noted, then made, all of it or nothing: { tags }. */
export async function commitChange(name, c) {
  const change = readChange(c);
  if (!change) throw Object.assign(new Error('change: not a change of the project\'s files'), { status: 400 });
  return P.lockProject(name, async () => {
    const left = await settleCommand(name);   // (one left by a stop: before another takes its place)
    if (left) sayAtOpening(name, left);
    const written = await noteChange(name, { change }, COMMAND);
    try {
      const out = await applyChange(store(), name, change);
      if (written) await clear(name, COMMAND);
      return out;
    } catch (e) {
      if (written && !e?.notBack?.length) await clear(name, COMMAND);
      throw e;
    }
  });
}
// the change of a command that a stop left halfway settled -> the line that says it, or null
async function settleCommand(name) {
  const read = () => readOwn(P.projectDir(name), COMMAND, 'utf8').catch(() => null);
  if (await read() === null) return null;
  return P.lockProject(name, async () => {
    const text = await read();   // (one under way when it was looked at: done now)
    if (text === null) return null;
    const c = readChange((await ownNote(name, text, COMMAND))?.change);
    if (!c) { await clear(name, COMMAND); return null; }
    let r;
    try { r = await settleWhole(store(), name, c); } catch (e) { return changeUnsettled(name, c, e.code || e.message); }
    if (!r.keep) await clear(name, COMMAND);
    return r.line;
  });
}

// ----- a project's rename
const records = configRecords('project-renames.json', text => {
  let j = null;
  try { j = JSON.parse(text); } catch { /* none known */ }
  const ok = r => r && ['ws', 'from', 'to', 'key', 'ino'].every(k => typeof r[k] === 'string') && [r.via, r.id].every(x => x === null || typeof x === 'string');
  return { version: 1, renames: (Array.isArray(j?.renames) ? j.renames : []).filter(ok) };
});
const same = (a, b) => ['ws', 'from', 'to', 'ino'].every(k => a[k] === b[k]);

/** The notes of the renames of the workspace `ws` (its real folder). */
export const notedRenames = ws => records.read().renames.filter(r => r.ws === ws);
export const noteRename = r => records.change(s => { s.renames = [...s.renames.filter(x => !same(x, r)), r]; }).then(() => true, () => false);
export const forgetRename = r => records.change(s => { s.renames = s.renames.filter(x => !same(x, r)); }).catch(() => {});

// what the settling of a project's rename says, until that project opens: its name -> [lines]
const said = new Map();
export const sayAtOpening = (name, line) => { const k = name.toLowerCase(); said.set(k, [...(said.get(k) ?? []), line]); };

// the projects' renames left as they are, neither finished nor taken back (#10853): said at each opening of theirs until they are
// settled, of any project when the folder has the hidden name of a change of case, which no list shows
const unsettled = new Map();
const renameKey = ({ from, to }) => JSON.stringify([from, to]);
/** The rename `r` left as it is, `line` saying so, its folder named `at` (null: a hidden one). */
export const renameLeft = (r, at, line) => { unsettled.set(renameKey(r), { at, line }); };
// (settled since, by this process or another: its note is gone)
const stillLeft = k => {
  const noted = new Set(records.read().renames.map(renameKey));
  for (const r of unsettled.keys()) if (!noted.has(r)) unsettled.delete(r);
  return [...unsettled.values()].filter(u => u.at === null || u.at.toLowerCase() === k).map(u => u.line);
};
// a file's change whose settling failed: said, its note there still (#10853)
async function leftNoted(name, e) {
  const n = await readNote(name).catch(() => null);
  if (!n?.op) return null;
  const why = x => x.code || x.message.split('\n')[0];
  return changeLeft(name, n, e.first ? `${why(e.first)}; ${why(e)}` : why(e), (e.first ?? e).code);
}

/** What a stop left halfway settled as the project `name` opens: the workspace's renames, then its own note -> the lines
 *  the console says. */
export async function settleOnOpen(name) {
  await P.settleRenames().catch(() => {});
  const own = await settleChange(name).catch(e => leftNoted(name, e)), whole = await settleCommand(name).catch(() => null), k = String(name).toLowerCase(), lines = [...(said.get(k) ?? []), ...[whole ?? own].filter(Boolean)];   // (a command's step left with it: said by the command)
  said.delete(k);
  return [...lines, ...stillLeft(k)];
}

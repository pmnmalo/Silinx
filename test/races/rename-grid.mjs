// The grid of renames and deletions while the other works in the file (#12001, #12287): who renames or deletes it (an editor, the owner,
// both), what the other does in it at that moment (types, saves, types again, undoes, stops sharing), in an open tab or one just opened, something typed
// before by the one who renames, another program writing the file, a text or a drawing; each at moments around the rename. gridRun(cell, i, {
// moments, byCase (renamed by its case alone) }): one run, with how many times each word is on the disk. Imported after test/races/env.mjs.
//   OTHA, OTHB, OTHK: the other's words (OTHB after a save or the end of the sharing, OTHK before the one undone); REMA: what the one who renames typed first; GITA: another program's.
import { Run } from './search.mjs';
import { drawingModel } from '../../core/collab-model.js';

const WORDS = ['OTHA', 'OTHB', 'OTHK', 'REMA', 'GITA'], REMOVE_AT = 1600, NOT_HDL = f => !/\.vhdl?$/.test(f);

export const CELLS = [];
for (const kind of ['text', 'drawing']) for (const act of ['edRename', 'edDelete', 'ownRename', 'ownDelete', 'bothRename'])
  for (const tab of ['follows', 'opens']) for (const does of ['types', 'saves', 'again', 'undoes', 'stops']) for (const before of [false, true]) for (const prog of [false, true]) {
    if ((/^own/.test(act) && /saves|again|stops/.test(does)) || (act === 'bothRename' && /again|undoes|stops/.test(does))) continue;   // (an editor saves nothing, and does not stop it; the owner renames after)
    CELLS.push({ kind, act, tab, does, before, prog, id: [kind, act, tab, does, before ? 'typedBefore' : 'plain', prog ? 'program' : 'alone'].join('.') });
  }

const wait = ms => new Promise(res => { globalThis.setTimeout(res, ms); });
const editor = (p, d) => p.page.m['collab-editor'].editorOf(d);

const textIn = (p, d) => String(d.editor?.getValue?.() ?? JSON.stringify(editor(p, d)?.current() ?? ''));

// a word typed (at its start, `k` 1: its end), or a state of the drawing named so; false: the document cannot take it
function put(c, p, d, word, k) {
  if (!d || d.closed || !p.page.docs().includes(d)) return false;
  if (c.kind === 'text') {
    if (d.editor.readOnly?.()) return false;
    const at = k === 1 ? d.editor.getValue().length : 0;
    d.editor.type(at, at, `${word} `, 'input.type');
    return true;
  }
  const e = editor(p, d), m = e && !e.readOnly?.() ? e.current() : null;
  if (!m?.states?.[k]) return false;
  m.states[k].name = word;
  e.commit(m);
  return true;
}
function byProgram(c, text) {
  if (c.kind === 'text') return text.replace('here', 'GITA here');
  const m = JSON.parse(text);
  m.inputs = [...(m.inputs ?? []), { ...(m.inputs?.[0] ?? { width: 1 }), name: 'GITA' }];
  return JSON.stringify(m, null, 2);
}
// how many times each word is in the file that has it most ('open': in an open tab only; 'lost')
async function found(c, run, words) {
  const disk = await run.world.disk(), files = Object.keys(disk).filter(f => NOT_HDL(f) && !/^(build|\.trash)/.test(f)), out = {};
  const shown = [...run.people.values()].flatMap(p => p.page.docs().map(d => textIn(p, d)));
  for (const w of words) {
    const n = Math.max(0, ...files.map(f => (c.kind === 'text' ? disk[f].split(w).length - 1 : Number(disk[f].includes(w)))));
    out[w] = n || (shown.some(t => t.includes(w)) ? 'open' : 'lost');
  }
  return { words: out, files };
}

async function removal(c, run, { rem, oth, path, gap, r, byCase }) {
  const on = p => run.editorOn(p, path);
  const command = (p, op, id) => { const was = run.file; run.file = () => path; const q = run[op]({ id, op, who: p.name }, () => (byCase && op === '_rename' ? 0.1 : 0.9), p, () => {}); run.file = was; return q; };
  const remove = async () => {
    if (c.before) put(c, rem, await on(rem), 'REMA', 1);
    await command(rem, /Delete/.test(c.act) ? '_remove' : '_rename', 5);
  };
  const other = async () => {
    const d = await on(oth).catch(() => null);
    if (c.does === 'undoes') {
      r.kept = put(c, oth, d, 'OTHK', 0);
      await wait(900);
      if (!(r.did = put(c, oth, d, 'OTHA', 2))) return;
      await wait(500);
      if (oth.page.docs().includes(d)) try { (editor(oth, d) ?? d.editor).undo(); r.undid = true; } catch { /* its editor closed, or half of it done */ }
      if (!textIn(oth, d).includes('OTHA')) r.undid = true;
      return;
    }
    if (!(r.did = put(c, oth, d, 'OTHA', 0))) return;
    if (c.does === 'stops') {
      await oth.page.m['collab-share'].stopSharing();
      await wait(300);
      r.again = put(c, oth, d, 'OTHB', 2);
      await oth.page.saveAll().catch(() => {});
      return;
    }
    if (c.does !== 'types') {
      const s = oth.page.saveAll().catch(() => {});
      if (c.does === 'again') { await s; await wait(150); r.again = put(c, oth, d, 'OTHB', 2); await oth.page.saveAll().catch(() => {}); }
    }
    if (c.act === 'bothRename') await command(oth, '_rename', 6);
  };
  const program = async () => {
    const now = (await run.world.disk())[path], text = now ? byProgram(c, now) : now;
    if (!now) return;
    r.prog = text !== now;
    await run.world.write(path, text);
  };
  await run.go(async () => {
    await Promise.all([wait(REMOVE_AT).then(remove), wait(REMOVE_AT + gap - (c.does === 'undoes' ? 900 : 0)).then(other), c.prog ? wait(REMOVE_AT + 300).then(program) : null]);
  }, 60000);
  await run.go(null, 50000);   // (a question's answer comes late)
}

/** One run of a cell (CELLS'), its moment `i` of `moments`, from 0.6 s before the rename to 1.2 s after: { did, kept, again, undid, prog (what was
 *  done), seen (the words a deletion was made with), words, files, after (the words once each tab left was typed in and saved again), probe (those
 *  new words), ghost (the owner's tabs of files that are not there), asked, said, check (the search's own faults), err }. */
export async function gridRun(c, i, { moments = 48, seed = i, byCase = false } = {}) {
  const run = new Run(`g-${c.id}-${seed}${byCase ? '-case' : ''}`, [], {}), path = c.kind === 'text' ? 'notes.txt' : 'src/m.fsm.json', gap = -600 + Math.round(1800 * i / (moments - 1));
  const r = { c: c.id, i, gap, did: false }, mine = f => f?.startsWith(c.kind === 'text' ? 'notes' : 'src/m') && NOT_HDL(f);
  try {
    await run.start();
    const ana = run.people.get('Ana'), rui = run.people.get('Rui'), own = /^own/.test(c.act), rem = own ? ana : rui, oth = own ? rui : ana, t0 = ana.page.said.length;
    for (const p of [ana, rui]) for (const d of [...p.page.docs()]) if (d.path === path && c.tab !== 'follows' && p !== rem) await run.go(() => p.page.m.documents.closeDoc(d));
    if (c.before) await run.go(() => run.editorOn(rem, path));
    if (c.tab === 'follows') await run.go(() => run.editorOn(oth, path));
    await run.go(null, 4000);
    const { deleteFile } = rem.page.api;
    rem.page.api.deleteFile = (name, f, ...rest) => {
      const doc = f === path ? rem.page.doc() : null, text = doc && (c.kind === 'text' ? String(doc.getMap('files').get(path) ?? '') : JSON.stringify(drawingModel(doc, path)?.model ?? ''));
      if (f === path) r.seen = WORDS.filter(w => String(text).includes(w));
      return deleteFile(name, f, ...rest);
    };
    await removal(c, run, { rem, oth, path, gap, r, byCase });
    const words = ['OTHA', c.does === 'undoes' && 'OTHK', /again|stops/.test(c.does) && 'OTHB', c.before && 'REMA', c.prog && 'GITA'].filter(Boolean), at = await found(c, run, words);
    Object.assign(r, { words: at.words, files: at.files.filter(mine), ghost: ana.page.docs().map(d => d.path).filter(f => f && NOT_HDL(f) && !at.files.includes(f)) });
    r.asked = run.world.dialogs.filter(d => d.title === 'File Changed on Disk').map(d => `${d.page}:${d.answer}`);
    r.said = [ana, rui].map(p => p.page.said.slice(p === ana ? t0 : 0).map(l => l.text.slice(0, 160))
      .filter(t => !/^WARNING: (Project|Sharing) /.test(t) && /^(WARN|ERR)|kept|is in |undone|closed/.test(t) && /notes|m\.(late\.)?fsm|m_\d/.test(t)));
    if (c.does !== 'stops') await run.check();   // (the others follow it no longer)
    if ((own ? ['OTHA', 'OTHK'] : ['REMA']).some(w => at.words[w] > 0) && (await run.world.store.load('lab')).json.trusted !== false) run.world.fault('trust', 'the project is trusted with an editor\'s word');
    r.check = run.world.faults.splice(0).map(f => `${f.kind}: ${f.text.slice(0, 120)}`);
    // (each tab still open typed in and saved once more)
    r.probe = [];
    for (const d of ana.page.docs().filter(x => mine(x.path))) {
      const w = `PROBE${r.probe.length}`;
      if (!put(c, ana, d, w, 0)) { r.probe.push('readonly'); continue; }
      await run.go(null, 600);
      await run.go(() => ana.page.saveAll().catch(() => {}));
      await run.go(null, 9000);
      r.probe.push((await found(c, run, [w])).words[w]);
    }
    r.after = (await found(c, run, words)).words;
    if (run.world.faults.length) r.faults = run.world.faults.map(f => `${f.kind}: ${f.text.slice(0, 120)}`);
  } catch (e) { r.err = String(e.message).slice(0, 160); } finally { run.world?.close(); }
  return r;
}

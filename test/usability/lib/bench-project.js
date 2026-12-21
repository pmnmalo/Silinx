// Usability tests (#9253, area A): a project of today's model as a person goes through it, its devices on its bench
// (#6906, #7189): File ▸ New Project…'s three starts (Circuit, Single device of any Device Type, Multi-device), boards
// placed on the bench from its Parts panel, a device's row of the Design pane right-clicked (Properties…: its Id typed in
// the bench's side panel; Delete; Change…: another board), a module's (Move to Library, Make Local Copy, Move to ▸), the
// project's (Save Version…, Versions…: one restored), Edit ▸ Undo / Redo. Its document what the page and the disk show
// (the Design pane's every row, the project's files, its sources, the bench's devices and cables, the editor in front),
// checked after every step against what the step expects (`want`, exactly), with the console's lines it adds, and never a
// warning nor an error in the Errors and Warnings tabs.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ProjectSession, same } from './project-session.js';
import { projectActions, diagRows } from './project-actions.js';
import { circActions, CED } from './circ-actions.js';
import { tr } from './hdl-actions.js';
import { RUN } from './session.js';
import { BENCH_PATH, partNodeKind } from '../../../core/bench-doc.js';
import { partDef } from '../../../core/circuit-parts.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// (SILINX_USABILITY_RECORD=1: each step's document and lines printed, not checked: a new scenario's expectations written
// from what the interface does, then read and checked by hand)
export const RECORD = !!process.env.SILINX_USABILITY_RECORD;

/** The Design pane's every row (the project's first), as a person reads it: "label [Badge*] (meta)", indented by its depth. */
const allRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.closest('li')).map((r) => {
  let d = -1;
  for (let u = r.parentElement; u && u.id !== 'hier'; u = u.parentElement) if (u.tagName === 'UL') d++;
  const b = [...r.querySelectorAll('.badge')].map((x) => `[${x.textContent}${x.classList.contains('base') ? '*' : ''}]`);
  const meta = r.querySelector('.meta')?.textContent;
  return `${'  '.repeat(Math.max(0, d))}${r.classList.contains('top-mod') ? '▲' : ''}${r.querySelector('.lbl')?.textContent.trim()}${b.length ? ` ${b.join(' ')}` : ''}${meta ? ` ${meta}` : ''}`;
}));

/** A bench's devices (its parts a board or a chip runs on, not a circuit's: "label:type") and its cables ("a-b"). */
export function benchDevices(bench) {
  return { devices: (bench?.parts || []).filter((p) => { const k = partNodeKind(p, partDef(p.type)); return k && k !== 'circuit'; }).map((p) => `${p.label || p.id}:${p.type}`),
    cables: (bench?.cables || []).map((c) => `${c.a}-${c.b}`) };
}

// a drawing's line ("bench.circ.json: …") and a check's warning or error ('WARNING:Circuit - "bench.circ.json": …'): its
// file's part, which the console does not translate
const FILE_PART = /^((?:WARNING|ERROR):\S+ - "[^"]+": |\S+\.json: )/;
/** A console line's file part and its message ([null, line] when it has none). */
export const fileSplit = (line) => { const m = FILE_PART.exec(line); return m ? [m[1], line.slice(m[1].length)] : [null, line]; };

/** The project as the page and the disk have it. */
async function benchDoc(page, env) {
  const name = await page.eval(() => window.Silinx.project?.name ?? null);
  if (await page.eval(() => !document.documentElement.hasAttribute('data-no-project'))) await page.leftTab('design').catch(() => {});
  const doc = { name, rows: await allRows(page).catch(() => []), active: await page.eval(() => window.Silinx.active?.id ?? null), diags: await diagRows(page) };
  if (!name) return doc;
  const pj = await env.server.api('GET', `/api/projects/${encodeURIComponent(name)}`);
  const bench = JSON.parse(await fsp.readFile(path.join(env.server.workspace, name, BENCH_PATH), 'utf8').catch(() => '{}'));
  return {
    ...doc, top: pj.top || '', tree: [...pj.fileTree].sort(), files: pj.files.map((f) => `${f.path}:${f.role}`).sort(), ...benchDevices(bench),
  };
}

function benchActions(page, env) {
  const L = (list) => tr(page, list);
  const c = circActions(page);
  const a = {
    ...projectActions(page, env), circ: c,
    getDoc: () => benchDoc(page, env),

    /** File ▸ New Project…: its start's card (circuit, single, multi), a single device's Device Type, its name (a
     *  circuit's `template`: an example it starts from), Next >, Finish; the project open. */
    async newProject({ start, name, type = null, template = null }) {
      const [fileL, itemL, nextL, finishL] = await L(['File', 'New Project…', 'Next >', 'Finish']);
      await page.menu(fileL, itemL);
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project\'s Start with' });
      await page.click(`.dlg-overlay .kind-card[data-start=${start}] input`);
      if (type) await page.fill('.dlg-overlay .board-type', type);
      await page.dialogButton(nextL);
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
      await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
      if (template) await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
      await page.dialogButton(nextL);
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
      const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent);
      await page.dialogButton(finishL);
      await page.waitNoDialog();
      // (its bench, or a processor's starter program, opened in front)
      await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row') && window.Silinx.active, [name], { what: `project ${name} open`, timeout: 30000 });
      return summary;
    },
    /** A row's menu (the Design pane's), its item `item` clicked; `sub`: an item of the submenu it opens. */
    async rowMenu(label, item, sub = null) {
      const [itemL, subL] = await L([item, sub || '']);
      await page.leftTab('design');
      await page.treeRow('#hier', label, { right: true, exact: true });
      await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((m) => m.textContent.trim().startsWith(t)), [itemL], { what: `${item} in ${label}'s menu` });
      await page.click('body > .menu-popup .mi', { text: itemL });
      if (sub) {
        await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((m) => m.textContent.trim() === t), [subL], { what: `${sub} in ${item}` });
        await page.click('body > .menu-popup .mi', { text: subL });
      }
    },
    /** The bench opened from the project's row (a double-click), its circuit drawn. */
    async openBench() {
      await page.leftTab('design');
      await page.dblclick('#hier .row[data-key="project"] .lbl');
      await page.waitFor((ed) => document.querySelector(`${ed} .circ-world`)?.getScreenCTM(), [CED], { what: 'the bench drawn' });
    },
    /** A board from the bench's Parts panel, placed by a click at the grid point (x, y): the device `label` on the bench, its
     *  row in the Design pane (a lone FPGA's the device's, `lone`), the command done. */
    async placeBoard(type, x, y, label, { lone = false } = {}) {
      await c.place(type, x, y);
      await page.waitFor((l, one) => !!document.querySelector(one ? '#hier .row[data-key="device"]' : `#hier .row[data-key$=":${l}"]`) && window.SilinxApp.history.settled(), [label, lone], { what: `${label}'s row`, timeout: 20000 });
      // (the bench's line, said once its part is saved)
      await page.waitFor((l) => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.includes(`(${l}).`) && /: .*\(/.test(x.textContent)), [label], { what: `${label} said on the bench`, timeout: 20000 });
    },
    /** A device's Properties… (its row's): its Id typed in the bench's side panel, Enter; the console's line said. */
    async renameDevice(label, to) {
      await a.rowMenu(label, 'Properties…');
      await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`), [CED], { what: `${label}'s Properties`, timeout: 30000 });
      await page.eval(({ ed, to }) => { const i = document.querySelector(`${ed} .circ-node-in[data-prop=id]`); i.value = to; i.dispatchEvent(new Event('change', { bubbles: true })); }, { ed: CED, to });
      await page.waitFor((ed, t) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`)?.value === t && window.SilinxApp.history.settled(), [CED, to], { what: `${label} renamed ${to}`, timeout: 30000 });
    },
    /** A device's row's Delete (its question, when its folder holds sources, answered Delete). */
    async deleteDevice(label) {
      await a.rowMenu(label, 'Delete');
      const [delL] = await L(['Delete']);
      await sleep(300);
      if (await page.eval(() => !!document.querySelector('.dlg-overlay'))) await page.dialogButton(delL);
      await page.waitNoDialog();
      await page.waitFor((l) => !document.querySelector(`#hier .row[data-key$=":${l}"]`) && window.SilinxApp.history.settled(), [label], { what: `${label} deleted`, timeout: 20000 });
    },
    /** A device's row's Change…: the board chosen in its dialog's first field, Change; its command done. */
    async changeDevice(label, board) {
      await a.rowMenu(label, 'Change…');
      const [okL] = await L(['Change']);
      await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
      await page.fill('.dlg-overlay .form-grid select', board);
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .chg-lines li'), [], { what: 'what changes' });
      await page.click('.dlg-overlay button', { text: okL });
      await page.waitNoDialog();
      await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'Change Device done', timeout: 60000 });
    },
    /** A module's row's Move to Library, Make Local Copy, or Move to ▸ a place; its command done. */
    async moduleMove(label, item, sub = null) {
      await a.rowMenu(label, item, sub);
      await sleep(300);
      await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: `${item} done`, timeout: 30000 });
    },
    /** The project's row's Save Version…: its name typed, OK. */
    async saveVersion(project, name) {
      await a.rowMenu(project, 'Save Version…');
      const [dlgL, okL] = await L(['Save Version', 'OK']);
      await page.waitDialog(dlgL);
      await page.fill('.dlg-overlay input[type=text]', name);
      await page.dialogButton(okL);
      await page.waitNoDialog();
    },
    /** The project's row's Versions…: the version `n`'s row clicked, Restore Project. */
    async restoreVersion(project, n) {
      await a.rowMenu(project, 'Versions…');
      const [restoreL] = await L(['Restore Project']);
      await page.waitFor(() => document.querySelectorAll('.dlg-overlay table.versions tbody tr').length && !document.querySelector('.dlg-overlay [data-loading]'), [], { what: 'the versions listed' });
      const i = await page.eval((v) => [...document.querySelectorAll('.dlg-overlay table.versions tbody tr')].findIndex((r) => r.cells[0].textContent === String(v)), n);
      await page.click('.dlg-overlay table.versions tbody tr', { index: i });
      await page.dialogButton(restoreL);
      await page.waitNoDialog();
      await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'restored', timeout: 30000 });
    },
  };
  return a;
}

const kit = (env) => ({ actions: (page) => benchActions(page, env), invariants: () => ({}), hdlErrors: () => [], detached: () => [], dangling: () => [] });

export class BenchSession extends ProjectSession {
  constructor(page, env, opts) { super(page, env, { ...opts, kit: kit(env) }); }

  /** The project once its edits are saved (each open document's autosave done: its tab no longer marked changed), and it
   *  stops changing: the project's files are read from the disk. */
  async settled() {
    // (an edit marks its tab changed a moment after it, and its autosave writes it 800 ms later: the project the same, and
    // nothing left to save, for 600 ms)
    const saving = () => this.page.eval(() => !!document.querySelector('.tab.dirty') || !!window.Silinx.active?._flush || !!window.Silinx.active?._saving);
    let d = await this.a.getDoc(), since = Date.now();
    for (const t0 = Date.now(); Date.now() - since < 600;) {
      if (Date.now() - t0 > 20000) throw new Error('the project not settled: its open documents not saved');
      await new Promise((r) => setTimeout(r, 150));
      const e = await this.a.getDoc();
      if (await saving() || JSON.stringify(d) !== JSON.stringify(e)) { d = e; since = Date.now(); }
    }
    // (`quiet`: warnings this computer's speed makes, RegExps, never the project's: left out of its state)
    return this.quiet?.length && d?.diags ? { ...d, diags: { ...d.diags, warnings: d.diags.warnings.filter((w) => !this.quiet.some((x) => x.test(w))) } } : d;
  }

  /** A step: `run()` through the interface; then its document against `want` (each of its keys exactly: rows, tree,
   *  files, top, devices, cables, active, name), the Errors and Warnings tabs exactly `errors` and `warnings` (none but
   *  those, in English: translated as the page shows them; no error by default: a drawing half wired may have some), and the console's lines it added exactly `lines` (in English,
   *  translated as the page shows them; `ignore`: lines a known bug adds, left out: strings, or RegExps of them in any language). */
  async act(name, args, run, { want = {}, lines = [], errors = [], warnings = [], changes = true, expect, ignore = [] } = {}) {
    if (RECORD) {
      const n = await this.page.eval(() => document.querySelectorAll('#console-log .ln').length);
      this.steps.push({ name, args });
      await run();
      const d = await this.settled();
      this.docs.push(d);
      const got = await this.page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => t.trim()), n);
      console.log(`RECORD ${this.title} | ${name} ${JSON.stringify(args)}\n${JSON.stringify({ ...d, lines: got }, null, 1)}`);
      return d;
    }
    return super.act(name, args, run, {
      model: false, lines, changes, ignore,
      expect: async (after, before) => {
        // (a RegExp of `ignore`: a warning this computer's speed makes, left out of the Warnings tab's too)
        const res = ignore.filter((x) => x instanceof RegExp), diags = { ...after.diags, warnings: after.diags.warnings.filter((w) => !res.some((x) => x.test(w))) };
        same(diags, { errors: await this.trs(errors), warnings: await this.trs(warnings) }, 'the Errors and Warnings tabs');
        for (const [k, v] of Object.entries(want)) same(after[k], k === 'rows' ? await this.shown(v) : v, k);
        if (expect) await expect(after, before);
      },
    });
  }

  /** The console's lines from `n` on, but those a RegExp of `skip` matches (a known bug's, said in any language). */
  async lines(n, lines, skip = []) {
    // (null: a step whose lines its `expect` checks, a long run's log)
    if (lines === null) return;
    const res = skip.filter((x) => x instanceof RegExp);
    if (!res.length) return super.lines(n, lines, skip);
    const all = await this.page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => t.trim()), n);
    return super.lines(n, lines, all.filter((l) => res.some((r) => r.test(l))));
  }

  /** What a step's document `d` holds that a later one must give again (Undo's, a restored version's). */
  static had(d, keys = ['rows', 'tree', 'files', 'top', 'devices', 'cables']) { return Object.fromEntries(keys.map((k) => [k, d[k]])); }

  async shown(rows) {
    if (RUN.lang === 'en') return rows;
    const [lib, missing, primitive] = await tr(this.page, ['Library', '(missing)', '(primitive)']);
    return (await super.shown(rows)).map((r) => r.replace('Library (lib/)', `${lib} (lib/)`).replace(/ \(missing\)$/, ` ${missing}`).replace(/ \(primitive\)$/, ` ${primitive}`));
  }

  /** Lines in the page's language: a drawing's line ("bench.circ.json: …") and a check's warning or error
   *  ('WARNING:Circuit - "bench.circ.json": …') translated as the console does, their file apart. */
  async trs(list) {
    // (a RegExp, a known bug's line to leave out: as it is)
    if (list.some((x) => x instanceof RegExp)) {
      const strs = await this.trs(list.filter((x) => !(x instanceof RegExp)));
      return list.map((x) => (x instanceof RegExp ? x : strs.shift()));
    }
    const said = await tr(this.page, list);
    const rest = list.map((l, i) => { const [f, m] = fileSplit(l); return said[i] === l && f ? m : null; });
    const more = await tr(this.page, rest.map((r) => r ?? ''));
    return said.map((x, i) => (rest[i] != null ? `${list[i].slice(0, list[i].length - rest[i].length)}${more[i]}` : x));
  }
}

// The class's page (#9238): Silinx opened at …/#class, in a browser tab of its own, with no project: a teacher follows
// several students' shared projects at once (core/collab-class.js), a row each (core/collab-class-view.js), read only and
// always among the followers the student sees. The students' links are pasted or read from a file (Add Links…, Open List…)
// and written only to the file the user saves (Save List…) and, for a reload, to this tab's sessionStorage: they are the
// projects' keys, never in the console, an address or this browser's kept storage. A row opens its project in the ordinary
// follow page, in another tab (web/js/collab-class-tab.js). Every message in the console, under this page.
//   startClass(): app.js's start-up at …/#class
import { h, splitter, popupMenu, longPressMenu, downloadText, setActionRunner } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { t } from './i18n.js';
import { prefKey } from './prefs.js';
import { statusLine } from './status-line.js';
import { clearConsole, showConsolePage } from './console.js';
import { collabLog } from './collab-log.js';
import { relayOk, notHere } from './collab-share.js';
import { ownerFound } from './collab-meet.js';
import { addLinksDialog, agreeDialog, newLinkDialog, pickList } from './collab-class-dialogs.js';
import { CLASS_HASH, openStudentTab } from './collab-class-tab.js';
import { followClass } from '/core/collab-class.js';
import { parseClass, classText } from '/core/collab-class-list.js';
import { CLASS_ORDERS, CLASS_STATES, classOrder, classCounts, runShown, ago, didText } from '/core/collab-class-view.js';
import { parseFollowLink, followLink } from '/core/collab-link.js';

const KEY = prefKey('silinx.collab.class');   // (this tab's list, from a page's end to its reload)
const LIST = 'class.txt';
const HOLD_MS = 5000, AGO_MS = 5000;
const MARK = { running: '…', ok: '✓', warn: '⚠', err: '✗' };
const here = () => location.href.split('#')[0];

let cls = null, page = null;
const agreed = { name: null, relays: new Set(), servers: new Set() };   // (what the user agreed to, once for each)

/** The class's page in place of the project's. */
export function startClass() {
  document.documentElement.dataset.class = '';
  delete document.documentElement.dataset.starting;
  document.title = t('Silinx · Class');
  document.getElementById('titlebar').append(h('h1', { class: 'class-title' }, 'Silinx · Class'));
  // (no project here, so no history of its commands)
  setActionRunner((label, fn) => fn());
  document.querySelectorAll('#console-tabs .tab').forEach(tab => {
    tab.addEventListener('click', () => showConsolePage(tab.dataset.page));
    tab.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tab.click(); } });
  });
  document.getElementById('console-clear').addEventListener('click', clearConsole);
  const split = document.getElementById('h-split');
  splitter(split, document.getElementById('console-wrap'), { dir: 'v', min: 60, max: 700, invert: true, storageKey: 'xl.consoleH', step: 10, title: 'Drag to resize the panel (↑ ↓ with the keyboard)' });
  page = mountClass();
  split.before(page.el);
  // (another link given in this tab's address: opened as at start-up)
  addEventListener('hashchange', () => { if (location.hash !== CLASS_HASH) location.reload(); });
  // (the rooms left at once, not when their connections time out: the user is not in them twice after a reload; a page the
  // browser kept, shown again: loaded again, as it was)
  addEventListener('pagehide', () => { keep(); cls?.close(); });
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  const kept = taken();
  if (kept) {
    agreed.name = kept.name;
    for (const what of ['relays', 'servers']) kept[what].forEach(x => agreed[what].add(x));
    add(kept.list);
  }
  page.draw();
}

// the list kept for a reload of this tab, as collab-resume.js keeps a follow: taken once, by a reload only
function keep() {
  try {
    if (!cls?.students().length) { sessionStorage.removeItem(KEY); return; }
    sessionStorage.setItem(KEY, JSON.stringify({ name: agreed.name, relays: [...agreed.relays], servers: [...agreed.servers], list: classText(cls.students()) }));
  } catch { /* no storage: not resumed */ }
}
function taken() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return kept && performance.getEntriesByType('navigation')[0]?.type === 'reload' ? kept : null;
  } catch { return null; }
}

// why a link cannot be followed from this page (null: it can)
async function refusal(link) {
  const l = parseFollowLink(link);
  if (l.relay) return await relayOk(l.relay) ? null : notHere(l.relay);
  if (l.via === 'host') return l.host ? null : 'its link has no owner\'s key: it was made by an earlier Silinx';
  const at = new URL(l.base).host;
  // (a Silinx server's own room: this page connects to its own server only)
  return !api.standalone && at === location.host ? null : `it is shared on the Silinx at ${at}: open the class there`;
}

const problem = text => collabLog(`WARNING: Follow a class: ${text}.`, 'warn');

/** The students of a list followed too, once the user agreed: how many. `have`: the rooms not to follow again. */
async function add(text, { have = cls?.rooms() ?? [] } = {}) {
  const { students, problems } = parseClass(text, { have });
  for (const p of problems) problem(`line ${p.line}: ${p.message}`);
  const ok = [];
  for (const [i, s] of students.entries()) {
    const why = await refusal(s.link);
    if (why) problem(`${s.label || `student ${i + 1}`}: ${why}`); else ok.push(s);
  }
  if (!ok.length) { if (!problems.length && !students.length) problem('the list has no link'); return 0; }
  if (!await agreeDialog(ok, agreed)) return 0;
  const edits = ok.filter(s => s.edit).length;
  if (edits) collabLog(`Follow a class: ${edits} editors' link(s) followed read only.`, 'info');
  cls ??= followClass({ user: { name: agreed.name }, hosted, onChange: () => page.draw() });
  cls.add(ok);
  page.draw();
  return ok.length;
}

// a room its owner's page hosts: the owner found at the meeting point, now and each time the connection is lost
async function hosted(link) {
  const ws = await ownerFound(link, 0);
  return { WebSocket: ws, transport: ws.rejoin };
}

function openStudent(id) {
  const s = cls.student(id);
  if (!s) return;
  // (at this Silinx's own address, whatever the link's)
  const l = parseFollowLink(s.link);
  if (!openStudentTab(followLink(here(), l.room, l.key, l.via, null, l.relay ?? null, l.host ?? null, l.owner ?? null))) {
    problem('the browser did not open the student\'s project: allow this page to open tabs');
  }
}

async function newLink(id) {
  const s = cls.student(id), text = s && await newLinkDialog(s.label);
  if (!text) return;
  // (a single link: the row's name kept)
  const others = cls.rooms().filter(r => r !== s.id);
  const link = parseClass(text, { have: others }).students[0];
  if (link && link.id === s.id) { cls.retry(id); return; }
  const n = await add(link ? classText([{ label: s.label, link: link.link }]) : text, { have: others });
  if (n) { await cls.remove(id); page.draw(); }
}

async function openList() {
  let text;
  try { text = await pickList(); } catch (e) { problem(e.message); return; }
  if (text !== null) await add(text);
}

function saveList() {
  const students = cls.students();
  downloadText(LIST, classText(students));
  collabLog(`Follow a class: the list of ${students.length} student(s) saved as ${LIST}. It has the links to their projects: whoever has it can follow them.`, 'info');
}

const menuItems = r => [
  { label: 'Open Project', action: () => openStudent(r.id) },
  { label: 'Try Again', disabled: !['lost', 'ended', 'failed'].includes(r.state), action: () => cls.retry(r.id) },
  { label: 'New Link…', action: () => newLink(r.id) },
  '-',
  { label: 'Remove', action: () => { said.delete(r.id); return cls.remove(r.id); } },
];

// what the console says of a row: why it is not followed, once for each reason, and its return
const said = new Map();
function tell(r) {
  const before = said.get(r.id), who = r.label || 'a student';
  if (r.state === 'following') { if (before) { said.delete(r.id); collabLog(`Follow a class: ${who} is followed again.`, 'info'); } return; }
  if (!r.reason || !['lost', 'ended', 'failed'].includes(r.state) || before === r.reason) return;
  said.set(r.id, r.reason);
  collabLog(`${r.state === 'ended' ? '' : 'WARNING: '}Follow a class: ${who}: ${r.reason}.`, r.state === 'ended' ? 'info' : 'warn');
}

const COLUMNS = ['Student', 'Project', 'File open', 'Last activity', 'Last run', 'In it'];

function mountClass() {
  const button = (name, label, ic, title, onclick) => h('button', { type: 'button', class: 'asm-btn asm-wide', 'data-cmd': name, title, onclick }, icon(ic), h('span', {}, label));
  const save = button('save-list', 'Save List…', 'save', 'Save the students and their links to a text file', saveList);
  const sort = h('select', { class: 'asm-select', 'aria-label': 'Sort', 'data-field': 'sort', onchange: () => { heldAt = 0; draw(); } },
    ...Object.entries(CLASS_ORDERS).map(([id, label]) => h('option', { value: id }, label)));
  const body = h('tbody', {});
  const table = h('table', { class: 'ex-table class-table' }, h('thead', {}, h('tr', {}, ...COLUMNS.map(c => h('th', { scope: 'col' }, c)), h('th', { scope: 'col', 'aria-label': 'Commands' }))), body);
  const line = statusLine();
  const el = h('div', { id: 'class-page', class: 'asm-editor ex' },
    h('div', { class: 'asm-toolbar ex-bar' }, h('div', { class: 'asm-group' },
      button('add-links', 'Add Links…', 'add', 'Follow the students whose links you paste', async () => { const text = await addLinksDialog(); if (text) await add(text); }),
      button('open-list', 'Open List…', 'open', 'Follow the students of a text file, one a line with their link', openList),
      save), h('div', { class: 'asm-spacer' }), h('label', { class: 'class-sort' }, h('span', {}, 'Sort:'), sort)),
    h('div', { class: 'ex-main' }, h('div', { class: 'ex-page' }, table)), line.el);

  // (the rows stay where they are while the pointer or the keyboard is on them: none moves under a click)
  let heldAt = 0;
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'focusin']) table.addEventListener(ev, () => { heldAt = Date.now(); });
  const shown = new Map();   // id -> { tr, cells, row }

  const make = id => {
    const x = { row: null };
    const menu = (left, top) => popupMenu(menuItems(x.row), left, top);
    const name = h('button', { type: 'button', class: 'class-open', title: 'Open the project in a tab of its own, read only' });
    const dot = h('span', { class: 'class-dot', 'aria-hidden': 'true' });
    const cells = COLUMNS.map((c, i) => h('td', { 'data-column': c, 'data-label': t(c), 'data-no-i18n': '' }, i ? null : [dot, name]));
    const more = h('button', { type: 'button', class: 'asm-btn class-more', title: 'Commands', 'aria-label': 'Commands', 'aria-haspopup': 'menu',
      onclick: e => { e.stopPropagation(); const r = more.getBoundingClientRect(); menu(r.left, r.bottom); } }, '⋮');
    const again = h('button', { type: 'button', class: 'asm-btn asm-small', 'data-cmd': 'try-again', onclick: e => { e.stopPropagation(); cls.retry(id); } }, 'Try Again');
    const tr = h('tr', { class: 'ex-test', 'data-student': id, onclick: () => openStudent(id), oncontextmenu: e => { e.preventDefault(); menu(e.clientX, e.clientY); } }, ...cells, h('td', { class: 'class-commands' }, again, more));
    longPressMenu(tr);
    return Object.assign(x, { tr, cells, name, again });
  };
  const put = (node, text, title = '') => { if (node.textContent !== text) node.textContent = text; if (node.title !== title) node.title = title; };
  const fill = (x, r, now) => {
    x.row = r;
    const [, project, file, active, run, who] = x.cells, last = runShown(r.runs), inIt = r.state === 'following';
    if (x.tr.dataset.state !== r.state) x.tr.dataset.state = r.state;
    if (x.name.textContent !== (r.label || '…')) x.name.textContent = r.label || '…';
    put(project, r.project ?? '–', r.top ?? '');
    // (the editor's lines count from 0)
    put(file, r.file ? `${r.file}${Number.isInteger(r.line) ? ` : ${r.line + 1}` : ''}` : '–');
    put(active, r.at === null ? '–' : t(ago(r.at, now)), t(didText(r.did)));
    put(run, last ? `${MARK[last.mark]} ${last.label ? t(last.label) : last.id}` : '–');
    run.dataset.mark = last?.mark ?? '';
    // (in it: the student, the others, and the user)
    put(who, inIt ? t(`${1 + r.others.length} + you`) : t(CLASS_STATES[r.state]), inIt ? r.others.join(', ') : r.reason ? t(r.reason) : '');
    x.again.hidden = !['lost', 'ended', 'failed'].includes(r.state);
  };
  function draw() {
    const rows = cls?.rows() ?? [], now = Date.now();
    for (const [id, x] of shown) if (!rows.some(r => r.id === id)) { x.tr.remove(); shown.delete(id); }
    for (const r of rows) {
      tell(r);
      if (!shown.has(r.id)) { shown.set(r.id, make(r.id)); body.append(shown.get(r.id).tr); }
      fill(shown.get(r.id), r, now);
    }
    if (now - heldAt >= HOLD_MS) classOrder(rows, sort.value).forEach((r, i) => { const { tr } = shown.get(r.id); if (body.children[i] !== tr) body.insertBefore(tr, body.children[i] ?? null); });
    save.disabled = !rows.length;
    table.hidden = !rows.length;
    line.set(classCounts(rows));
  }
  setInterval(draw, AGO_MS);
  return { el, draw };
}

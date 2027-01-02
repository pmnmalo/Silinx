// Share Project…'s live sharing (#3181; a copy or live: web/js/share-how.js, #3698): the owner shares the open project
// live, read only, through the relay of Silinx's server (server/collab-relay.js). Its files go into a Yjs document (core/collab-doc.js), kept as the project changes: what
// the page saves, renames, deletes, the project's settings, and what another process changes on disk (#2843); the
// editor in front and its cursor go into the owner's awareness. The link (core/collab-link.js) carries the room and
// its key, so the relay sees nothing of the project. The followers are shown in the toolbar (collab-presence.js),
// their coming and going in the console; Stop Sharing closes the room for them all. Opening another project stops
// sharing too. The browser edition, which has no relay, hosts the room in the owner's page (#3227, collab-host.js):
// each follower finds it at the public meeting point (collab-meet.js: the link carries the owner's key) when they open
// the link (no codes exchanged by hand, nor an add-a-user step, #5868). Editors (#3182, phase 2): its editors' link (a link of its own, #3996) signs
// their changes; the page's open text editors are bound live to the document (collab-bind.js), and what an editor
// changes in a text file is written to the disk, anything else undone from it (the disk is the owner's); through the
// import gate, the project untrusted from an editor's first change (#3355). Its drawings edited live (#3183): each one a
// structure of its own in the document (core/collab-model.js), its open editor bound to it (collab-drawing.js); what an
// editor changes in one is written to the disk (through the gate too) and its HDL generated again, as the page's own
// changes are. Its connection to the relay lost (#3835), the room is resumed on its own: "Reconnecting…" in the toolbar
// meanwhile, the loss and the return in the console; its followers keep it as it was, and get what changed once back.
// How it reaches each follower (#4643, core/collab-paths.js): its mode (via the Cloudflare relay, peer to peer, via a
// Silinx server's relay) and each follower's path (P2P or Relay), in the presence (the Collaboration tab shows them),
// drawn again when a path changes; never a console line for it (many followers would flood it).
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S, app, history } from './app.js';
import { copyText } from './clipboard.js';
import { prefKey } from './prefs.js';
import { collab } from './collab-state.js';
import { renderPresence, setPresenceCommands, setPresenceRoles } from './collab-presence.js';
import { shown, textTag } from '/core/text-tag.js';
import { withoutSerials } from '/core/usb-id.js';
import { projectDoc, publishProject, putFile, docFile, putProject, sharedPath, watchDoc, editablePath, gateEdit, moveFile, noteDisk, diskText, isShared } from '/core/collab-doc.js';
import { whyNotWritten } from '/core/collab-shared.js';
import { applyEdits, editQueue, ownSaves } from '/core/collab-files.js';
import { lateEdits } from '/core/collab-late.js';
import { isTrusted, markEditedByEditor, untrustedNotice } from '/core/trust.js';
import { trustAction } from './console.js';
import { selectionOfDoc } from './collab-select-draw.js';
import { keepBound, unbindAll } from './collab-bind.js';
import { keepDrawingsBound, unbindDrawings, editorOf, modelOf } from './collab-drawing.js';
import { liveDrawing, drawingText, sameDrawing, drawingModel, drawingPathsOf, pruneDrawing, syncDrawing, revertDrawing, withView, putDrawing } from '/core/collab-model.js';
import { foldName } from '/core/fold-name.js';
import { shareRoom, colorOf } from '/core/collab-client.js';
import { followLink, relayUrl, relayAddress, withTop, workersRelay } from '/core/collab-link.js';
import { shareMode, hostedPaths, withPaths } from '/core/collab-paths.js';
import { newHostKey, hostKeyOf } from '/core/collab-meet.js';
import { ownerRecord, restoredDoc } from '/core/collab-resume.js';
import { waitingOf, takeUp } from '/core/collab-waiting.js';
import { keepOnReload, forgetRecord } from './collab-resume.js';
import { linkField } from './link-field.js';
import { SHARE_WIDTH, howRow, shareTitle } from './share-how.js';
import { ownerActivity } from './collab-activity.js';
import { shareVersions } from './collab-versions.js';
import { putTwoFiles, twoFilesText } from '/core/collab-versions.js';
import { TRACK_MS, soon, trackOnEvents } from '/core/collab-pace.js';
import { collabLog } from './collab-log.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';

export const NAME_KEY = prefKey('silinx.collab.name');
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const keepName = n => { try { localStorage.setItem(NAME_KEY, n); } catch { /* this page only */ } };
// the browser edition's relay (#3227): another Silinx's, that lets this site in, among the site's (its address, its key),
// this browser's (web/js/relay-setting.js)
/** The relays this Silinx's pages may share and follow through (their Content-Security-Policy's too): the site's, set
 *  when it is built, or config.json's relay.relays. */
export const relaysHere = async () => { try { return (await api.collabRelays?.()) || []; } catch { return []; } };
/** A relay this page may use (#4543): one of this Silinx's, or, on the site, any Cloudflare Worker's (its CSP's). */
export const relayOk = async r => (api.standalone && workersRelay(r)) || (await relaysHere()).includes(r);
/** Why a relay is refused here. */
export const notHere = r => `the relay at ${new URL(r).host} is not among this Silinx's relays (${api.standalone ? 'the site\'s, set when it is built, or a Cloudflare Worker\'s, https://….workers.dev' : 'config.json\'s relay.relays'})`;
/** The name of a participant, as the others see it (trimmed, at most 40 characters). */
export const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 40);

let share = null;   // { name, session, doc, link, editLink, restore, orig, timer, known: Map<client, name>, view, hosted (a room of the page's), bound, unwatch,
const RESUME_SETTLE_MS = 30_000;   // (a share resumed: the time its followers have to be seen again, #4759)
                    //   bases (a drawing's text last put into its structure, #3183), drawn (its drawings bound), drawing (their writes, one after the other) }

/** Share Project…'s window, live (#3996): one window, the name on it (filled with the last one, the cursor in it; once
 *  shared, shown, not a field: #4073), Start Sharing, then the viewers' and the editors' links in the same window, each
 *  made by its Generate (#4073; kept for the share's later windows; Generate View-Only, Generate Edit Link, #4576, #4613), hidden
 *  (link-field.js: Generate, Copy, Show, Show QR Code, in a row below a box as tall as the link); Stop Sharing, Close (Show Sharing Link…: the toolbar's Sharing menu's). Share Module… (`module`, #3631): the
 *  same, that module's source opened (the followers follow it), the links opening on it (`view`: its copy's, the way
 *  switched, #3698). Resolves to the viewers' link once closed (null: not shared). */
export async function shareProjectDialog({ module = null, view = null, via = undefined, shown = null } = {}) {
  if (!S.project) return null;
  const action = shareTitle(module);
  // (a page opened from a file has no address the followers could open: the site's has, #3227)
  if (!share && location.protocol === 'file:') { collabLog(`ERROR: ${action}: a Silinx opened from a file has no address that others can open; open Silinx from its site to share a project.`, 'err'); return null; }
  if (share && module) await (await import('./link-open.js')).showModule(module, true);
  const input = h('input', { type: 'text', value: share?.name || savedName(), 'data-field': 'name', maxlength: 40, style: { width: '100%' } });
  const nameShown = h('div', { class: 'collab-name', 'data-no-i18n': '' });
  const nameBox = h('div', { class: 'collab-name-box' }, input, nameShown);
  const nameErr = h('div', { class: 'wiz-error collab-name-error' });
  // (the browser edition: this page hosts the room, its followers met at the Cloudflare relay set up in the
  // Collaboration tab, #4543, #4574, or peer to peer, no relay, at the public meeting point, #3227: two
  // of the Share: row's choices, the one chosen explained below it, #4634)
  const ways = api.collab ? null : (await import('./share-via.js')).viaPart({ ...(via ? { via } : {}), changed: () => draw() });
  // the links, hidden: the viewers' and the editors', each made by its Generate (#3996, #4073: different links, the
  // editors' with the room's signing key)
  const linkOf = role => (share ? (module ? withTop(role === 'edit' ? share.editLink : share.link, module) : role === 'edit' ? share.editLink : share.link) : null);
  const made = role => { if (!share) return null; share.made[role] = true; return linkOf(role); };
  // (their buttons in a row below boxes as tall as the links, before Generate as tall as the links it makes, #4576)
  const viewer = linkField({ field: 'link', label: 'Generate View-Only', row: true, expected: () => linkOf('view')?.length, onCopy: l => copyLink(l), generate: async () => made('view') });
  const editor = linkField({ field: 'edit-link', label: 'Generate Edit Link', row: true, expected: () => linkOf('edit')?.length, onCopy: l => copyEditorLink(l), generate: async () => made('edit') });
  const about = h('p', { class: 'collab-about' });
  const hostedNote = h('p', { class: 'collab-hosted' }, 'This page hosts it: its followers find it when they open the link.');
  // (three parts, a rule before each link's sentence, #4668: the name, the view-only link, the editors' link)
  const links = h('div', { class: 'collab-links' },
    h('hr', { class: 'collab-rule' }), about, viewer.el,
    h('hr', { class: 'collab-rule' }), h('p', { class: 'collab-edit-about' }, 'Anyone with the editors\' link edits its text files and drawings with you, live.'), editor.el,
    hostedNote);
  // (a copy, or live: the window's Share: row, #3698)
  let closeIt = null, btns = null;
  const way = howRow('live', { module, view, close: () => closeIt?.(), via: ways?.via(), onVia: v => { ways.setVia(v); draw(); } });
  const draw = () => {
    const on = !!share;
    input.hidden = on;
    nameShown.hidden = !on;
    nameShown.textContent = on ? share.name : '';
    if (ways) ways.el.hidden = on;
    way.lock(on);
    links.hidden = !on;
    viewer.set(on && share.made.view ? linkOf('view') : null);
    editor.set(on && share.made.edit ? linkOf('edit') : null);
    about.textContent = !on ? '' : module ? `Anyone with this link follows "${share.project}" live, read only, opening it on ${module}, as long as you share it.` : `Anyone with this link follows "${share.project}" live, read only, as long as you share it.`;
    hostedNote.hidden = !share?.hosted;
    // (Start Sharing the window's first button before, Close once shared: what Enter presses)
    if (btns?.[0].el) {
      const [st, stop, close] = btns;
      st.el.disabled = on || (ways ? !ways.ready() : false); stop.el.disabled = !on;
      st.primary = !on; close.primary = on;
      st.el.classList.toggle('primary', !on); close.el.classList.toggle('primary', on);
    }
  };
  const start = async () => {
    nameErr.textContent = '';
    const name = cleanName(input.value);
    if (!name) { nameErr.textContent = 'Your name first: the others see it.'; input.focus(); return false; }
    keepName(name);
    if (ways && !ways.ready()) return false;   // (Start Sharing disabled then: no relay set up yet)
    ways?.kept();
    try { await startSharing(name, ways?.via() === 'relay' ? { via: 'host', relay: ways.relay() } : {}); } catch (e) { collabLog(`ERROR: ${action}: ${e.message}.`, 'err'); return false; }
    if (module) await (await import('./link-open.js')).showModule(module, true);
    draw();
    return false;   // (the window kept open: its links now)
  };
  btns = [
    { label: 'Start Sharing', primary: true, validate: start },
    { label: 'Stop Sharing', validate: async () => { await stopSharing(); draw(); return false; } },
    { label: 'Close', value: null },
  ];
  await dialog({
    title: action, width: SHARE_WIDTH, className: 'share-dlg',   // (a copy's size: switching keeps the window as it is, #4617)
    onOpen: ({ close }) => { closeIt = () => close(null); draw(); shown?.(); setTimeout(() => { if (!share) { input.focus(); input.select(); } }, 0); },
    body: h('div', { class: 'collab-dlg' },
      way.el,   // (the Share: row first, the way's sentence below it, #4712)
      h('label', {}, 'Your name, as they see it:'), nameBox, nameErr,
      ways?.el ?? null, links),   // (the relay set below the name, #4714)
    buttons: btns,
  });
  ways?.off();
  if (way.wanted) return way.switched();
  return share ? (module ? withTop(share.link, module) : share.link) : null;
}

// the project as it is on the disk: never as an opening, which would migrate it, its bench written in the middle of a
// command of the owner's or before its Undo (#11854)
const asIs = name => api.project(name, { asIs: true });

// the project as the API gives it, and its files' texts: { project, files }
async function readAll(name) {
  const pj = await asIs(name);
  const files = {};
  for (const p of pj.fileTree || []) {
    if (!sharedPath(p)) continue;
    try { files[p] = await api.readFile(name, p); } catch { /* unreadable: left out */ }
  }
  return { project: pj, files };
}

/** Shares the open project as `name` (the link: share.link); via: 'relay' (the server's: a server edition's default;
 *  with `relay`, { address, key }, another Silinx's, that lets this site in, #3227) or 'host' (this page hosts the room:
 *  the browser edition's default; with `relay`, its followers met at that relay, #4543, else at the public meeting point).
 *  resumed: the record its page kept before it was reloaded (#4850, core/collab-resume.js): the same room and links. */
export async function startSharing(name, { via = api.collab ? 'relay' : 'host', relay = null, resumed = null } = {}) {
  const other = relay ? relayAddress(relay.address) : null;
  if (relay && !other) throw new Error(`the relay's address is not an http(s) address: '${relay.address}'`);
  if (other && !await relayOk(other)) throw new Error(notHere(other));
  if (via === 'relay' && !other && !api.collab) throw new Error('the browser edition shares through a relay of its settings, or its own page');
  const project = S.project.name;
  // (#4850: the document as it was, its client id the same, the disk's changes since put into it as any)
  const doc = resumed ? restoredDoc(resumed.session) : projectDoc(), bases = resumed ? new Map(resumed.bases) : new Map();
  // (the editors' changes of a file no longer there, #9376; before a page loaded again reads the disk)
  const came = [];   // (what the editors change before this page is ready to write it: a page loaded again, its room there already, #12008)
  const away = new Set();   // (the files an editor removed from the shared project, until they are there again: #12001)
  let writeLate = (path, kind) => came.push({ changes: [{ path, kind }], project: false });
  const late = lateEdits(doc, { bases, write: (path, kind) => writeLate(path, kind), say: text => collabLog(`${text}.`, 'info'), warn: text => collabLog(`WARNING: ${text}.`, 'warn'), kept: resumed?.late ?? [], waiting: resumed?.waiting?.dirty ?? [], edited: !!resumed && (resumed.waiting?.edited ?? true),
    // (#12001: an editor renamed or deleted a file open here: saved no more, which would make it again; what is typed in it until it
    // closes is put where the file is, or beside it: project-watch.js reloadDoc)
    went: path => { away.add(path); openWent(late, path); } });
  const disk = await readAll(project);
  // (a page loaded again: what was not written on the disk yet first, then the disk's: resumeWaiting, #12008)
  const todo = resumed ? takeUp(doc, disk.files, resumed.waiting, { bases, editable: editableHere }) : publishProject(doc, { ...disk, owner: name, bases });
  const offCame = [watchDoc(doc, ev => came.push(ev)), drawingsWatched(doc, paths => came.push({ drawings: paths }))];
  const host = via === 'host' ? (await import('./collab-host.js')).hostRoom(resumed?.session.room, resumed?.seen ?? null) : null;
  const hostKey = host ? (resumed?.host ? await hostKeyOf(resumed.host.key) : await newHostKey()) : null;
  // (a relay's room resumed with its secret; one this page hosts opened again with the same id and keys)
  const again = resumed && { ...resumed.session, resume: host ? null : resumed.session.resume };
  const session = host
    ? await shareRoom({ url: 'silinx-host:', WebSocket: host.WebSocket, doc, user: { name }, editors: true, onEvent: ev => onEvent(ev), resumed: again, late })
    : await shareRoom({ url: relayUrl(other || location.href, 'share'), token: other ? relay.key || null : await api.collabToken(), doc, user: { name }, editors: true, onEvent: ev => onEvent(ev), resumed: again, late });
  const base = location.origin + location.pathname, pub = hostKey?.pub ?? null;
  // (#4643: the way chosen; a relay of the browser edition's is the Cloudflare one: hosted, Live's choice, or a Worker's)
  const mode = shareMode({ hosted: !!host, relay: other, cloudflare: !!other && (!!host || workersRelay(other)) });
  share = { name, project, session, doc, theirs: new Set(), waiting: new Map(), unchecked: new Set(), touched: new Set(), left: new Set(), moved: new Map(), out: new Set(), gone: new Set(), away, answered: new WeakSet(), mine: new Map(), refusals: new Map(), made: resumed ? { ...resumed.made } : {}, base, via, mode, other, pub, relay, hostText: hostKey?.text ?? null, meetAt: host && other ? { address: other, key: relay.key || '' } : null, link: followLink(base, session.room, session.key, via, null, other, pub, session.ownerKey), editLink: followLink(base, session.room, session.key, via, session.editKey, other, pub, session.ownerKey), known: resumed ? new Map(resumed.known) : new Map(), seen: new Set(), settleUntil: resumed ? Date.now() + RESUME_SETTLE_MS : 0, view: null, hosted: host?.hosted || null, bound: new Map(), bases, drawn: new Map(), drawing: Promise.resolve(), late, sent: new Map() };
  Object.assign(collab, { role: 'owner', owner: name, project, session, removed: p => { if (share?.gone.has(p) && docFile(share.doc, p) === null) openWent(share.late, p); }, settled: () => share?.queue?.again(), refusals: path => share?.refusals?.get(path)?.n ?? 0, checked: path => (share?.waiting.get(path) && share.unchecked.has(path) ? decided(share, path) : null), pulled, took: (path, text) => { noteDisk(doc, path, text); if (liveDrawing(path) && share) { share.bases.delete(path); syncDrawing(doc, path, withoutSerials(path, text), share.bases); } } });
  share.saves = ownSaves();   // (#11389)
  ({ restore: share.restore, orig: share.orig } = hookApi(project, doc, share));
  const s0 = share;
  share.queue = editQueue(ev => onEdits(s0, ev), fresh => publishDisk(s0, fresh));   // (#4110, #4418)
  const offFiles = watchDoc(doc, ev => s0.queue.push(ev)), offDrawings = watchDrawings(s0);
  writeLate = (path, kind) => { if (kind === 'changed' && drawingModel(doc, path)) drawingEdits(s0, [path]); else s0.queue.push({ changes: [{ path, kind }], project: false }); };
  share.unwatch = () => { offFiles(); offDrawings(); late.off(); };
  for (const off of offCame) off();
  if (todo) resumeWaiting(s0, todo, came);
  share.activity = ownerActivity(session);   // (#4002)
  share.timer = setInterval(track, TRACK_MS);
  // (#4647: a key, a click, a selection: looked at a frame later, not at the next look; the followers' views too)
  share.soon = soon(track);
  share.unevents = trackOnEvents(document, share.soon.poke);
  share.soon.poke();
  addEventListener('silinx:disk-changes', onDisk);
  share.unversions = shareVersions(share, { untrust: () => untrustEdited(s0) });   // (its versions, an editor's requests of one: #5742; a restore untrusts, #6238)
  setPresenceCommands(commands);
  setPresenceRoles({ set: (peer, role) => setRole(peer, role), editors: () => !!share?.session.editKey });   // (#4646)
  draw();
  keepOnReload(kept);
  if (resumed) collabLog(`Sharing project "${project}" again after the page was reloaded: the same links; its followers reconnect by themselves.`, 'ok');
  else collabLog(`Sharing project "${project}": anyone with its link follows it live, read only (Share Project… shows the link; Stop Sharing ends it).`, 'ok');
  // (the way it goes said once, at its start: not again when it resumes)
  if (other && !host && !resumed) collabLog(`Shared through the relay at ${new URL(other).host}: it sees no file, only who is in.`, 'info');
  if (host && other && !resumed) collabLog(`This page hosts the shared project: its followers meet it at the relay at ${new URL(other).host}, then connect to it directly when they can, through the relay otherwise; it sees no file. It lasts while this page is open.`, 'info');
  else if (host && !resumed) collabLog('This page hosts the shared project: its followers find it at the meeting point when they open the link; it lasts while this page is open.', 'info');
  if (host) share.meet = (await import('./collab-meet.js')).meetFollowers(share, hostKey.key);
  // (a hosted room's meeting: its followers' paths, drawn again as they change, #4643)
  if (host) { const s = share; s.onVia = () => { if (share === s) draw(); }; s.meet.then(m => { s.met = m; s.onVia(); }).catch(() => {}); }
  return share.link;
}

/** The share resumed after its page was reloaded (#4850): the record taken back at start-up (collab-resume.js), once
 *  the project is open again; said in the console when it cannot be (new links then: Share Project…). */
export async function resumeSharing(rec) {
  if (share) return false;
  const no = why => { collabLog(`WARNING: Sharing "${rec.project}" did not resume after the page was reloaded (${why}): Share Project… shares it again, with new links.`, 'warn'); return false; };
  if (S.project?.name !== rec.project) return no('the project is not open');
  try { await startSharing(rec.name, { via: rec.via, relay: rec.relay, resumed: rec }); } catch (e) { return no(e.message); } finally { forgetRecord(); }
  return true;
}
// (the share as its page keeps it for a reload, #4850)
const kept = () => {
  if (!share || share.session.closed()) return null;
  if (S.project?.name === share.project) bindOpen();   // (what was typed in a document just opened, not live yet, #12009)
  return ownerRecord({ project: share.project, name: share.name, via: share.via, relay: share.relay, host: share.hostText ? { key: share.hostText, pub: share.pub } : null, session: share.session.snapshot(), bases: share.bases, known: share.known, made: share.made, seen: share.hosted?.seen() ?? null, late: share.late.snapshot(),
    waiting: waitingOf(share.doc, { events: share.queue.waiting(), edited: share.late.edited(), dirty: share.late.waiting(), refused: share.refused ?? [], sent: share.sent, bases: share.bases }) });
};

/** Stops sharing: the followers are told, and see the project no longer. */
export async function stopSharing(why = null) {
  if (!share) return;
  const s = share;
  if (S.project?.name === s.project) await lastChecks(s);
  if (share !== s) return;
  share = null;
  forgetRecord();   // (#4850: a reload resumes nothing)
  s.hosted = null;
  clearInterval(s.timer);
  s.soon.cancel();
  s.unevents();
  s.activity.stop();
  s.unversions?.();
  removeEventListener('silinx:disk-changes', onDisk);
  s.unwatch();
  unbindAll(s.bound);
  unbindDrawings(s.drawn);
  s.restore();
  for (const d of docsState.docs) if (d._went) saveAgain(d);   // (an editor's rename or deletion of its file not made yet)
  for (const o of docsState.docs) o.editor?.setPeers?.([]);
  Object.assign(collab, { role: null, owner: '', project: null, session: null, settled: null, checked: null, refusals: null, pulled: null, took: null, removed: null });
  setPresenceRoles(null);
  await s.session.close().catch(() => {});
  s.meet?.then(m => m?.leave()).catch(() => {});   // (once the followers were told)
  draw();
  collabLog(why || `Stopped sharing "${s.project}": its followers no longer see it.`, why ? 'warn' : 'info');
}
export const sharedLink = () => share?.link || null;
export const editorsLink = () => share?.editLink || null;

// a link copied, said in the console
const copyLink = async (link = share.link) => { if (await copyText(link)) collabLog('Shared project\'s link copied: whoever opens it follows it live, read only.', 'ok'); };
const copyEditorLink = async (editLink = share.editLink) => { if (await copyText(editLink)) collabLog('Shared project\'s editors\' link copied: whoever opens it edits its text files and drawings with you.', 'ok'); };
// (the share's links, Viewer's or Editor's, shown with Copy, Show, Show QR Code: #4851, in place of Copy View Link and Copy Editor Link)
const showLinks = () => { const s = share; if (s) import('./collab-users.js').then(m => m.sharingLinkDialog(s)); };
// a participant made an editor or a viewer (#3997): the editors' key given to them, or renewed (the link with it)
async function setRole(peer, role) {
  const s = share;
  if (!s) return;
  try {
    if (role === 'editor') await s.session.promote(peer.client);
    else { await s.session.demote(peer.client); s.editLink = followLink(s.base, s.session.room, s.session.key, s.via, s.session.editKey, s.other, s.pub, s.session.ownerKey); }
  } catch (e) { collabLog(`ERROR: Sharing: ${e.message}.`, 'err'); return; }
  collabLog(role === 'editor' ? `${peer.name} is an editor now: they edit the project's text files and drawings with you.` : `${peer.name} is a viewer now: the editors' link was renewed (the old one only follows); your other editors keep editing.`, 'ok');
}
// the editors' link renewed (#4745): copies of the old one no longer edit, nor the editors away; those in it keep editing
async function renewLink() {
  const s = share;
  if (!s) return;
  let r;
  try { r = await s.session.renew(); } catch (e) { collabLog(`ERROR: Renew Editor Link: ${e.message}.`, 'err'); return; }
  s.editLink = followLink(s.base, s.session.room, s.session.key, s.via, r.editKey, s.other, s.pub, s.session.ownerKey);
  collabLog(`The editors' link was renewed: the old one no longer lets anyone edit; your editors in the project now keep editing${r.removed ? ` (${r.removed} away no longer edit${r.removed === 1 ? 's' : ''})` : ''}. Show Sharing Link… shows the new one.`, 'ok');
}
// (a participant's role: the Collaboration tab's Viewer | Editor on their row, #4646, setPresenceRoles)
const commands = () => [
  { label: 'Show Sharing Link…', action: () => showLinks() },
  ...(share?.session?.ownerKey ? [{ label: 'Renew Editor Link', action: () => renewLink() }] : []),
  { label: 'Stop Sharing', action: () => stopSharing() },
];

function draw() {
  if (!share) { renderPresence(); return; }
  // (each follower's path, #4643: a hosted room's as its meeting says, a relay's room's through the relay)
  const paths = share.hosted ? hostedPaths(share.hosted.rooms, share.met?.ends, share.met?.meeting.via) : null;
  const peers = withPaths(share.session.peers(), paths);
  const label = share.session.connected?.() === false ? 'Reconnecting…' : peers.length ? `Sharing (${peers.length})` : 'Sharing';
  renderPresence({ label, me: { name: share.name, role: 'owner', color: colorOf(share.doc.clientID), me: true }, peers, mode: share.mode });
}

function onEvent(ev) {
  if (!share) return;
  if (ev.type === 'peers') {
    const now = new Map(share.session.peers().map(p => [p.client, p.name]));
    const role = new Map(share.session.peers().map(p => [p.client, p.role]));
    for (const [c, n] of now) if (!share.known.has(c)) collabLog(role.get(c) === 'editor' ? `${n} edits your project "${share.project}" with you.` : `${n} follows your project "${share.project}".`, 'info');
    // (#4759: a share resumed after its page reloaded, #4850: a follower it knew, not seen again yet (its awareness comes
    // after this page's own changes), neither said gone nor, once back, said again, for RESUME_SETTLE_MS)
    for (const c of now.keys()) share.seen.add(c);
    const waiting = Date.now() < share.settleUntil ? [...share.known].filter(([c]) => !now.has(c) && !share.seen.has(c)) : [];
    for (const [c, n] of share.known) if (!now.has(c) && !waiting.some(([w]) => w === c)) collabLog(`${n} no longer follows your project.`, 'info');
    share.known = new Map([...now, ...waiting]);
    draw();
    share.soon.poke();   // (their cursors in this page's editors, #4647)
  } else if (ev.type === 'offline') { collabLog(`WARNING: Sharing "${share.project}": the connection to the relay was lost: reconnecting (your followers see the project as it was until it is back).`, 'warn'); draw(); }
  else if (ev.type === 'online') { collabLog(`Sharing "${share.project}": reconnected to the relay: your followers see your changes made meanwhile.`, 'info'); draw(); }
  else if (ev.type === 'closed') stopSharing(`Sharing "${share.project}" ended: ${ev.reason}.`);
  else if (ev.type === 'error') collabLog(`WARNING: Share Project: ${ev.message}.`, 'warn');
}

// whether an open document may be bound to the shared one: once that has the file as the document read it. A change of another program's
// read when it was opened and not shared yet would leave the editor, and its next save the file (#11985): the disk's is shared first
function ready(d) {
  const s = share, path = d.path, base = () => (liveDrawing(path) ? s.bases.get(path) : diskText(s.doc, path)), had = d.editor ? d.editor.cleanText() : d.had;
  if (d.readyFor === s || typeof had !== 'string' || base() === undefined || shown(withoutSerials(path, had)) === shown(base())) return true;
  if (d.lookedFor !== s) {
    d.lookedFor = s;
    (async () => {
      const now = await diskOf(s).text(path).catch(() => null);
      if (share !== s) return;
      if (now === null || shown(withoutSerials(path, now)) === shown(base())) { d.readyFor = s; return; }
      await resync();   // (looked at again after it: a save on its way leaves the disk's not published, #9489)
    })().catch(() => {}).finally(() => { d.lookedFor = null; s.soon.poke(); });
  }
  return false;
}

// its open text editors, live (#3182), and its drawings (#3183)
function bindOpen() {
  keepBound(share.bound, docsState.docs, share.doc.getMap('files'), editableHere, { mine: true, ready });
  keepDrawingsBound(share.drawn, docsState.docs, share.doc, p => drawingHere(p) && isShared(share.doc, p), { mine: true, say: sayLine, ready });
}

// the editor in front and its cursor, and the owner's activity (#4002), for the followers; another project opened:
// sharing stops
const openWent = (late, path) => {
  // (a drawing's structure stays until the owner takes it out: what is drawn in it from here on is its own already)
  for (const d of docsState.docs) if (d.path === path && !d._went) { d.followed ??= share?.drawn.get(d)?.followed() ?? null; d._went = { save: d.save, typed: () => { const e = !d.editor && !d.fileText && editorOf(d), t = d.editor ?? d.fileText;
    if (!t && !e) return;
    // (one that no longer follows the shared file, or did not yet: what it has of its own, from there on, #12287)
    const now = t ? t.getValue() : drawingText(path, modelOf(e));
    const from = d.followed ?? (d.liveBound ? null : d.editor?.cleanText() ?? d.had ?? null);
    late.typed(path, now, null, typeof from === 'string' || !from ? from : drawingText(path, from));
    d.followed = now;
  } }; d.save = null; clearTimeout(d._autosave); }
};
// (its save given back, and what is not saved in it saved as before; asked about: once that is answered, #12295)
const saveAgain = d => {
  d.save = d._mute ? null : d._went.save;
  delete d._went;
  if (d.dirty) app.setDirty(d, true, { user: false });
};
// (one opened since, that rename or deletion not made in the folder yet: the same, #12285; or made, its tab come just after the others' were closed: closed too)
function openedLate(s) {
  const open = docsState.docs.filter(d => d.path && docFile(s.doc, d.path) === null && ![...s.doc.getMap('files').keys()].some(f => foldName(f) === foldName(d.path)));
  for (const ev of open.length ? s.queue.waiting().filter(e => !e.again && !s.answered.has(e)) : []) for (const c of ev.changes) if (c.kind === 'deleted' && open.some(d => d.path === c.path)) openWent(s.late, c.path);
  for (const { path } of open) if (s.out.delete(path)) closeLate(s, path).catch(() => {});
}
async function closeLate(s, path) {
  const tree = (await asIs(s.project)).fileTree ?? [];
  if (share !== s || tree.includes(path) || docFile(s.doc, path) !== null) return;   // (there again, another program's: its own)
  s.out.add(path);
  if (!docsState.docs.some(d => d.path === path && !d._went)) return;
  openWent(s.late, path);
  await (await import('./project-watch.js')).applyChanges({ project: s.project, changes: [{ path, kind: 'deleted' }], by: 'an editor', own: true });
}
function track() {
  if (!share) return;
  if (S.project?.name !== share.project) { stopSharing(`Stopped sharing "${share.project}": another project was opened.`); return; }
  openedLate(share);
  bindOpen();
  const d = docsState.active, path = d?.path || (/^(sch|asm|tt|fsm|pn):/.test(String(d?.id || '')) ? String(d.id).replace(/^[a-z]+:/, '') : null);
  const c = path && d.editor?.getCursor ? d.editor.getCursor() : null;
  share.session.setView(path ? { path, line: c?.line ?? null, ch: c?.ch ?? null, sel: selectionOfDoc(d) } : null);   // (its selection, #4192)
  share.activity.publish();   // (#4002: where it is, its Design pane, its runs)
  // (the followers' cursors, in the text editors they look at)
  const peers = share.session.peers();
  for (const o of docsState.docs) o.editor?.setPeers?.(peers.filter(x => x.view?.path === o.path && x.view.line !== null).map(x => ({ name: x.name, color: x.color, line: x.view.line, ch: x.view.ch ?? 0 })));
}

// what changes on disk outside the page (#2843): read again into the document
async function onDisk(ev) {
  if (!share || ev.detail?.project !== share.project) return;
  await resync();
}
// (in the editors' queue, #4418: after the changes waiting, and one read of the disk at a time, an older one never
// published after a newer one, nor over an editor's change that arrived during it, #4480)
async function resync() {
  const s = share;
  if (!s) return;
  if (s.queue) return s.queue.again();
  return publishDisk(s);
}
// (the drawings whose change was left to an editor's rename or deletion of them, `s.left`: that one not taken, the file stays, and its change has its turn, #12284)
function stayed(s) {
  for (const [from, m] of s.moved) { if (docFile(s.doc, from) === null) m.out = true; else if (m.out) s.moved.delete(from); }
  for (const set of [s.out, s.gone, s.away]) for (const path of set) if (docFile(s.doc, path) !== null) set.delete(path);   // (a new file of that name since)
  for (const path of [...s.left]) {
    s.left.delete(path);
    if (docFile(s.doc, path) !== null && drawingModel(s.doc, path)) drawingEdits(s, [path]);
    else if (!s.waiting.get(path)) checkedNow(s, path);
  }
}
async function publishDisk(s, fresh = () => true) {
  // (#9491: a file whose bound editor has text not saved yet: the document's, which has it, kept; what another program
  // wrote in that file is asked about, project-watch.js reloadDoc, as in a project not shared, an editor's change kept until then; but one with an editor's
  // change refused, s.refused, always the disk's: it leaves that text not saved in the owner's editor too, whose save has no gate)
  const unsaved = () => new Set(docsState.docs.filter(d => d.path && ((s.bound.has(d) && (d.dirty || d._saving)) || d._asking) && !s.refused?.has(d.path)).map(d => d.path));
  try { const all = await readAll(s.project); if (share === s && fresh()) { publishProject(s.doc, { ...all, owner: s.name, bases: s.bases, unsaved: unsaved(), merged: p => editableHere(p) && !s.refused?.has(p) }); s.refused = null; s.late.synced(); stayed(s); } } catch { /* the next change reads it */ }
}

// the page's own changes of the project, into the document as they are made (the functions of api.js wrapped while
// the project is shared; restored after)
// (a drawing edited live, #3183: what the page changed in it since its last text put into its structure, what a bound
// one's editor pushed already left as it is)
function hookApi(project, doc, s) {
  const real = { writeFile: api.writeFile, renameFile: api.renameFile, deleteFile: api.deleteFile, saveProject: api.saveProject, commitChange: api.commitChange };
  // (the last texts asked to be written: a page loaded again before the answer finds one on the disk, its own, #12008)
  const orig = { ...real, writeFile: (name, path, text, opts) => { if (name === project) s.sent.set(path, [...(s.sent.get(path) ?? []).slice(-1), text]); return real.writeFile(name, path, text, opts); } };
  const mine = name => name === project;
  const drawn = path => [...s.drawn.keys()].some(d => d.path === path);
  const save = async (name, path, text, opts) => {
    // (#9489: a read of the disk meanwhile may have this save's text, or the one before it: never published over the
    // document's)
    const done = s.queue.own();
    try {
      openedLate(s);   // (a tab opened since an editor renamed or deleted its file, not looked at yet: its save makes no new file)
      // (an editor's change of a file gone from the disk, in the owner's open document: on the disk with this save)
      if (s.theirs.has(path) && docsState.docs.some(d => d.path === path && d._saving)) { await untrustEdited(s); s.theirs.delete(path); }
      // (what this save was made over: the text its document read, which may have an editor's change written a moment ago and not noted yet, #11983, or another program's not shared yet, #11985)
      const read = opts?.ifMatch ? docsState.docs.filter(d => d.path === path).flatMap(d => [d.editor?.cleanText(), d.had]).find(t => typeof t === 'string' && textTag(t) === opts.ifMatch) : null;
      // (one not followed yet: what it had before this save, never what is typed or drawn in it, is where its own begins, openWent, #12287)
      const fresh = docsState.docs.find(d => d.path === path && d._saving && !d.liveBound && d.editor), opened = fresh ? fresh.editor.cleanText() : null;
      for (const d of docsState.docs) if (d.path === path && d._saving && !d.liveBound) d.followed ??= read ?? d.editor?.cleanText() ?? d.had ?? null;
      // (its file renamed or deleted by an editor, that not made yet: not written under it, where what is in it since would be lost; still to save, if the file stays, #12001)
      const went = () => docsState.docs.some(d => d.path === path && d._went);
      // (what another program had changed in the file as its document read it, the shared one without it: where the file is now)
      const noted = diskText(doc, path), others = () => { if (typeof read === 'string' && typeof noted === 'string' && read !== noted) s.late.typed(path, read, noted); };
      if (went() && docsState.docs.some(d => d.path === path && d._saving)) {
        // (still what the disk has: else an editor's since is what it has not)
        if (typeof read === 'string' && read !== noted && await api.readFile(name, path).catch(() => null) === read) others();
        throw Object.assign(new Error(`${path} was renamed or deleted by an editor`), { uncheckedEdit: true });
      }
      // (a drawing drawn in and saved before its editor is live: what was drawn since it was opened goes into the shared one, and that is
      // written, an editor's addition meanwhile in it, #11984)
      const early = liveDrawing(path) && drawingModel(doc, path) && docsState.docs.find(d => d.path === path && d._saving && !s.drawn.has(d) && typeof d.had === 'string');
      if (early && !sameDrawing(early.had, s.bases.get(path))) {
        // (opened with another program's change, which the shared one has not yet: the file is what it was opened from, no longer what was noted)
        const seen = diskText(doc, path);
        if (typeof seen === 'string' && opts?.ifMatch === textTag(early.had) && !sameDrawing(seen, early.had)) putDrawing(doc, path, JSON.parse(early.had), { base: JSON.parse(seen), apart: true });
        putDrawing(doc, path, JSON.parse(text), { base: JSON.parse(early.had), client: doc.clientID, apart: true });
        // (with an editor's change in it: written as one of theirs; not written, the owner's save alone, and the change answered in its turn)
        const both = drawingText(path, drawingModel(doc, path).model), files = filesState.fileTree ?? [];
        if (!sameDrawing(both, text)) try {
          if (!whyNotWritten(doc, path, both, { files, was: s.bases.get(path) })) { const gated = gateEdit(path, both); await untrustEdited(s); text = gated; }
        } catch (e) { if (e.offline) throw e; }
        s.bases.set(path, text);
      }
      if (liveDrawing(path)) await checkedSave(s, path, text);
      const r = await orig.writeFile(name, path, text, opts);
      const was = diskText(doc, path) ?? null;
      noteDisk(doc, path, text);   // (#11389: the disk's from now on, also when the write below fails)
      // (#5739: a bound text editor's save, its text read before an editor's change arrived: the document's text, which
      // has both, kept and written, never the save's over it)
      const now = [...s.bound.keys()].some(d => d.path === path && d._saving) ? docFile(doc, path) : null;
      // (any other write of a text, a command's: what it changed in the file, what an editor typed since kept, its own change writes it, #11983)
      // (a file an editor renamed or deleted while it was being saved: not made again, #12001)
      if (went()) {
        others();
        if (liveDrawing(path) && s.bases.has(path)) s.bases.set(path, text);   // (the disk's now: not another program's)
        const now = respelled(doc, path);   // (by its case alone: its text written again, #12231)
        s.queue.push(now ? { changes: [{ path: now, kind: 'created' }], project: false } : { changes: [{ path, kind: 'deleted' }], project: false, again: true });
        return r;
      }
      let wrote = text;
      if (now === null) {
        s.late.taken(path, text);   // (an editor's new file of this name, not on the disk yet: beside it, #12139)
        // (made over an editor's change written since its document read it, that one not in it: its own change alone into the shared one, which is written, #11983)
        const since = typeof read !== 'string' && typeof opened === 'string' && editableHere(path) && was !== null && opened !== was;
        const live = editableHere(path) && was !== null, first = live && typeof read === 'string' && read !== was;
        if (first) putFile(doc, path, read, { base: was });
        putFile(doc, path, text, { base: since ? opened : first ? read : live ? was : null });
        const both = since ? docFile(doc, path) : text;
        if (both !== text && await orig.writeFile(name, path, both, { ifMatch: textTag(text) }).then(() => true, e => { if (e.status !== 412) throw e; return false; })) wrote = both;
        for (const d of docsState.docs) if (d.path === path && d._saving && !d.liveBound && d.followed) d.followed = text;   // (shared with this save: its own begins after it)
      }
      // (over that save only: another program's write since is merged, as under an editor's change, #11985)
      else if (now !== text && !await orig.writeFile(name, path, now, { ifMatch: textTag(text) }).then(() => true, e => { if (e.status !== 412) throw e; return false; })) { s.queue.push({ changes: [{ path, kind: 'changed' }], project: false }); return r; }
      noteDisk(doc, path, now ?? wrote);   // (#9516)
      // (a bound drawing's save may have been made before the others' last change: the merge written after it; what its editor
      // drew is in the structure already, and what the save lacks is the others', never taken off for it, #11984)
      if (liveDrawing(path)) { const b = [...s.drawn].find(([d]) => d.path === path && d._saving)?.[1]; if (b) { b.flush(); s.bases.set(path, text); } else syncDrawing(doc, path, text, s.bases); }
      if (liveDrawing(path) && drawn(path)) s.drawing = s.drawing.then(() => writeMerged(s, path)).catch(e => collabLog(`ERROR: ${path}: the drawing merged with the others' changes was not written: ${e.message}.`, 'err'));   // (#4759)
      if (!doc.getMap('files').has(path)) resync();
      return r;
    } finally { done(); }
  };
  // (#11389: an editor's change reads the file before a save or after it, never during one)
  api.writeFile = (name, path, text, opts) => (mine(name) ? s.saves.save(path, () => save(name, path, text, opts)) : orig.writeFile(name, path, text, opts));
  api.saveProject = async (name, pj) => { const r = await orig.saveProject(name, pj); if (mine(name)) { putProject(doc, pj); resync(); } return r; };
  api.renameFile = async (name, from, to) => { const r = await orig.renameFile(name, from, to); if (mine(name)) { s.moved.set(from, { to, out: false }); resync(); } return r; };
  api.deleteFile = async (name, path, opts) => { const r = await orig.deleteFile(name, path, opts); if (mine(name)) resync(); return r; };
  api.commitChange = undefined;   // (Rename Module's one request, #11544: made step by step, each into the document)
  return { restore: () => Object.assign(api, real), orig };
}

// the files an editor may change here: a text file of the project's that no drawing generates; a drawing edited live
const editableHere = p => editablePath(p) && !designState.hdlToSch?.[p] && filesState.fileTree?.includes(p);
const drawingHere = p => liveDrawing(p) && !!filesState.fileTree?.includes(p);
const sayLine = text => collabLog(text, /^WARNING/.test(text) ? 'warn' : 'info');

// (an editor's change written here: never part of a command of the owner's running meanwhile, whose Undo would revert
// it, #5739)
const quietly = fn => history.unrecorded(fn);

// (a file's text on the disk, read while no save of the owner's writes it, #11389; how many of them have begun, #11391)
const diskOf = s => ({ text: p => s.saves.read(p, () => api.readFile(s.project, p)), saves: s.saves.begun });

// (an editor renamed a file that the owner had just renamed, `s.moved`, its folder's too: each name is a file, and everyone is told, #12286)
function twoNames(s, renames, written) {
  for (const [from, to] of renames) for (const [was, { to: now }] of s.moved) {
    const mine = was === from ? now : from.startsWith(`${was}/`) ? now + from.slice(was.length) : null;
    if (!mine || mine === to || !written.includes(to)) continue;
    const two = { from, to: [mine, to] };
    collabLog(twoFilesText(two), 'warn');
    putTwoFiles(s.doc, two.from, two.to);
  }
}
// another spelling of `path`, the one the shared project has now (null: none)
const respelled = (doc, path) => [...doc.getMap('files').keys()].find(f => f !== path && foldName(f) === foldName(path)) ?? null;

// what the editors change (the document's remote transactions, core/collab-files.js applyEdits): a text file's, written
// to the disk (its open editor, bound, shows it already); a file created, deleted or renamed and the project's
// description (#4418: New Source…, Remove from Project, Delete File…, Rename…, Set as Top Module…), written too, the
// page's project reloaded; anything else (a file of the folder that is not shared, a generated HDL file's text),
// undone (the project published again from the disk), said in the console (#3355: the text through the import gate
// first, as any file from outside, what it refuses not written but undone; the project untrusted before the first
// change is written: an editor's link reaches no ISE nor board until the user trusts it again); where a deletion is for
// good (a browser's storage, no .trash), the project kept as a version first (#6933: 'before-delete', to restore)
async function onEdits(s, ev) {
  if (share !== s) return false;
  // (a file that an editor removed, written again by a save then on its way: deleted again, only where that removal was made; not taken, it stays)
  if (ev.again && !ev.changes.every(c => s.gone.has(c.path))) return false;
  const trash = !api.standalone || api.keepsTrash;
  let kept = trash;
  const store = {
    ended: () => share !== s,
    read: async () => { const { fileTree, ...json } = await asIs(s.project); return { json, fileTree }; },
    write: async (path, text, opts) => {
      await quietly(() => s.orig.writeFile(s.project, path, text, opts));
      for (const d of docsState.docs) if (d.path === path && d.editor?.getValue() === text) { d.editor.markClean?.(); app.setDirty(d, false); }
    },
    remove: async path => {
      if (!kept) { kept = true; await api.saveVersion(s.project, { reason: 'before-delete' }).catch(e => collabLog(`WARNING: No version of the project kept before an editor's deletion: ${e.message}.`, 'warn')); }
      return quietly(() => s.orig.deleteFile(s.project, path, { trash }));
    },
    saveJson: json => quietly(() => s.orig.saveProject(s.project, json)),
    untrust: () => untrustEdited(s),
    // (an editor's rename, as the owner's own Rename, #9377)
    rename: (from, to) => quietly(() => s.orig.renameFile(s.project, from, to)),
    ...diskOf(s),
    // (#9516: the owner asked which version to keep, or with text not saved in the same lines, to be asked: that answer's)
    held: (path, clash) => docsState.docs.some(d => d.path === path && (d._asking || (clash && d.dirty))),
    drawing: path => writeMerged(s, path, { edited: true }),
    alone: fn => { const p = s.drawing.then(fn); s.drawing = p.catch(() => {}); return p; },
  };
  const back = d => {
    d.save = d._mute ? null : d._went.save; delete d._went;   // (asked about: once that is answered, #12295)
    if (d.liveBound) d.followed = null;
    if (d.dirty) app.setDirty(d, true, { user: false });
  };
  // (renamed by its case alone: one file here, whose text is the shared one, in the shared project too from now under the name that
  // stays; the editor's here, older, never saved over it, what is typed in it put in that one, and written, #12231)
  const spelled = path => {
    for (const d of docsState.docs) if (d._went && d.path === path && !liveDrawing(path)) {
      const now = respelled(s.doc, path);
      if (now && docFile(s.doc, path) === null) moveFile(s.doc, now, path);
      d._went.typed(); d.editor?.markClean?.(); d.dirty = false; app.setDirty(d, false);
      s.queue.push({ changes: [{ path, kind: 'changed' }], project: false });
      d._went.spelled = true;   // (given back once written: a save on its way, older, is not made over it)
    }
  };
  const r = await applyEdits(s.doc, ev, store, { generated: new Set(Object.keys(designState.hdlToSch || {})), warn: text => collabLog(`WARNING: ${text}.`, 'warn'), wrote: s.late.written, over: s.late.typed, respelled: spelled });
  for (const p of r.gone ?? []) s.theirs.add(p);
  twoNames(s, ev.renames ?? [], r.written);
  for (const p of r.removed) { s.out.add(p); s.gone.add(p); }   // (gone from the folder: openedLate, a save then on its way)
  if (share !== s) return false;
  // (removed by an editor, and by the owner too a moment before: gone from the disk already, its document here closed as the others are)
  const open = ev.changes.filter(c => c.kind === 'deleted' && !r.removed.includes(c.path) && docsState.docs.some(d => d._went && d.path === c.path)), tree = open.length ? (await asIs(s.project)).fileTree ?? [] : [];
  r.removed.push(...open.filter(c => !tree.includes(c.path) && docFile(s.doc, c.path) === null).map(c => c.path));
  const stay = ev.changes.filter(c => c.kind === 'deleted' && !r.removed.includes(c.path)).map(c => c.path);
  for (const d of docsState.docs) if (d._went && stay.includes(d.path)) {   // (not taken: the file stays, and what is not saved in it is saved as before)
    if (d._went.spelled || respelled(s.doc, d.path)) spelled(d.path);   // (again: what was typed meanwhile)
    back(d);
  }
  s.answered.add(ev);   // (made or not taken: no tab opened from here on is of it, openedLate)
  if (r.refused || r.undone.length) s.refused = new Set([...(s.refused || []), ...ev.changes.map(c => c.path).filter(p => !r.written.includes(p) && !r.held?.includes(p))]);   // (#9491: put back as the disk has them)
  if (r.undone.length) collabLog(`WARNING: An editor's change undone (a file of the project folder that is not shared, or the text of a file an editor does not change as text): ${r.undone.join(', ')}.`, 'warn');
  // (the page's project as the disk has it now: its Design pane, its open documents; said as an owner's change is; the
  // document from the disk again: a new drawing's structure made, the description as the owner took it)
  const changed = [...ev.changes.filter(c => (c.kind === 'created' && r.written.includes(c.path)) || (c.kind === 'deleted' && r.removed.includes(c.path))),
    ...(r.apart || []).filter(p => r.written.includes(p)).map(path => ({ path, kind: 'created' })),   // (#9516)
    ...(r.project ? [{ path: 'silinx.json', kind: 'changed' }] : [])];
  for (const p of r.removed) openWent(s.late, p);   // (opened while that was made: closed as the others, nothing asked)
  if (changed.length && S.project?.name === s.project) await (await import('./project-watch.js')).applyChanges({ project: s.project, changes: changed, by: 'an editor' });
  // (a drawing renamed, a change made before that put in it: its HDL made of it as it is, #12001)
  for (const c of ev.changes) if (liveDrawing(c.path) && r.written.includes(c.path)) drawingWrite(s, () => hdlOf(c.path));
  return !!(r.undone.length || r.gone || r.refused || changed.length);   // (published again once no change waits: editQueue)
}

// a page loaded again takes up what it had not written on the disk (#12008, core/collab-waiting.js): the editors' changes in their
// line, as they came; what the owner typed or drew and had not saved, in the shared project already, saved, and said (as an editor's, the project
// untrusted, once an editor changed anything: it may be theirs, its file renamed since); then the disk's
function resumeWaiting(s, { events, texts, own, drawings, ownDrawings, refused, edited, pending }, came) {
  if (refused.size) s.refused = refused;
  if (pending) s.queue.task(async () => { await untrustEdited(s); return false; });   // (an editor's change on the disk already, by a save of the owner's, too)
  for (const ev of events) s.queue.push(ev);
  if (texts.length) s.queue.push({ changes: texts.map(path => ({ path, kind: 'changed' })), project: false });
  const saved = path => collabLog(`${path}: changed in the shared project and not saved before the page was loaded again: saved now.`, 'info');
  for (const path of own) s.queue.task(async () => {
    try {
      const { overDisk } = await import('/core/collab-disk.js');
      const r = await overDisk(s.doc, path, { ...diskOf(s), write: (p, text, opts) => quietly(() => s.orig.writeFile(s.project, p, text, opts)), untrust: async () => { if (edited) await untrustEdited(s); } },
        { warn: () => {}, has: p => docFile(s.doc, p) !== null || !!filesState.fileTree?.includes(p) });
      if (r.apart) {
        collabLog(`WARNING: ${path}: your change, in the same lines as another program's, is kept in ${r.apart}.`, 'warn');
        s.queue.push({ changes: [{ path: r.apart, kind: 'created' }], project: false });
      } else if (r.text !== undefined) saved(path);
    } catch (e) { (s.refused ||= new Set()).add(path); collabLog(`WARNING: ${path}: changed before the page was loaded again, and not saved: ${e.reason || e.message}.`, 'warn'); }
    return true;
  });
  if (drawings.length) drawingEdits(s, drawings);
  for (const path of ownDrawings) drawingWrite(s, async () => { if (await writeMerged(s, path, { edited })) saved(path); else { revertDrawing(s.doc, path, s.bases); resync(); } });
  for (const ev of came) if (!ev.drawings) s.queue.push(ev); else drawingEdits(s, ev.drawings);
  s.queue.again();
}

// the shared project, untrusted by an editor's change (#3355): its description saved so (madeBy 'editor'), said in the
// console with the Trust Project button, as an imported project's when it opens
// (one at a time: a save of the owner's and an editor's change's turn may both ask for it)
const untrustEdited = s => (s.untrusting ??= markEdited(s).finally(() => { s.untrusting = null; }));
async function markEdited(s) {
  if (S.project?.name === s.project && !isTrusted(S.project)) return;
  const { fileTree, ...pj } = await asIs(s.project);   // eslint-disable-line no-unused-vars
  if (!isTrusted(pj)) return;
  const next = markEditedByEditor(pj);
  await quietly(() => s.orig.saveProject(s.project, next));
  if (S.project?.name === s.project) Object.assign(S.project, { trusted: false, madeBy: next.madeBy });
  collabLog(`WARNING: ${untrustedNotice(s.project, next)}`, 'warn', { action: trustAction(s.project) });
}

// what the editors change in the drawings (#3183): the document's remote transactions, each drawing's merged model
// written to the disk, one write after the other (the newest model each time), its HDL generated again from it
// (`s.waiting`: the drawings with an editor's change that waits for that write; `s.unchecked`: those whose change was not checked yet, that write
// waited for, or failed, the server not running)
// (`s.mine`: an open drawing without that change, { doc, base }: as it was before it, in a document of its own that what the owner draws meanwhile
// goes into too, over the text put last: what the owner drew stays when the change is put back)
// (what the owner draws, or undoes: its editor's own transactions, web/js/collab-drawing.js; an undo may bring back what an editor wrote where the
// owner drew after: in a drawing an editor changed, `s.touched`, checked as an editor's change, what the owner drew without it kept, `alone`)
const undid = tr => tr.local && !!tr.origin?.trackedOrigins, drew = tr => undid(tr) || (tr.local && !!tr.origin?.path);
function watchDrawings(s) {
  // (`copies`: made again only once that drawing changes, not at each letter typed in a text)
  const was = new Map(), copies = new Map(), modelNow = path => structuredClone(drawingModel(s.doc, path)?.model ?? null);
  const before = tr => {
    was.clear();
    if (drew(tr)) for (const path of s.mine.keys()) was.set(path, modelNow(path));
    if (tr.local && !undid(tr)) return;
    for (const { path } of s.drawn.keys()) if (!s.unchecked.has(path) && (!tr.local || s.touched.has(path))) {
      const base = s.bases.get(path), kept = copies.get(path), model = kept?.base === base ? null : modelNow(path);
      if (model && base) { const doc = projectDoc(); putDrawing(doc, path, model); copies.set(path, { doc, base }); } else if (kept?.base !== base) copies.delete(path);
      if (copies.has(path)) s.mine.set(path, { ...copies.get(path) });
    }
  };
  const after = tr => {
    const paths = drawingPathsOf(tr);
    for (const path of paths) copies.delete(path);
    // (kept for the drawings this change is of alone: an editor's later one may come by a transaction of this page's, core/collab-late.js)
    if (!drew(tr)) { for (const path of s.mine.keys()) if (!s.unchecked.has(path) && (tr.local || !paths.includes(path))) s.mine.delete(path); return; }
    for (const path of paths) {
      const m = s.mine.get(path), model = modelNow(path), base = was.get(path);
      if (!m || !base || !model) continue;
      if (undid(tr)) { if (!m.alone) { m.alone = projectDoc(); putDrawing(m.alone, path, drawingModel(m.doc, path).model); } } else if (m.alone) putDrawing(m.alone, path, model, { base });
      putDrawing(m.doc, path, model, { base });
    }
    const undone = undid(tr) ? paths.filter(p => s.touched.has(p)) : [];
    for (const path of undid(tr) ? [...s.mine.keys()] : []) if (!s.unchecked.has(path) && !undone.includes(path)) s.mine.delete(path);
    if (undone.length && share === s) drawingEdits(s, undone);
  };
  s.doc.on('beforeTransaction', before);
  s.doc.on('afterTransaction', after);
  const off = drawingsWatched(s.doc, paths => {
    if (share === s) drawingEdits(s, paths);
  });
  return () => { s.doc.off('beforeTransaction', before); s.doc.off('afterTransaction', after); off(); };
}
// the editors' changes of these drawings checked and written, in their turn
function drawingEdits(s, paths) {
  const count = n => { for (const p of paths) s.waiting.set(p, (s.waiting.get(p) ?? 0) + n); };
  count(1);
  for (const p of paths) { s.unchecked.add(p); s.touched.add(p); }
  drawingWrite(s, () => onDrawingEdits(s, paths).then(() => { for (const p of paths) if (s.waiting.get(p) === 1 && !s.left.has(p)) checkedNow(s, p); }).finally(() => count(-1)));
}
// (before the sharing ends, no save being checked after it: the editors' last changes of the drawings checked and written, a few seconds at most;
// one still not checked then, which its open editor shows, put back)
async function lastChecks(s) {
  const busy = () => s.unchecked.size || [...s.drawn.keys()].some(d => d._saving);
  for (const end = Date.now() + 5000; share === s && busy() && Date.now() < end;) await new Promise(r => setTimeout(r, 50));
  if (share !== s) return;
  for (const path of [...s.unchecked]) {
    putBack(s, path, { alone: true });
    checkedNow(s, path);
    collabLog(`WARNING: ${path}: an editor's change not written: the sharing ended before it was checked.`, 'warn');
  }
}
const checkedNow = (s, path) => { s.unchecked.delete(path); s.mine.delete(path); };
// (a save of the owner's waits for this: that change checked, written or put back; not for its HDL made after, which a rename holds)
const decided = async (s, path) => { for (let k = 0; k < 100 && share === s && s.waiting.get(path) && s.unchecked.has(path); k++) await new Promise(r => setTimeout(r, 50)); };
// why a drawing's text with an editor's change may not be written (null: it may)
async function notAllowed(s, path, text) {
  const why = whyNotWritten(s.doc, path, text, { files: (await asIs(s.project)).fileTree ?? [], was: s.bases.get(path) });
  if (why) return why;
  try { gateEdit(path, text); return null; } catch (e) { return e.reason || e.message; }
}
// a save of the owner's of a drawing, its open editor showing an editor's change before that change's turn has checked it: checked here, the
// project untrusted first. Not allowed, or its text made before such a change was put back: an error, `uncheckedEdit`, the document saved
// again as it is then (web/js/documents.js flushDoc); a write of no document's save, its text's moment not known: checked for a while after
const REFUSED_MS = 30000;
async function checkedSave(s, path, text) {
  const d = docsState.docs.find(x => x.path === path && x._saving), refused = s.refusals.get(path);
  const no = why => { throw Object.assign(new Error(`an editor's change in it is not allowed: ${why}`), { uncheckedEdit: true }); };
  if (d && (refused?.n ?? 0) !== (d._refusals ?? 0)) no('put back');
  const late = !d && refused && Date.now() - refused.at < REFUSED_MS;
  if (!late && !s.unchecked.has(path)) return;
  // (what the owner drew alone, made before that change came: as any save)
  const own = s.mine.get(path), model = own && drawingModel(own.alone ?? own.doc, path)?.model;
  if (model && sameDrawing(text, drawingText(path, withView(path, model, text)))) return;
  const why = await notAllowed(s, path, text);
  if (why && s.unchecked.has(path) && !s.waiting.get(path)) drawingEdits(s, [path]);   // (its turn failed: another puts it back)
  if (why) no(why);
  if (!s.unchecked.has(path)) return;
  await untrustEdited(s);
  if (!s.waiting.get(path)) checkedNow(s, path);
}
function drawingsWatched(doc, onPaths) {
  const fn = tr => { const paths = tr.local ? [] : drawingPathsOf(tr); if (paths.length) onPaths(paths); };
  doc.on('afterTransaction', fn);
  return () => doc.off('afterTransaction', fn);
}
// (a read of the disk not published from now on, not only once the write begins: it would put what another program changed
// over this change, unsaid, #9532)
const drawingWrite = (s, fn) => {
  const done = s.queue.own();
  s.drawing = s.drawing.then(fn).catch(e => collabLog(`WARNING: an editor's change of a drawing not written: ${e.message}.`, 'warn')).finally(done);
};
async function onDrawingEdits(s, paths) {
  let undo = false, gone = false;
  for (const path of paths) {
    if (share !== s) return;
    // (renamed or deleted by an editor: its change is taken where it is, #12001; not by its case alone, which is undone: here, #12156)
    if (docFile(s.doc, path) === null && !respelled(s.doc, path) && (isShared(s.doc, path) || s.away.has(path) || !drawingHere(path))) { gone = true; s.left.add(path); continue; }
    // (its file gone from the disk meanwhile: core/collab-late.js puts the change where it is, once published again, #9376)
    if (!drawingHere(path) && s.bases.has(path)) { gone = true; continue; }
    if (!drawingHere(path) || !drawingModel(s.doc, path)) { undo = true; continue; }
    if (!isShared(s.doc, path)) { collabLog(`WARNING: ${path}: an editor's change not written: the file is not shared.`, 'warn'); if (s.mine.has(path)) putBack(s, path); gone = true; continue; }
    if (!await writeMerged(s, path, { edited: true })) { putBack(s, path); s.late.written(path); }
  }
  if (undo) {
    collabLog(`WARNING: An editor's change undone (an editor changes the project's text files and drawings only): ${paths.filter(p => !drawingHere(p)).join(', ') || paths.join(', ')}.`, 'warn');
  }
  if (undo || gone) resync();   // (not waited for: what comes before it there, an editor's rename, waits for the drawings' writes, #12004)
}
// an editor's change of a drawing not written, put back: as the disk has it, with what the owner drew (their own step, so that they can undo it);
// with what they undid too, checked in a turn of its own, or not (`alone`)
function putBack(s, path, { alone = false } = {}) {
  s.refusals.set(path, { n: (s.refusals.get(path)?.n ?? 0) + 1, at: Date.now() });
  const mine = s.mine.get(path), again = !alone && mine?.alone, drawn = mine && drawingModel((alone && mine.alone) || mine.doc, path)?.model;
  s.mine.delete(path);
  revertDrawing(s.doc, path, s.bases);
  if (drawn) {
    const base = JSON.parse(mine.base), b = [...s.drawn].find(([d]) => d.path === path)?.[1];
    if (b) b.put(drawn, base); else putDrawing(s.doc, path, drawn, { base });
  }
  if (again) { s.mine.set(path, { doc: again, base: mine.base }); drawingEdits(s, [path]); }
}
// a drawing's merged model written to the disk when it is not what the disk has (its last text put, bases), through
// the import gate (an editor's change: the project untrusted first), its open editor clean, its HDL generated again;
// false: the gate refused it (said)
// a drawing's file of the disk, what another program changed in it put into the shared one: its text (null: not there, or kept apart)
async function pulled(path) {
  const s = share;
  if (!s || !liveDrawing(path) || !drawingModel(s.doc, path)) return null;
  let text = null;
  const run = s.drawing.then(async () => {
    if (share !== s) return;
    const { drawingFromDisk } = await import('/core/collab-disk.js'), disk = diskOf(s);
    const r = await fromDisk(drawingFromDisk, s, path, { ...disk, text: async p => (text = await disk.text(p)) });
    if (r.gone || r.apart) text = null;
    if (r.apart) s.queue.push({ changes: [{ path: r.apart, kind: 'created' }], project: false });
  });
  s.drawing = run.catch(() => {});
  await run.catch(() => { text = null; });
  return text;
}
const fromDisk = (drawingFromDisk, s, path, disk) => drawingFromDisk(s.doc, path, disk, s.bases, { warn: text => collabLog(`WARNING: ${text}.`, 'warn'), has: p => docFile(s.doc, p) !== null || !!filesState.fileTree?.includes(p) });
async function writeMerged(s, path, opts) {
  if (!drawingModel(s.doc, path) || share !== s) return true;
  const { drawingFromDisk, overRead, wroteLast } = await import('/core/collab-disk.js');
  // (what another program changed in it meanwhile first, #9532; a read of the disk meanwhile not published, #9489)
  const done = s.queue.own(), disk = diskOf(s);
  let n = 0, without = null;
  try {
    const r = await overRead(async () => { n = disk.saves(path); const x = await fromDisk(drawingFromDisk, s, path, disk); without ??= x.without ?? null; return x; },
      ifMatch => writeDrawing(s, path, { ...opts, ifMatch, without, last: text => wroteLast(path, text, n, disk) }));
    if (r.apart) { s.late.written(path); s.queue.push({ changes: [{ path: r.apart, kind: 'created' }], project: false }); }
    if (r.gone && opts?.edited) s.theirs.add(path);
    if (r.gone) s.queue.again();   // (core/collab-late.js puts the change where the file is, #9376)
    return r !== false;
  } finally { done(); }
}
async function writeDrawing(s, path, { edited = false, ifMatch = null, without = null, last = async () => true } = {}) {
  const r = drawingModel(s.doc, path);
  if (!r || share !== s) return true;
  // (after a save of the owner's, an editor's change come since: written in its own turn, checked there and the project untrusted first)
  if (!edited && s.waiting.get(path)) return true;
  edited ||= s.unchecked.has(path);
  if (r.dropped.length) pruneDrawing(s.doc, path);
  const text = drawingText(path, withView(path, r.model, s.bases.get(path)));   // (the owner's own wires' style kept, #4239)
  if (sameDrawing(text, s.bases.get(path))) { if (edited) { await untrustEdited(s); s.late.written(path); } return true; }   // (the disk has it, by a save of the owner's: #11391)
  let gated;
  try {
    const why = edited ? await notAllowed(s, path, text) : null;
    if (why) throw new Error(why);
    gated = gateEdit(path, text);
  } catch (e) { collabLog(`WARNING: ${path}: an editor's change not written: ${e.reason || e.message}.`, 'warn'); return false; }
  if (edited) await untrustEdited(s);
  // (#9489: a read of the disk that this write overlaps has the older drawing: not published, or it would take the change back)
  const done = s.queue.own();
  try {
    await quietly(() => s.orig.writeFile(s.project, path, gated, { ifMatch }));
    // (#11391: a save of the owner's written over it, answered first: its text the disk's, the structure's written again)
    if (!await last(gated)) { drawingEdits(s, [path]); return true; }
    s.bases.set(path, gated);
    const mine = s.mine.get(path);
    if (mine) { for (const doc of [mine.doc, mine.alone]) if (doc) putDrawing(doc, path, JSON.parse(gated), { base: JSON.parse(mine.base) }); mine.base = gated; }
    if (edited && s.waiting.get(path) === 1) checkedNow(s, path);
    s.late.written(path);
    // (renamed or deleted by an editor meanwhile: not made again, #12001; another spelling of its name is the same file, #6240)
    // (noted, else that rename takes this for another program's; what is another program's in it, which the renamed one lacks, left to be found so)
    const went = docFile(s.doc, path) === null && ![...s.doc.getMap('files').keys()].some(f => foldName(f) === foldName(path));
    noteDisk(s.doc, path, went ? without ?? gated : gated);
    if (went) return true;
    putFile(s.doc, path, gated);
    // (the shared one another meanwhile, the disk's version chosen while this was on its way: written over it, #11986)
    const now = share === s ? drawingModel(s.doc, path) : null;
    if (now && !sameDrawing(drawingText(path, withView(path, now.model, gated)), gated)) drawingWrite(s, () => writeMerged(s, path, { edited }));
  } finally { done(); }
  const d = docsState.docs.find(x => x.path === path && editorOf(x));
  if (d && sameDrawing(drawingText(path, modelOf(editorOf(d))), gated)) app.setDirty(d, false);
  // (its HDL made again, as its save does: core/drawing-sync.js, #4750)
  await hdlOf(path);
  return true;
}
const hdlOf = async path => (await import('./drawings.js')).syncDrawingHdl(path).catch(e => collabLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));

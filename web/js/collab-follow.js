// Following a shared project (#3181): the page opened at a link …/#follow=<room>.<key> (core/collab-link.js) asks the
// follower's name, joins the room on the relay of the server that served it (server/collab-relay.js), and opens the
// owner's project as it arrives, read only (collab-follow-api.js stands for api.js: nothing is written, nothing runs on
// the server). The project changes as the owner changes it (web/js/project-watch.js reloads what changed, "Changed
// by <owner>" in the console); the follower follows the owner's editor, the document they have in front and their
// cursor, or browses alone (opening another document); the toolbar shows who is in (collab-presence.js), its menu
// follows the owner again or stops following. Every message in the console. A room the owner's page hosts (#3227, a
// link …/#follow=<room>.<key>.host) is reached over WebRTC, its owner found at the meeting point (collab-host.js). An editor's
// link (#3182, …#edit=…) also edits the project's text files: their editors bound live (collab-bind.js); and its
// drawings edited live (#3183, every drawing: state diagrams, truth tables, ASM charts, Petri nets, schematics): their editors bound to the drawings' structures (collab-drawing.js).
// A connection to a relay lost is made again on its own (#3835), and one to a room its owner's page hosts, through the
// meeting point: "Reconnecting to
// <owner>…" in the toolbar meanwhile, the loss and the return in the console (an editor's changes made meanwhile sent
// once it is back). Its role changed by the owner (#3997: made an editor, or a viewer again): said in the console, its
// open documents opened again, editable or read only. The owner's activity followed too (#4002, collab-activity.js):
// the documents it has open (a simulation run again here, from the same files), the one in front, the split, the left
// pane's page, the Design view, the task, the Design pane's rows expanded and selected; the follower's own action there
// is browsing alone. A link's relay that is neither this Silinx's nor this browser's own is marked unknown in the
// follow dialog, Follow enabled only once the follower ticks that they know who runs it (#4742).
import { watchDone } from '/core/collab-versions.js';
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S, app, activateDoc, closeDoc } from './app.js';
import { collab, editsDrawingHere } from './collab-state.js';
import { renderPresence, setPresenceCommands } from './collab-presence.js';
import { followApi } from './collab-follow-api.js';
import { NAME_KEY, cleanName, relayOk, notHere, relaysHere } from './collab-share.js';
import { savedRelay } from './relay-setting.js';
import { docProject } from '/core/collab-doc.js';
import { keepBound, unbindAll } from './collab-bind.js';
import { keepDrawingsBound, unbindDrawings } from './collab-drawing.js';
import { gateEdit } from '/core/collab-doc.js';
import { drawingText } from '/core/collab-model.js';
import { followRoom, colorOf } from '/core/collab-client.js';
import { parseFollowLink, relayUrl, relayAddress } from '/core/collab-link.js';
import { followActivity, followState, watchOwnActions } from './collab-activity.js';
import { liveKeyOf } from './view-state.js';   // (the bench's drawing one document while its Try it runs, #8478)
import { watchLeave, canKeep, keepCopy, followEnded } from './collab-leave.js';
import { selectionOfDoc, showPeerSelection } from './collab-select-draw.js';
import { selectionAt } from '/core/collab-select.js';
import { openReport } from './collab-runs.js';
import { reportPath } from '/core/collab-runs.js';
import { keepWireStyles } from './collab-wire-view.js';
import { TRACK_MS, soon, trackOnEvents } from '/core/collab-pace.js';
import { collabLog } from './collab-log.js';
import { followerRecord, restoredDoc } from '/core/collab-resume.js';
import { keepOnReload, forgetRecord } from './collab-resume.js';
import { docsState } from './state-docs.js';
import { STUDENT_HASH, takeStudent } from './collab-class-tab.js';

const ARRIVE_MS = 20_000;
// (#8794: what the room says while its join is answered, before the project is followed: said once it is; an editor
// link the owner renewed told it follows read only, its owner's word now coming before the join's answer, #8762)
let early = [];
let fol = null;   // { name, session, following, driven (the owner's view last followed), top (a module's link's module, opened
                  //   once the project is, #3631), act (the owner's activity put on the page, #4002), front (the
                  //   document in front, as this page left it: another one brought there, once the project has opened (settled), is the
//   follower's) }

/** Whether a link's relay is unknown (#4742): neither one of this Silinx's (the site's, config.json's) nor the relay of
 *  this browser's settings. Whoever runs it sees the follower's address and name, so following through it is confirmed. */
export const unknownRelay = async r => !!r && !(await relaysHere()).includes(r) && relayAddress(savedRelay().address || '') !== r;

const d0 = p => docsState.docs.find(x => x.path === p && x.editor?.view);
const docPath = d => d?.path || (/^(sch|asm|tt|fsm|pn):/.test(String(d?.id || '')) ? String(d.id).replace(/^[a-z]+:/, '') : null);

/** At start-up, an address to follow (#follow=…): joined, the project's name returned once it arrived (null: not a
 *  link to follow, broken, refused, or the follower did not agree). The hash is cleared (a reload does not join again
 *  from it: from the record the page kept, #4850, resumeFollowing). */
export async function startFollowing(hash = location.hash) {
  // (a student's project opened from the class's page, #9238: its link handed over by that page, never in the address)
  if (hash === STUDENT_HASH) {
    hash = takeStudent();
    if (!hash) { history.replaceState(null, '', location.pathname + location.search); collabLog('ERROR: Follow a shared project: open it again from the class\'s page.', 'err'); return null; }
  }
  let link;
  try { link = parseFollowLink(hash); } catch (e) { history.replaceState(null, '', location.pathname + location.search); collabLog(`ERROR: Follow a shared project: ${e.message}.`, 'err'); return null; }
  if (!link) return null;
  history.replaceState(null, '', location.pathname + location.search);
  // (another Silinx's relay, #3227, or a Cloudflare relay on the site, #4543: as its Content-Security-Policy lets it connect to)
  if (link.relay && !await relayOk(link.relay)) { collabLog(`ERROR: Follow a shared project: ${notHere(link.relay)}: not followed.`, 'err'); return null; }
  if (api.standalone && link.via === 'relay' && !link.relay) { collabLog('ERROR: Follow a shared project: open its link at the address of the Silinx that shares it (the browser edition has no relay).', 'err'); return null; }
  let saved = '';
  try { saved = localStorage.getItem(NAME_KEY) || ''; } catch { /* none */ }
  const input = h('input', { type: 'text', value: saved, 'data-field': 'name', maxlength: 40, style: { width: '100%' } });
  // (a room the owner's page hosts: the public servers its follower reaches, named first, #3361)
  const servers = link.via === 'host' ? (await import('./collab-meet.js')).publicServers(link) : null;
  // (#4742: an unknown relay marked, Follow only once the follower confirms it)
  const unknown = await unknownRelay(link.relay), at = link.relay ? new URL(link.relay).host : '';
  const follow = { label: 'Follow', primary: true, disabled: unknown, value: () => cleanName(input.value) || 'Guest' };
  const trust = unknown ? h('input', { type: 'checkbox', 'data-field': 'trust-relay', onchange: () => { follow.el.disabled = !trust.checked; } }) : null;
  const name = await dialog({
    title: 'Follow a Shared Project',
    body: h('div', { class: 'collab-dlg' },
      h('p', {}, 'This link follows a project someone shares: you see its files and drawings as they change, read only, and what its owner does (their documents, views, simulations, Try it and runs).'),
      link.relay && !unknown ? h('p', {}, `Through the relay at ${at}.`) : null,
      unknown ? h('p', { class: 'collab-unknown-relay' }, `Through an unknown relay at ${at}: it is neither yours nor this Silinx's. Whoever runs it sees your IP address and the name you give here (not the project, which is encrypted).`) : null,
      unknown ? h('label', { class: 'collab-trust-relay', style: { display: 'block', margin: '0 0 8px' } }, trust, ' ', `I know who runs the relay at ${at}: follow through it`) : null,
      servers ? h('p', { class: 'collab-servers' }, servers) : null,
      h('label', {}, 'Your name, as they see it:'), input),
    buttons: [follow, { label: 'Cancel', value: null }],
  });
  if (!name) return null;
  try { localStorage.setItem(NAME_KEY, name); } catch { /* this page only */ }
  const WS = link.via === 'host' ? await (await import('./collab-host.js')).hostSocket(link) : undefined;
  if (link.via === 'host' && !WS) return null;
  let session;
  try { session = await joined(link, WS, name, link.sign, null, ARRIVE_MS); } catch (e) { collabLog(`ERROR: Follow a shared project: ${e.message}.`, 'err'); return null; }
  return followed(session, { hash, link, name });
}

// the room joined, the project arrived (`ms` at most): the session; its failure thrown
async function joined(link, WS, name, sign, resumed, ms) {
  let session;
  early = [];
  try {
    // (#3835: a relay's connection made again; a room the owner's page hosts, through the meeting point)
    session = await followRoom({ url: WS ? 'silinx-host:' : relayUrl(link.relay || location.href, 'follow'), WebSocket: WS, room: link.room, key: link.key, sign, owner: link.owner ?? null, user: { name }, onEvent: ev => onEvent(ev), resumed, ...(WS ? { transport: WS.rejoin } : {}) });
    await Promise.race([session.ready, new Promise((_, no) => setTimeout(() => no(new Error('the project did not arrive (is its owner still sharing it?)')), ms))]);
  } catch (e) { session?.close(); throw e; }
  return session;
}

/** A follow resumed after its page was reloaded (#4850): the record taken back at start-up (collab-resume.js): the
 *  same link, the name given then, no dialog; the document as it was, its client id the same (an editor's changes
 *  neither lost nor sent twice); the project's name once it arrived as it is now (null: not resumed, said). */
export async function resumeFollowing(rec) {
  try { return await resumeIt(rec); } finally { forgetRecord(); }
}
async function resumeIt(rec) {
  const no = why => { collabLog(`WARNING: Following the shared project did not resume after the page was reloaded (${why}): open its link again.`, 'warn'); return null; };
  let link;
  try { link = parseFollowLink(rec.hash); } catch (e) { return no(e.message); }
  if (!link) return no('not a link to follow');
  if (link.relay && !await relayOk(link.relay)) return no(notHere(link.relay));
  if (link.via === 'host' && !link.host) return no('its link has no owner\'s key: it was made by an earlier Silinx');
  let WS;
  if (link.via === 'host') { try { WS = await (await import('./collab-meet.js')).ownerFound(link, RESUME_MS); } catch (e) { return no(e.message); } }
  // (the relay may not have seen the page's old connection end yet: its client id still in the room, tried again)
  let session = null, last = null, told = false, clock = rec.session.clock;
  for (const t0 = Date.now(); !session && Date.now() - t0 < GONE_MS;) {
    try { session = await joined(link, WS, rec.name, rec.session.sign, { ...rec.session, clock, doc: restoredDoc(rec.session) }, RESUME_MS); } catch (e) {
      last = e;
      clock += 100;   // (its presence of this try is known there: the next one's is later, #12008)
      if (!/has this client id|^the connection to the relay ended$/.test(e.message)) break;   // (or ended with it, #12008)
      if (Date.now() - t0 > 3000 && !told) { told = true; collabLog('The shared project resumes once its relay sees that the connection of the page before was lost (a minute at most)…', 'info'); }
      await new Promise(r => setTimeout(r, 500));
    }
  }
  if (!session) return no(last?.message || 'the project did not arrive');
  return followed(session, { hash: rec.hash, link, name: rec.name, resumed: rec });
}
// (a follow resumed waits for the owner as long as the relay keeps its room for it: its page may be loading again too)
const RESUME_MS = 150_000;
// (a connection lost with no word, the network gone, is seen by the relay at its second ping with no answer: server/collab-relay.js, #11997)
const GONE_MS = 65_000;

// the project followed, its session joined: the page follows it
function followed(session, { hash, link, name, resumed = null }) {
  const { project, owner } = docProject(session.doc);
  fol = { name, hash, session, following: resumed ? resumed.following : true, driven: null, bound: new Map(), drawn: new Map(), top: resumed ? null : link.top || null, act: followState(), front: undefined };
  Object.assign(collab, { role: 'follower', owner: owner || session.owner()?.name || '?', project: project.name, session, editor: session.editor });
  const real = { ...api };   // (its own backend, for a copy kept once following ends, #4198)
  Object.assign(api, followApi(api, session.doc, { warn: text => collabLog(`WARNING: Follow a shared project: ${text}.`, 'warn'), activity: ch => session.activity(ch) }));
  setPresenceCommands(commands);
  // (its project's commands recorded for this page's Undo, through the room's backend, #5760)
  watchLeave(session, real, app.history.attach());
  // (the owner's answers to its editors' requests of the versions, #5742: in every participant's console)
  watchDone(session.doc, d => collabLog(d.line, d.ok ? 'info' : 'warn'), { owner: () => session.owner()?.client ?? null });
  watchOwnActions(() => { if (fol?.following && !fol.session.closed()) setFollowing(false); });
  setInterval(track, TRACK_MS);
  trackOnEvents(document, tracking.poke);   // (#4647: a key, a click, a selection: looked at a frame later)
  tracking.poke();   // (what arrived with the project: put now, not at the next look)
  draw();
  keepOnReload(kept);
  if (resumed?.anew === 'all') collabLog(`WARNING: a change of an editor who is a viewer now did not reach ${collab.owner}: the page was loaded again, to take the project as ${collab.owner} has it.`, 'warn');
  else if (resumed?.anew) collabLog(`WARNING: ${collab.owner} made you a viewer as you were changing the project: what you changed last was not taken. The page was loaded again: you follow the project, read only.`, 'warn');
  else if (resumed) collabLog(session.editor ? `Editing ${collab.owner}'s project "${project.name}" with them again after the page was reloaded.` : `Following ${collab.owner}'s project "${project.name}" again after the page was reloaded.`, 'ok');
  else if (session.editor) collabLog(`Editing ${collab.owner}'s project "${project.name}" with them: its text files and drawings change as you all edit them (Following ${collab.owner}, in the toolbar).`, 'ok');
  else collabLog(`Following ${collab.owner}'s project "${project.name}", read only: their changes appear as they make them, and what they do (their documents, views and selection) while you follow them (Following ${collab.owner}, in the toolbar).`, 'ok');
  for (const ev of early.splice(0)) onEvent(ev);
  return project.name;
}

/** A module's link (Share Module…, #3631), once the project followed is open: that module opened (its drawing,
 *  else its HDL), its follower browsing alone on it (Follow <owner>, in the toolbar, follows the owner's editor). */
export async function openFollowedTop() {
  // (#4002: the project open, with what its opening opened: a document brought to the front from now on is the follower's)
  if (fol) { fol.settled = true; fol.front = undefined; }
  // (#4647: the owner's view looked at now that the project is open, not at the next look: the look when it arrived
  // found no project open yet on a slow page, and nothing changes the owner's view meanwhile)
  if (fol) tracking.poke();
  if (!fol?.top) return;
  const top = fol.top;
  fol.top = null;
  fol.following = false;   // (the owner's view not brought to the front meanwhile)
  await (await import('./link-open.js')).showModule(top, true);
  collabLog(`Browsing alone on ${top}, the link's module (Follow ${collab.owner}, in the toolbar, follows ${collab.owner} again).`, 'info');
  draw();
}

/** A link to follow pasted into the address bar of this page, already open (#3318): only its fragment changed, so the
 *  page loads it again, as a new tab does (the browser asks first when a document is not saved). Not in the page that
 *  shares a project, whose sharing that would end: the console says so. */
export function followPasted() {
  if (collab.role !== 'owner') { location.reload(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  collabLog('WARNING: Follow a shared project: this page shares a project, which loading the link here would stop: open the link in another tab or window.', 'warn');
}

const commands = () => [
  fol?.session && !fol.session.closed() ? { label: `Follow ${collab.owner}`, checked: fol.following, action: () => setFollowing(!fol.following) } : null,
  fol?.session && !fol.session.closed() ? { label: 'Stop Following', action: () => stopFollowing() } : null,
  canKeep() ? { label: 'Keep a Copy', action: () => keepCopy() } : null,   // (following ended, #4198)
].filter(Boolean);

function setFollowing(on) {
  if (!fol) return;
  fol.following = on;
  fol.driven = null;
  fol.drivenKey = null;   // (the owner's view brought to the front again, even unchanged since: #3631)
  fol.act.forget();   // (and the owner's whole activity, #4002)
  collabLog(on ? `Following ${collab.owner}: their documents, views and selection.` : `Browsing alone: ${collab.owner} is no longer followed (Follow ${collab.owner}, in the toolbar, follows them again).`, 'info');
  draw();
  track();
}

/** Stops following: the project stays as it was, read only. */
async function stopFollowing() {
  if (!fol?.session || fol.session.closed()) return;
  forgetRecord();   // (#4850: a reload resumes nothing)
  await fol.session.close();
}
// (the follow as its page keeps it for a reload, #4850)
const kept = () => {
  if (!fol?.session || fol.session.closed()) return null;
  if (fol.anew !== 'viewer') bindOpen();   // (what was typed in a document just opened, not live yet: in what is kept, #12009)
  return followerRecord({ hash: fol.hash, name: fol.name, session: fol.session.snapshot(), following: fol.following, anew: fol.anew ?? null });
};

function draw() {
  if (!fol) return;
  const closed = fol.session.closed(), lost = !closed && (!fol.session.connected() || fol.session.away());
  const label = closed ? 'Not shared any more' : lost ? `Reconnecting to ${collab.owner}…` : fol.following ? `Following ${collab.owner}` : `Follow ${collab.owner}`;
  renderPresence({ label, me: { name: fol.name, role: fol.session.editor ? 'editor' : 'viewer', color: colorOf(fol.session.doc.clientID), me: true }, peers: closed || lost ? [] : fol.session.peers() });
}

function onEvent(ev) {
  if (!fol) { if (['error', 'own'].includes(ev.type)) early.push(ev); return; }
  if (ev.type === 'peers' || ev.type === 'activity') { draw(); track(); }
  else if (ev.type === 'offline') {
    collabLog(`WARNING: The connection to ${collab.owner}'s project "${collab.project}" was lost: reconnecting${collab.editor ? ' (your changes meanwhile are sent once it is back)' : ' (what you see is as it was then until it is back)'}.`, 'warn');
    draw();
    clearShown();
  } else if (ev.type === 'away') {
    // (#4850: the owner's page loading again, or its connection lost: the relay keeps its room for it a while)
    const wait = ev.grace ? ` (at most ${Math.round(ev.grace / 60_000)} minute${Math.round(ev.grace / 60_000) === 1 ? '' : 's'})` : '';
    collabLog(`WARNING: ${collab.owner}'s connection to the shared project "${collab.project}" was lost: reconnecting, waiting for them to come back${wait}; what you see is as it was then.`, 'warn');
    draw();
    clearShown();
  } else if (ev.type === 'back') { collabLog(`${collab.owner} is back: "${collab.project}" as it is now.`, 'ok'); draw(); track(); }
  else if (ev.type === 'online') { collabLog(`Reconnected to ${collab.owner}'s project "${collab.project}"${collab.editor ? ': your changes made meanwhile are sent' : ''}.`, 'ok'); draw(); track(); }
  else if (ev.type === 'closed') {
    // (one's own Stop Following: said, not warned, #4201; the owner's end or a connection lost for good: warned)
    if (ev.stopped) collabLog(`Stopped following ${collab.owner}'s project "${collab.project}": what you see is as it was then.`, 'info');
    else collabLog(`WARNING: ${collab.owner}'s project "${collab.project}" is no longer followed (${ev.reason}): what you see is as it was then.`, 'warn');
    draw(); clearShown(); ended();
  }
  else if (ev.type === 'role') roleChanged(ev);
  else if (ev.type === 'anew') anew('all');
  else if (ev.type === 'own') {
    for (const [path, apart] of ev.kept) collabLog(`WARNING: ${path}: what you typed inside the change that ${collab.owner} does not have is kept in ${apart}.`, 'warn');
    if (ev.left.length) collabLog(`WARNING: what you changed in ${ev.left.join(', ')}, of a part that ${collab.owner} does not have, was not taken: change it again.`, 'warn');
  }
  else if (ev.type === 'error') collabLog(`${ev.fatal ? 'ERROR' : 'WARNING'}: Follow a shared project: ${ev.message}.`, ev.fatal ? 'err' : 'warn');
}

// the owner's word of this participant's role (#3997): an editor (the key renewed: nothing changes here) or a viewer;
// the open documents opened again, editable or read only, the one in front kept in front
async function roleChanged(ev) {
  if (ev.renewed) return;
  if (ev.refused) { anew('viewer'); return; }
  const editor = ev.role === 'editor';
  if (collab.editor === editor) return;
  collab.editor = editor;
  collabLog(editor ? `${collab.owner} made you an editor: you edit the project's text files and drawings with them.` : `${collab.owner} made you a viewer: you follow the project, read only.`, 'info');
  await reopenDocs();
  fol.drivenKey = null;
  fol.front = undefined;
  draw();
  track();
}

// a change of this editor's not taken, the owner making it a viewer meanwhile (#12003): this page's document has it and the project
// does not, so what it would change later would reach nobody; or another's the owner never had ('all'): the page is loaded again, to
// take the project as it is, what this editor typed kept
function anew(why) {
  if (fol.anew) return;
  fol.anew = why;
  if (why === 'all') bindOpen();
  for (const d of docsState.docs) if (docPath(d)) { d.dirty = false; clearTimeout(d._autosave); }
  location.reload();
}

// the others' carets and the owner's selection, no longer shown (the connection lost, the sharing ended)
const clearShown = () => { for (const d of docsState.docs) { d.editor?.setPeers?.([]); showPeerSelection(d, []); } };

// the open documents opened again (an editor's role changed, #3997; following ended, #4198: read only), the one in front
// kept in front; not the follower's own documents
async function reopenDocs() {
  fol.front = undefined;
  unbindAll(fol.bound);
  unbindDrawings(fol.drawn);
  const open = [];
  for (const d of [...docsState.docs]) {
    const p = docPath(d);
    if (!p) continue;
    if (docsState.active === d) open.push(p); else open.unshift(p);
    d.dirty = false;
    await closeDoc(d);
  }
  for (const p of open) await app.openFile(p).catch(() => {});
}

// following ended (#4198): nothing left editable (an editor's documents opened again, read only), a copy offered
async function ended() {
  if (collab.editor) { collab.editor = false; await reopenDocs(); }
  followEnded();
}

// a drawing's merged model through the import gate (#3361): refused, not shown, said once
const refusedDrawings = new Set();
function shownDrawing(path, model) {
  try { gateEdit(path, drawingText(path, model)); return true; } catch (e) {
    const why = `${path}: ${e.reason || e.message}`;
    if (!refusedDrawings.has(why)) { refusedDrawings.add(why); collabLog(`WARNING: Follow a shared project: ${path}: not shown: ${e.reason || e.message}.`, 'warn'); }
    return false;
  }
}

// the open text editors, live (#3182: an editor's own files to edit, the others read only), and its drawings
function bindOpen() {
  keepBound(fol.bound, docsState.docs, fol.session.doc.getMap('files'), p => !!d0(p) && api.shown(p));
  // (an editor's drawings edited live, #3183: a merged model shown once it passes the import gate, as any file, #3361)
  keepDrawingsBound(fol.drawn, docsState.docs, fol.session.doc, editsDrawingHere, { say: text => collabLog(text, 'warn'), accept: (m, path) => shownDrawing(path, m) });
}

// the owner's view followed; the follower's own, told; the others' cursors in the open text editors
let busy = false, again = false;
const tracking = soon(() => track());
async function track() {
  if (!fol || fol.session.closed()) return;
  if (busy) { again = true; return; }   // (#4647: what came meanwhile looked at once this one has ended)
  busy = true;
  try {
    const owner = fol.session.owner();
    const v = owner?.view;
    const mine = docPath(docsState.active);
    // (another document brought to the front by the follower: they browse alone)
    if (fol.following && fol.settled && fol.front !== undefined && liveKeyOf(docsState.active) !== fol.front) setFollowing(false);
    // (the owner's activity, #4002: its documents, the one in front, its views, its selection)
    if (fol.following && S.project?.name === collab.project) await followActivity(fol.act, ch => fol.session.activity(ch), () => fol.following);
    if (fol.following && v?.path && S.project?.name === collab.project) {
      const key = JSON.stringify(v);
      if (fol.drivenKey !== key) {
        fol.drivenKey = key;
        // (a report of the owner's build: once its text has come, #4002)
        if (mine !== v.path) await (reportPath(v.path) ? openReport(`file:${v.path}`, ch => fol.session.activity(ch)) : app.openFile(v.path));
        const d = fol.following ? docsState.docs.find(x => docPath(x) === v.path) : null;   // (browsing alone meanwhile, #4865)
        if (d && docsState.active !== d) activateDoc(d);
        if (d?.editor && v.line !== null) d.editor.setCursor({ line: v.line, ch: v.ch ?? 0 });
        fol.driven = v;
      }
    }
    fol.front = liveKeyOf(docsState.active);
    bindOpen();
    // (the wires' style of its schematics and circuits: this participant's own, remembered for this project, #4239)
    if (S.project?.name === collab.project) keepWireStyles(docsState.docs, { owner: collab.owner, project: collab.project });
    const here = docPath(docsState.active);
    fol.session.setView(here ? { path: here, line: docsState.active?.editor?.getCursor?.().line ?? null, ch: docsState.active?.editor?.getCursor?.().ch ?? null, sel: selectionOfDoc(docsState.active) } : null);
    const peers = fol.session.peers();
    for (const d of docsState.docs) {
      if (!d.editor?.setPeers) continue;
      const p = docPath(d);
      d.editor.setPeers(peers.filter(x => x.view?.path === p && x.view.line !== null).map(x => ({ name: x.name, color: x.color, line: x.view.line, ch: x.view.ch ?? 0 })));
    }
    // (the owner's selection while they are followed, #4192: in their colour, the follower's own unchanged)
    for (const d of docsState.docs) {
      const sel = fol.following && owner ? selectionAt(owner.view, docPath(d)) : null;
      showPeerSelection(d, sel ? [{ name: owner.name, color: owner.color, sel }] : []);
    }
  } finally {
    busy = false;
    if (again) { again = false; tracking.poke(); }
  }
}


// A shared project's owner's activity in the page (#4002, core/collab-activity.js): the owner's page sends where it is
// (`ui`: the open documents, the one in front, the split, the left pane's page, the Design view, the Tasks interface's
// task, as a design link's view, #2886) and its Design pane (`design`: the row selected, the rows expanded); a
// follower's page, while it follows the owner, puts them on the page: the owner's documents opened (a simulation run
// again, the page's own, from the same files), those the owner closes closed (of those it opened, not the follower's
// own), the same one in front, the same view, page and task, the same rows expanded and selected. What the follower
// does on its own there (a row selected or expanded, another page, view or task) is browsing alone (onOwn), as bringing
// another document to the front is (web/js/collab-follow.js). The processes the owner runs: collab-runs.js; its
// simulations: collab-sim.js (a click, a key or the wheel in the follower's SSim is its own too); its Try it:
// collab-try.js (a click, a key or an input in the follower's Try it is its own, #4244; the bench's run too, #8478). No
// `emu` channel since #8372 phase 6 (collab-emu.js, Try it's own view's boards, gone with it).
import { S, activateDoc, closeDoc, setView, showLeftPage } from './app.js';
import { renderHierarchy } from './design.js';
import { currentViewState, reopenDoc, liveKeyOf } from './view-state.js';
import { restoreSplit } from './split-view.js';
import { applyLayout, layoutNow } from './tasks.js';
import { encodeUi } from '/core/design-link.js';
import { designActivity, followedDesign, followedUi } from '/core/collab-channels.js';
import { followRuns, openReport, runsPublisher } from './collab-runs.js';
import { followSim, simNow } from './collab-sim.js';
import { followTry, tryNow } from './collab-try.js';
import { panes } from './state-panes.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';

/** The owner's page: its activity sent (each channel only when it changed: core/collab-client.js publish), by
 *  publish() in its sharing's tracking; stop() at its end. */
export function ownerActivity(session) {
  const runs = runsPublisher(session);
  const out = {
    publish() {
      if (!S.project) return;
      runs.publish();   // (its reports before its view: a report open there is known when the view comes)
      try {
        session.publish('ui', encodeUi(currentViewState(liveKeyOf), layoutNow()));   // (the bench's drawing its own while it runs, #8478)
        session.publish('design', designActivity(panes.selKey, panes.treeOpen));
        session.publish('sim', simNow());
        session.publish('try', tryNow());   // (its Try it, #4244)
      } catch { /* (too large: not sent, the followers keep the last one) */ }
    },
    stop: () => runs.stop(),
  };
  return out;
}

/** A follower's state of the owner's activity: { applied: { ui, design } (what was last put on the page), opened (the
 *  documents it opened from the owner's) }; forget() makes the next follow put it all again. */
export function followState() {
  const st = { applied: {}, opened: new Set() };
  st.forget = () => { st.applied = {}; st.tries = null; st.selPending = false; };   // (each Try it put again whole: the follower's own steps undone, #8478)
  return st;
}

/** The owner's activity put on the follower's page (`get`: the session's activity), what changed since the last time;
 *  `live()` false once the follower browses alone (#4865: their own action while a document was opening here, the rest
 *  not put on the page, not the owner's document brought to the front over the follower's). */
export async function followActivity(st, get, live = () => true) {
  if (await followRuns(st, get)) st.applied.ui = null;   // (its reports changed: a report the owner has open may open now)
  if (!live()) return;
  const ui = get('ui'), uiKey = JSON.stringify(ui);
  if (ui !== null && st.applied.ui !== uiKey) {
    st.applied.ui = uiKey;
    const u = followedUi(ui);
    if (u) { await applyUi(st, u, get, live); st.applied.design = null; }   // (a view changed: its selection put again)
    if (!live()) return;
  }
  // (#8076: a row selected that the page has not drawn yet, its project still opening or its Design pane still filling,
  // looked for again at the next look until it is there, not taken for put)
  const design = get('design'), designKey = JSON.stringify(design);
  if (design !== null && (st.applied.design !== designKey || st.selPending)) {
    const first = st.applied.design !== designKey;
    st.applied.design = designKey;
    const d = followedDesign(design);
    st.selPending = !!d && !applyDesign(d, first);
  }
  await followSim(st, get);
  if (!live()) return;
  await followTry(st, get);
}

async function applyUi(st, { view: v, layout }, get, live) {
  if (v.view && v.view !== designState.view) setView(v.view);
  if (v.page && v.page !== panes.leftPage) showLeftPage(v.page);
  const have = new Set(docsState.docs.map(liveKeyOf));
  for (const id of v.open) {
    if (!have.has(id) && (await openReport(id, get) || await reopenDoc(id))) st.opened.add(id);
    if (!live()) return;   // (the follower's own document in front meanwhile stays there, #4865)
  }
  for (const d of [...docsState.docs]) {
    const k = liveKeyOf(d);
    if (st.opened.has(k) && !v.open.includes(k)) { st.opened.delete(k); await closeDoc(d); }
  }
  if (!live()) return;
  const find = k => docsState.docs.find(d => liveKeyOf(d) === k);
  restoreSplit(v.split, find, v.open);
  const front = v.active && find(v.active);
  if (front && docsState.active !== front) activateDoc(front);
  if (layout) applyLayout(layout);
}

// the owner's Design pane put on the page (`first`: what it is changed since the last time); whether its row selected was
// there to select (none selected: true)
function applyDesign(d, first = true) {
  if (first) for (const [k, on] of d.open) panes.treeOpen.set(k, on);
  if (!S.project) return false;
  // (drawn again when it changed, or when its selection was not put yet: not at every look for a row still to come)
  if (first || panes.selKey !== d.sel) { panes.selKey = d.sel; renderHierarchy(); }
  if (!d.sel) return true;
  const row = document.querySelector(`#hier [data-key="${CSS.escape(d.sel)}"]`);
  if (row) row.dispatchEvent(new MouseEvent('click'));   // (its selection: its Processes; not the follower's own click)
  return !!row;
}

// what a follower does there on its own: a click (a row, its twisty, a page, a view, a task) or the Design tree's keys
// (#4244: in a Try it, its panel, its strip or a circuit tried out; the button that opens or closes it)
const TRY = '.try-it, .try-it-body, .se-simbar, [data-lv], .circ-simulating .circ-canvas, .try-btn, .se-btn[data-act=sim]';
const OWN = `#hier .row, #left-tabs .tab, .task-btn, .isim, ${TRY}`;   // (the bench's Try it's board too, #8478: TRY)
const TREE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];
/** Calls onOwn() at the follower's own action on what the owner's activity drives. */
export function watchOwnActions(onOwn) {
  document.addEventListener('click', e => { if (e.isTrusted && e.target.closest?.(OWN)) onOwn(); }, true);
  // (#5541: a mouse's or a pen's button pressed there too: the owner's activity arriving before its release drew the
  // Design pane again under it, and no click came; a finger's touch may be a scroll, its tap's click is the action)
  document.addEventListener('pointerdown', e => { if (e.isTrusted && e.button === 0 && e.pointerType !== 'touch' && e.target.closest?.(OWN)) onOwn(); }, true);
  document.addEventListener('keydown', e => { if (e.isTrusted && ((TREE_KEYS.includes(e.key) && e.target.closest?.('#hier')) || e.target.closest?.(`.isim, ${TRY}`))) onOwn(); }, true);
  document.addEventListener('wheel', e => { if (e.isTrusted && e.target.closest?.('.isim')) onOwn(); }, { capture: true, passive: true });
}

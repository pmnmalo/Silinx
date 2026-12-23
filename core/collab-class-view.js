// A class followed, as its page shows it (#9238, web/js/collab-class-page.js): the rows' order, the run shown of each, how
// long ago, the counts; from followClass's rows (core/collab-class.js), with no page.

/** The orders of the rows, and their names. */
export const CLASS_ORDERS = Object.freeze({ look: 'Needs a look', name: 'Student', activity: 'Last activity' });

/** A row's state in words (following: who is in it is shown instead). */
export const CLASS_STATES = Object.freeze({ waiting: 'waiting to join', joining: 'joining…', following: 'following', reconnecting: 'reconnecting…',
  away: 'connection lost', lost: 'not reached', ended: 'not shared any more', failed: 'cannot be followed' });

// (the flow's processes, in its order: web/js/processes.js's ids)
const FLOW = { synth: 'Synthesize', translate: 'Translate', map: 'Map', par: 'Place & Route', impl: 'Implement Design', bitgen: 'Generate Programming File' };
const MARKS = ['running', 'err', 'warn', 'ok'];

/** The process shown of a project's marks ({ id: mark }; when each ran is not known): the one running, else the one that
 *  failed, else the furthest of the flow: { id, mark, label (null: none of the flow's) }, or null: none ran. */
export function runShown(runs = {}) {
  const at = id => Object.keys(FLOW).indexOf(id);
  const list = Object.entries(runs).filter(([, m]) => MARKS.includes(m)).sort((a, b) => at(b[0]) - at(a[0]));
  const found = list.find(([, m]) => m === 'running') || list.find(([, m]) => m === 'err') || list[0];
  return found ? { id: found[0], mark: found[1], label: Object.hasOwn(FLOW, found[0]) ? FLOW[found[0]] : null } : null;
}

const NOT_IN = new Set(['lost', 'ended', 'failed']);
// (what needs a look first: a run that failed, a student not followed, then the longest without a change)
const rank = r => (NOT_IN.has(r.state) ? 1 : runShown(r.runs)?.mark === 'err' ? 0 : 2);
const byName = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' });
const SORTS = {
  look: (a, b) => rank(a) - rank(b) || (rank(a) === 2 ? (a.at ?? 0) - (b.at ?? 0) : 0) || byName(a, b),
  name: byName,
  activity: (a, b) => (b.at ?? 0) - (a.at ?? 0) || byName(a, b),
};
/** The rows in an order (CLASS_ORDERS'). */
export const classOrder = (rows, by = 'look') => [...rows].sort(SORTS[by] ?? SORTS.look);

/** How long ago `at` was, in words ('': no time). */
export function ago(at, now) {
  if (at === null || at === undefined) return '';
  const s = Math.max(0, Math.floor((now - at) / 1000));
  return s < 5 ? 'just now' : s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`;
}

/** What a row's last activity was, in words ('': none seen). */
export const didText = did => (!did ? '' : did.kind === 'edit' ? (did.path ? `Edited ${did.path}` : 'Edited the project') : did.kind === 'runs' ? 'Ran a process' : 'Moved to another place');

/** The status line's counts: the students, and those in each kind of state, the empty ones left out. */
export function classCounts(rows) {
  const n = (...states) => rows.filter(r => states.includes(r.state)).length;
  return [`${rows.length} student(s)`, ...[[n('following'), 'connected'], [n('waiting', 'joining', 'reconnecting', 'lost'), 'connecting'], [n('away'), 'away'],
    [n('ended'), 'not shared'], [n('failed'), 'failed']].filter(([k]) => k).map(([k, what]) => `${k} ${what}`)];
}

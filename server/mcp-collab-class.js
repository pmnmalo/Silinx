// A class followed by the MCP server (#9238, #2674): follow_project's `links`, as the class's page follows one
// (web/js/collab-class-page.js), through the same core: the list read (core/collab-class-list.js), the rooms joined at a
// pace, read only (core/collab-class.js), each student a line (core/collab-class-view.js). One class a server, followed
// between the calls: its links given once, then links: [] says how it is. The links are secrets, and so is a room's id:
// no answer nor error has them, a problem of the list said by its line's number. What the students wrote (their names,
// projects, files) goes on one line each, so that a name of theirs never reads as another student's line.
import { followClass } from '../core/collab-class.js';
import { parseClass, CLASS_MAX } from '../core/collab-class-list.js';
import { parseFollowLink } from '../core/collab-link.js';
import { classOrder, classCounts, runShown, ago, didText, CLASS_STATES } from '../core/collab-class-view.js';
import { toolError } from './mcp-util.js';

// how long a call waits for the students joining (ms); then for who is in each project, which comes right after it
const CLASS_WAIT = Object.freeze({ join: 30_000, seen: 1000 });
const NOT_FOLLOWED = new Set(['lost', 'ended', 'failed']);
const MARKS = { running: 'running', err: 'failed', warn: 'done with warnings', ok: 'done' };
const oneLine = v => String(v ?? '').replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();

/** A row (core/collab-class.js) as its line of the answer, at the time `now`. */
export function studentLine(r, now) {
  const name = oneLine(r.label) || '(no name yet)', run = runShown(r.runs), inIt = !NOT_FOLLOWED.has(r.state);
  const parts = [
    ...(r.state === 'following' ? [] : [`${CLASS_STATES[r.state]}${r.reason && !inIt ? ` (${oneLine(r.reason)})` : ''}`]),
    ...(r.project ? [`project '${oneLine(r.project)}'`] : []),
    ...(r.file ? [`${oneLine(r.file)}${Number.isInteger(r.line) ? ` line ${r.line + 1}` : ''}`] : []),
    ...(r.at !== null ? [`${oneLine(didText(r.did))} ${ago(r.at, now)}`] : r.project ? ['no activity seen yet'] : []),
    ...(run ? [`last run: ${oneLine(run.label ?? run.id)} ${MARKS[run.mark]}`] : []),
    ...(inIt && r.others.length ? [`also in it: ${r.others.map(oneLine).join(', ')}`] : []),
  ];
  return `${name}: ${parts.join('; ')}`;
}
const studentData = r => {
  const run = runShown(r.runs);
  return { student: oneLine(r.label), state: r.state, reason: r.reason, project: r.project, top: r.top, file: r.file, line: r.line,
    lastActivity: r.at === null ? null : { at: new Date(r.at).toISOString(), ...r.did }, lastRun: run && { process: run.label ?? run.id, mark: run.mark }, others: [...r.others] };
};

const until = async (fn, ms) => { for (const t0 = Date.now(); !fn() && Date.now() - t0 < ms;) await new Promise(r => setTimeout(r, 25)); };

/**
 * The class of a MCP server. `allowed(link)` throws for an address it may not reach (parseFollowLink's link: share_project's
 * and follow_project's own rule, said for its line); `socket()` -> its WebSocket; `hosted(link)`: followClass's.
 * Returns { run({ links, name, stop }) (follow_project's result), close() }.
 */
export function mcpClass({ allowed, socket, hosted, wait = CLASS_WAIT }) {
  let cls = null, user = null;
  const leave = async () => { const c = cls; cls = null; user = null; await c?.close(); };
  const at = room => cls?.rows().find(r => cls.student(r.id)?.id === room) ?? null;

  // the links' lines read, those of an address not allowed problems too; each student with their line's number
  const read = links => {
    const { students, problems } = parseClass(links.join('\n'));
    const lines = links.join('\n').split(/\r\n|\r|\n/), taken = [];
    for (const s of students) {
      const line = lines.findIndex(l => l.includes(s.id)) + 1;
      try { allowed(parseFollowLink(s.link)); taken.push({ ...s, line }); } catch (e) { problems.push({ line, message: e.message.replace(/^link: /, '') }); }
    }
    return { students: taken, problems };
  };
  const inOrder = problems => problems.sort((a, b) => a.line - b.line);
  const said = problems => inOrder(problems).map(p => `WARNING: links, line ${p.line}: ${p.message}`);

  async function run({ links, name, stop = false }) {
    const { students, problems } = read(links);
    if (stop) return stopped(students, problems, !links.length);
    if (!links.length && !cls) throw toolError('links: no class is followed (give the students\' links, one an item)');
    if (cls && name && name !== user) throw toolError(`name: the class is followed as ${user} already (stop: true with links: [] leaves it)`);
    if (links.length && !students.length) throw toolError(`links: none to follow${inOrder(problems).map(p => `\nline ${p.line}: ${p.message}`).join('')}`);
    const WebSocket = cls ? null : await socket();
    if (!cls) {
      user = name || 'MCP agent';
      cls = followClass({ user: { name: user }, WebSocket, hosted });
    }
    const mine = cls;
    // (a link given again: joined again when it is not followed, as Try Again)
    let room = CLASS_MAX - mine.rows().length;
    const fresh = [];
    for (const s of students) {
      const r = at(s.id);
      if (r) mine.retry(r.id);
      else if (room-- > 0) fresh.push(s);
      else problems.push({ line: s.line, message: `a class has ${CLASS_MAX} students at most` });
    }
    mine.add(fresh);
    await until(() => !mine.rows().some(r => r.state === 'waiting' || r.state === 'joining'), wait.join);
    await until(() => mine.rows().every(r => r.state !== 'following' || mine.session(r.id)?.owner()), wait.seen);
    if (cls !== mine) throw toolError('links: the class was left meanwhile');
    const rows = classOrder(mine.rows()), now = Date.now(), joining = rows.some(r => r.state === 'waiting' || r.state === 'joining');
    return {
      text: [`Following a class as ${user}, read only (each student sees that name): ${classCounts(rows).join(', ')}.`,
        ...rows.map(r => studentLine(r, now)),
        ...(joining ? ['Some are still joining: links: [] says how they are.'] : []), ...said(problems)].join('\n'),
      data: { following: true, name: user, students: rows.map(studentData), problems },
      untrusted: 'the students\' names, projects and files',
    };
  }

  async function stopped(students, problems, all) {
    if (!cls) throw toolError('links: no class is followed');
    const rows = all ? cls.rows() : students.map(s => at(s.id)).filter(Boolean);
    if (!rows.length) throw toolError('links: none of them is followed');
    if (rows.length === cls.rows().length) await leave();
    else for (const r of rows) await cls.remove(r.id);
    const left = cls?.rows().length ?? 0;
    return { text: [`Stopped following ${rows.length} student(s)${left ? `; ${left} still followed` : ''}.`, ...said(problems)].join('\n'),
      data: { following: left > 0, stopped: rows.length, left, problems }, untrusted: false };
  }

  return { run, close: leave };
}

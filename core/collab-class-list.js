// A class's list (#9238): the students a teacher follows, one a line, each with the link to follow their shared project
// (core/collab-link.js), as pasted or read from a file, and written back to one:
//   Group 1, https://…/#view=…
//   https://…/#view=…  Group 2
// What is around the link is the student's name (none: their project's owner's name, once it arrives); a line with no link
// or with a second one (its room would be read as the name) is a problem of its own, said with its number, the others
// taken. A teacher only reads: an editors' link is taken as the
// viewers' of the same room, its signing key dropped, so that neither the page nor a list saved keeps it. The links hold
// the projects' keys: a list is the user's file, never kept by Silinx.
import { parseFollowLink, followLink } from './collab-link.js';

/** The students of a list at most (a Silinx server's relay keeps 32 rooms, core/collab-room.js ROOM_LIMITS). */
export const CLASS_MAX = 32;
const LABEL_MAX = 40;   // (a participant's name's)
// (a link is one word: no quote, comma nor semicolon, which a table's columns are separated with)
const LINK_RE = /[a-z][a-z0-9+.-]*:\/\/[^\s,;"'<>]+/i;

/** A student's name in a list: one line, no quotes nor separators around it, LABEL_MAX characters at most. */
const labelOf = text => String(text).replace(/\s+/g, ' ').replace(/^[\s,;"']+|[\s,;"']+$/g, '').slice(0, LABEL_MAX).trim();

/** The viewers' link of a link to follow (parseFollowLink's `l`): no signing key, no module to open on. */
const viewLink = l => followLink(l.base, l.room, l.key, l.via, null, l.relay ?? null, l.host ?? null, l.owner ?? null);

/** A list read: { students: [{ id (the room's), label ('': none), link (the viewers'), edit (it was an editors' link) }],
 *  problems: [{ line, message }] }. `have`: the rooms followed already (their ids), a link to one of them a problem. */
export function parseClass(text, { have = [], max = CLASS_MAX } = {}) {
  const students = [], problems = [], at = new Map([...have].map(id => [id, 0]));
  String(text ?? '').split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = i + 1, no = message => problems.push({ line, message });
    // (an empty line, a comment: '# …')
    if (!raw.trim() || /^\s*#\s/.test(raw)) return;
    const m = LINK_RE.exec(raw);
    if (!m) { no('no link to follow'); return; }
    if (/#(view|follow|edit)=/i.test(raw.slice(0, m.index) + ' ' + raw.slice(m.index + m[0].length))) { no('more than one link (a line a student)'); return; }
    let l = null;
    try { l = parseFollowLink(m[0]); } catch (e) { no(e.message); return; }
    if (!l) { no('not a link to follow'); return; }
    if (at.has(l.room)) { no(at.get(l.room) ? `the same project as line ${at.get(l.room)}` : 'this project is followed already'); return; }
    if (at.size >= max) { no(`a class has ${max} students at most`); return; }
    at.set(l.room, line);
    students.push({ id: l.room, label: labelOf(`${raw.slice(0, m.index)} ${raw.slice(m.index + m[0].length)}`), link: viewLink(l), edit: l.sign !== null });
  });
  return { students, problems };
}

/** A list written, as parseClass reads it: a line a student. */
export const classText = students => students.map(s => `${labelOf(s.label ?? '') ? `${labelOf(s.label)}, ` : ''}${s.link}\n`).join('');

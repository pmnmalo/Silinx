// A class's list (#9238, core/collab-class-list.js): the students' links read from a text, pasted or a file's: the names
// around them, an editors' link taken as the viewers', a line that is not one said with its number, a project twice, past
// the maximum; written back and read again the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClass, classText, CLASS_MAX } from '../core/collab-class-list.js';
import { followLink, parseFollowLink, withTop } from '../core/collab-link.js';
import { ROOM_LIMITS } from '../core/collab-room.js';

const KEY = 'k'.repeat(43), SIGN = 's'.repeat(129), PUB = 'p'.repeat(86), BASE = 'https://silinx.example.org/app/';
const room = n => String(n).padStart(22, 'r');
const link = (n, ...rest) => followLink(BASE, room(n), KEY, ...rest);

test('a list: a line a student, the name before or after the link, quoted, tabbed or none; empty lines and comments left out', () => {
  const { students, problems } = parseClass([
    '# Monday\'s class', '', `Group 1, ${link(1)}`, `${link(2)}\tGroup  2 `, `"Group 3","${link(3)}"`, link(4), `Ana & Rui; ${link(5)}`, `${link(6)},Group 6`,
  ].join('\r\n'));
  assert.deepEqual(problems, []);
  assert.deepEqual(students.map(s => [s.id, s.label]), [[room(1), 'Group 1'], [room(2), 'Group 2'], [room(3), 'Group 3'], [room(4), ''], [room(5), 'Ana & Rui'], [room(6), 'Group 6']]);
  assert.deepEqual(students.map(s => s.link), [1, 2, 3, 4, 5, 6].map(n => link(n)));
  assert.ok(students.every(s => s.edit === false));
  assert.equal(parseClass(`${'x'.repeat(60)} ${link(1)}`).students[0].label.length, 40);
  for (const none of ['', '\n\n', null, undefined]) assert.deepEqual(parseClass(none), { students: [], problems: [] });
});

test('an editors\' link is taken as the viewers\' of its room: no signing key left, its relay and its owner\'s keys kept; a module\'s link opens on none', () => {
  const edit = link(1, 'relay', SIGN, 'https://relay.example.org', null, PUB);
  const { students: [s], problems } = parseClass(`Group 1, ${edit}`);
  assert.deepEqual(problems, []);
  assert.equal(s.edit, true);
  assert.ok(!s.link.includes(SIGN) && !s.link.includes('edit='));
  assert.deepEqual(parseFollowLink(s.link), { ...parseFollowLink(edit), sign: null });
  const hosted = link(2, 'host', null, 'https://relay.example.org', PUB, PUB);
  assert.equal(parseClass(withTop(hosted, 'top')).students[0].link, hosted);
  assert.equal(parseClass(`${BASE}#follow=${room(3)}.${KEY}`).students[0].link, link(3), 'a link of before #view=');
});

test('a line that is no student is said with its number, the others taken: no link, another link, a broken one, a project twice or followed already', () => {
  const { students, problems } = parseClass(['Group 1', `Group 2, ${link(2)}`, 'Group 3, https://example.org/', `Group 4, ${BASE}#view=abc`, `Group 5, ${link(2)}`, `Group 6, ${link(6)}`, `#view=${room(7)}.${KEY}`].join('\n'), { have: [room(6)] });
  assert.deepEqual(students.map(s => s.label), ['Group 2']);
  assert.deepEqual(problems, [
    { line: 1, message: 'no link to follow' },
    { line: 3, message: 'not a link to follow' },
    { line: 4, message: 'the link to follow is broken (copy it again from the owner\'s Share Project)' },
    { line: 5, message: 'the same project as line 2' },
    { line: 6, message: 'this project is followed already' },
    { line: 7, message: 'no link to follow' },
  ]);
});

test('two links on one line: a problem, the second one\'s room never in a name', () => {
  const one = followLink('http://127.0.0.1:8642/', 'a'.repeat(22), 'k'.repeat(43), 'relay'), two = followLink('http://127.0.0.1:8642/', 'b'.repeat(22), 'k'.repeat(43), 'relay');
  for (const line of [`${one} ${two}`, `Ana, ${one}, ${two}`, `${one} ${two.slice(two.indexOf('#'))}`]) {
    assert.deepEqual(parseClass(line), { students: [], problems: [{ line: 1, message: 'more than one link (a line a student)' }] });
  }
});

test('the maximum: a server\'s relay\'s rooms, those followed already counted', () => {
  assert.equal(CLASS_MAX, ROOM_LIMITS.rooms);
  const all = Array.from({ length: CLASS_MAX + 1 }, (_, i) => link(i)).join('\n');
  const r = parseClass(all);
  assert.equal(r.students.length, CLASS_MAX);
  assert.deepEqual(r.problems, [{ line: CLASS_MAX + 1, message: `a class has ${CLASS_MAX} students at most` }]);
  assert.equal(parseClass(all, { have: ['a', 'b'] }).students.length, CLASS_MAX - 2);
});

test('written and read again: the same students; a name with a comma or a line break kept on its line', () => {
  const students = parseClass(`Group 1, ${link(1)}\n${link(2)}`).students;
  assert.equal(classText(students), `Group 1, ${link(1)}\n${link(2)}\n`);
  assert.deepEqual(parseClass(classText(students)).students, students);
  const odd = parseClass(classText([{ label: 'Silva, Ana\nRui', link: link(3) }]));
  assert.deepEqual(odd.problems, []);
  assert.equal(odd.students[0].label, 'Silva, Ana Rui');
  assert.equal(classText([]), '');
});

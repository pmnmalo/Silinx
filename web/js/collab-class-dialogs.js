// The dialogs of the class's page (#9238, web/js/collab-class-page.js): the students' links pasted, a list's file picked,
// a student's new link, and what following them means, asked once: the name the students see, each relay that is not known
// (#4742) and the public servers a hosted room's follower reaches (#3361), as in the follow dialog (web/js/collab-follow.js).
import { h, dialog } from './ui.js';
import { NAME_KEY, cleanName } from './collab-share.js';
import { unknownRelay } from './collab-follow.js';
import { publicServers } from './collab-meet.js';
import { parseFollowLink } from '/core/collab-link.js';

const FILE_MAX = 1 << 20;

/** Add Links…: the text pasted (null: cancelled). */
export function addLinksDialog() {
  const box = h('textarea', { rows: 10, 'data-field': 'links', spellcheck: 'false', autocomplete: 'off', style: { width: '100%', boxSizing: 'border-box' }, placeholder: 'Group 1, https://…/#view=…' });
  return dialog({ title: 'Add Links', width: 620,
    body: h('div', { class: 'collab-dlg' }, h('label', {}, 'The students, one a line: their link and, if you like, a name:', box)),
    buttons: [{ label: 'Follow', primary: true, value: () => box.value }, { label: 'Cancel', value: null }], onOpen: () => box.focus() });
}

/** New Link…: a student's (`label`) other link, pasted (null: cancelled). */
export function newLinkDialog(label) {
  const input = h('input', { type: 'text', 'data-field': 'link', autocomplete: 'off', style: { width: '100%' } });
  return dialog({ title: 'New Link', body: h('div', { class: 'collab-dlg' }, h('p', { 'data-no-i18n': '' }, label), h('label', {}, 'The link to follow their project:', input)),
    buttons: [{ label: 'Follow', primary: true, value: () => input.value.trim() }, { label: 'Cancel', value: null }], onOpen: () => input.focus() });
}

/** Open List…: a text file's text (null: none picked). */
export function pickList() {
  return new Promise((resolve, reject) => {
    const input = h('input', { type: 'file', accept: '.txt,.csv,text/plain,text/csv', 'data-field': 'class-list', hidden: true });
    const done = v => { input.remove(); resolve(v); };
    input.addEventListener('change', () => { const f = input.files[0]; input.remove(); if (!f) resolve(null); else if (f.size > FILE_MAX) reject(new Error(`${f.name} is too large for a list of links`)); else f.text().then(resolve, reject); });
    input.addEventListener('cancel', () => done(null));
    document.body.append(input);
    input.click();
  });
}

/** What the user agrees to before `students` are followed (`agreed`: { name, relays, servers }, what they agreed to
 *  before, added to): true; false: cancelled. Nothing new: not asked. */
export async function agreeDialog(students, agreed) {
  const links = students.map(s => parseFollowLink(s.link));
  const relays = [...new Set(links.map(l => l.relay).filter(r => r && !agreed.relays.has(r)))];
  const unknown = [];
  for (const r of relays) if (await unknownRelay(r)) unknown.push(r);
  const servers = [...new Set(links.filter(l => l.via === 'host').map(publicServers))].filter(s => s && !agreed.servers.has(s));
  if (agreed.name && !unknown.length && !servers.length) return true;
  let saved = '';
  try { saved = localStorage.getItem(NAME_KEY) || ''; } catch { /* none */ }
  const input = agreed.name ? null : h('input', { type: 'text', value: saved, 'data-field': 'name', maxlength: 40, style: { width: '100%' } });
  const follow = { label: 'Follow', primary: true, disabled: unknown.length > 0, value: true };
  const trust = unknown.map(() => h('input', { type: 'checkbox', 'data-field': 'trust-relay', onchange: () => { follow.el.disabled = !trust.every(x => x.checked); } }));
  const host = r => new URL(r).host;
  const ok = await dialog({
    title: 'Follow a Class',
    body: h('div', { class: 'collab-dlg' },
      h('p', {}, `You follow ${students.length} student(s), read only. Each sees your name among who is in their project, and nothing of the others.`),
      relays.filter(r => !unknown.includes(r)).map(r => h('p', {}, `Through the relay at ${host(r)}.`)),
      unknown.map((r, i) => [h('p', { class: 'collab-unknown-relay' }, `Through an unknown relay at ${host(r)}: it is neither yours nor this Silinx's. Whoever runs it sees your IP address and the name you give here (not the project, which is encrypted).`),
        h('label', { class: 'collab-trust-relay', style: { display: 'block', margin: '0 0 8px' } }, trust[i], ' ', `I know who runs the relay at ${host(r)}: follow through it`)]),
      servers.map(s => h('p', { class: 'collab-servers' }, s)),
      input ? [h('label', {}, 'Your name, as they see it:'), input] : null),
    buttons: [follow, { label: 'Cancel', value: null }],
  });
  if (!ok) return false;
  if (input) {
    agreed.name = cleanName(input.value) || 'Guest';
    try { localStorage.setItem(NAME_KEY, agreed.name); } catch { /* this page only */ }
  }
  relays.forEach(r => agreed.relays.add(r));
  servers.forEach(s => agreed.servers.add(s));
  return true;
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Settings ▸ Help & Feedback (#6938): a dialog says where each channel leads (core/feedback.js) before its GitHub page opens
// in a new tab; a bug report's form prefilled, if the user agrees, with the version, the edition, the browser and the
// system (shown in the dialog: nothing else is sent). Loaded when an entry is chosen (the start-up's size, #5093).
import { feedbackChannel, feedbackUrl, bugEnvironment } from '/core/feedback.js';
import { VERSION_LABEL } from '/core/version.js';
import { h, dialog } from './ui.js';
import { api } from './api.js';
import { commandError } from './console.js';

// what each channel is for, and who sees it
const ABOUT = {
  bug: 'Something does not work as it should: describe it in a new issue on GitHub, what you did, what you expected and what happened.',
  feature: 'An idea for Silinx, a new feature or a change: describe it in a new issue on GitHub, and what it would help with.',
  question: 'How to do something in Silinx: ask on GitHub Discussions, where the developers and other users answer.',
  feedback: 'What you like, what is hard to use, how you use Silinx in a course: say it on GitHub Discussions.',
  security: 'A vulnerability (the server, a project that runs something it should not, a leak): report it privately to the developers, never in a public issue. You get an answer within two weeks.',
};
const PUBLIC = 'A GitHub account is needed. What you write there is public: leave out personal data and code you may not share.';
const PRIVATE = 'A GitHub account is needed. Only you and the developers see the report.';

/** The edition this copy is: the local server, a browser's copy served (the site), or the single file opened from the disk. */
export const editionHere = () => (!api.standalone ? 'server' : globalThis.location?.protocol === 'file:' ? 'file' : 'browser');

/** What a bug report here is prefilled with. */
export const environmentHere = () => bugEnvironment({ version: VERSION_LABEL, edition: editionHere(), userAgent: globalThis.navigator?.userAgent });

/** Open a page in a new tab (no opener); blocked, its address in the console. */
export function openPage(title, url) {
  const w = window.open(url, '_blank');
  if (w) { try { w.opener = null; } catch { /* (another origin's) */ } } else commandError(title, `The browser did not open a new tab (pop-ups blocked?): open ${url}`);
  return url;
}

/** A channel's dialog (id: core/feedback.js's): its page opened if the user goes on; the address opened, or null. */
export async function feedbackDialog(id) {
  const c = feedbackChannel(id);
  const env = id === 'bug' ? environmentHere() : null;
  const include = env && h('input', { type: 'checkbox', checked: true, class: 'feedback-include' });
  const ROWS = env && [['Version', env.version], ['Edition', env.edition], ['Browser and system', `${env.browser} on ${env.os}`]];
  const body = h('div', { class: 'feedback-dlg' },
    h('p', {}, ABOUT[id]),
    h('p', { class: 'hint' }, c.public ? PUBLIC : PRIVATE),
    ...(env ? [
      h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, include, 'Fill in the version, the edition, the browser and the system'),
      h('table', { class: 'feedback-env', style: { borderSpacing: '8px 2px', margin: '4px 0 0 18px' } },
        ...ROWS.map(([k, v]) => h('tr', {}, h('td', { style: { color: 'var(--grey-4)' } }, k), h('td', { 'data-no-i18n': '' }, v)))),
      h('p', { class: 'hint' }, 'Nothing else is sent: never your projects, their files or your name.'),
    ] : []));
  const go = await dialog({ title: c.title, width: 480, body,
    buttons: [{ label: 'Open GitHub', primary: true, value: true }, { label: 'Cancel', value: null }] });
  if (!go) return null;
  return openPage(c.title, feedbackUrl(id, include?.checked ? env : null));
}


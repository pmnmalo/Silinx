// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Settings ▸ Help & Feedback (#6938): where a bug, a feature, a question, a word of feedback or a security problem goes on
// GitHub, and the page each opens. A bug report's form (.github/ISSUE_TEMPLATE/bug_report.yml) is prefilled, if the user
// agrees, with what helps and nothing personal: the version, the edition, the browser and the system by name and major
// version (never the user agent's whole string, a project's content, a file name or a path).
import { REPOSITORY } from './version.js';

const GITHUB = `https://github.com/${REPOSITORY}`;

/** The channels, in the menu's order (web/js/menus.js's FEEDBACK_MENU, each its title and '…'): id, title, the page it
 *  opens, whether what is written there is public. */
export const FEEDBACK_CHANNELS = [
  { id: 'bug', title: 'Report a Bug', url: `${GITHUB}/issues/new?template=bug_report.yml`, public: true },
  { id: 'feature', title: 'Request a Feature', url: `${GITHUB}/issues/new?template=feature_request.yml`, public: true },
  { id: 'question', title: 'Ask a Question', url: `${GITHUB}/discussions/new?category=q-a`, public: true },
  { id: 'feedback', title: 'Send Feedback', url: `${GITHUB}/discussions/new?category=general`, public: true },
  // (SECURITY.md's: a private advisory, never a public issue)
  { id: 'security', title: 'Report a Security Problem', url: `${GITHUB}/security/advisories/new`, public: false },
];

/** A channel by its id (an unknown one: an error). */
export function feedbackChannel(id) {
  const c = FEEDBACK_CHANNELS.find(x => x.id === id);
  if (!c) throw new Error(`no feedback channel '${id}' (${FEEDBACK_CHANNELS.map(x => x.id).join(', ')})`);
  return c;
}

// the browser by its name and major version: the first of these the user agent names (Edge and Opera say Chrome too,
// Chrome says Safari too)
const BROWSERS = [['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/], ['Opera', /\bOPR\/(\d+)/], ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /\b(?:Headless)?(?:Chrome|CriOS)\/(\d+)/], ['Safari', /\bVersion\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari\//]];
// the system by its name only (iPadOS's Safari says Macintosh: macOS)
const SYSTEMS = [['Windows', /Windows/], ['Android', /Android/], ['iOS', /iPhone|iPad|iPod/], ['ChromeOS', /CrOS/],
  ['macOS', /Mac OS X|Macintosh/], ['Linux', /Linux|X11/]];

/** The browser and the system a user agent names, coarsely: { browser: 'Chrome 131', os: 'macOS' } ('unknown' when not). */
export function browserAndOs(userAgent = '') {
  const ua = String(userAgent || '');
  const b = BROWSERS.map(([n, re]) => [n, ua.match(re)]).find(([, m]) => m);
  const os = SYSTEMS.find(([, re]) => re.test(ua));
  return { browser: b ? `${b[0]} ${b[1][1]}` : 'unknown', os: os ? os[0] : 'unknown' };
}

/** The editions' names (the edition: 'server', the local server; 'browser', the site or a copy served; 'file', the single
 *  file opened from the disk). */
export const EDITIONS = { server: 'local server', browser: 'browser', file: 'single file' };

/** What a bug report is prefilled with: { version, edition, browser, os }, each a short text. */
export function bugEnvironment({ version, edition, userAgent } = {}) {
  return { version: String(version || 'unknown'), edition: EDITIONS[edition] || 'unknown', ...browserAndOs(userAgent) };
}

/** The page a channel opens; a bug report's with its form's fields prefilled from `env` (bugEnvironment's), when given. */
export function feedbackUrl(id, env = null) {
  const c = feedbackChannel(id);
  if (id !== 'bug' || !env) return c.url;
  // (the form's fields by their ids, as GitHub's issue forms read them from the query)
  const q = new URLSearchParams({ version: env.version, edition: env.edition, browser: `${env.browser} on ${env.os}` });
  return `${c.url}&${q}`;
}

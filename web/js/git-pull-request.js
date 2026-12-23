// File ▸ Git ▸ Submit as Pull Request… (#9241): the project's branch handed in to the repository it was forked from (the
// teacher's), its title and message asked (core/github-pulls.js, through api.js: the server's or the browser edition's).
// A pull request open already is said, never made twice: a push updates it. Where this sign-in cannot make it, GitHub's
// own page for it is in the console. Loaded at its first use; its messages in the console (docs/UI-GUIDELINES.md).
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { collabLog } from './collab-log.js';
import { saveAll } from './processes.js';
import { field } from './wizards.js';
import { gitRun, logGitError, refreshGitStatus } from './git.js';
import { submitText } from '/core/github-pulls.js';

const CHECKS_HINT = 'GitHub runs the exercise\'s visible tests on the pull request: Git ▸ GitHub Checks says their result. Each push updates it.';
function said(r) {
  const [did, readers] = submitText(r).split('\n');
  collabLog(did, r.done === 'page' ? 'info' : 'ok');
  collabLog(readers, 'info');
  if (r.done !== 'page') collabLog(CHECKS_HINT, 'info');
  return r;
}

export async function submitPullRequestDialog() {
  if (!S.project) return null;
  if (!await saveAll()) return null;
  const name = S.project.name, run = gitRun('Submit as Pull Request');
  try {
    await refreshGitStatus();
    const p = await api.gitPullRequest(name);
    if (S.project?.name !== name) return null;
    if (p.missing) { logGitError(p.missing, run); return null; }
    if (p.open) return said({ ...p, done: 'open', pull: p.open });
    const title = h('input', { type: 'text', class: 'git-pr-title', maxlength: 256, value: name, style: { width: '100%' } });
    const body = h('textarea', { class: 'git-pr-body', rows: 4, style: { width: '100%' } });
    const err = h('div', { class: 'hint git-error git-pr-error', style: { gridColumn: '1 / -1', minHeight: '16px' } });
    title.addEventListener('input', () => { err.textContent = ''; });
    const at = (cls, repo, branch) => h('span', { class: cls, 'data-no-i18n': '' }, `${repo} (${branch})`);
    const r = await dialog({
      title: 'Submit as Pull Request', width: 520,
      body: h('div', {},
        h('div', { class: 'form-grid' }, ...field('From:', at('git-pr-from', p.head, p.branch)), ...field('To:', at('git-pr-to', p.base, p.baseBranch)), ...field('Title:', title), err, ...field('Message (optional):', body)),
        h('div', { class: 'hint git-pr-seen', style: { marginTop: '10px' } }, p.basePrivate
          ? 'Everyone who can read the repository it goes to can read the pull request: the other students too, where they have access.'
          : 'The repository it goes to is public: anyone can read the pull request, the other students too.')),
      buttons: [{ label: 'Submit', primary: true, value: () => ({ title: title.value.trim(), body: body.value }),
        validate: () => { if (title.value.trim()) return true; err.textContent = 'Say in a few words what you hand in.'; return false; } },
      { label: 'Cancel', value: null }],
    });
    if (!r || S.project?.name !== name) return null;
    return said(await api.gitSubmitPull(name, r));
  } catch (e) { logGitError(e, run); return null; }
}

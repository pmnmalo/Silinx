// Shared by the UI tests of Git's commands: a project of a repository open, its Git commands enabled.

/** Waits for `name`, a project in a git repository, open in the page and its git status read: the page asks for it once
 *  the project is open, and Commit…, Pull from GitHub, History…, GitHub Checks… are disabled until it is (#9884). */
export async function repositoryOpen(page, name, opts = {}) {
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open`, ...opts });
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.SilinxApp.S.git, [name], { what: `${name}'s git status`, ...opts });
}

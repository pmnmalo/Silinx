// Test helper (not a test file, #7174): the browser edition's path taken by the server edition's page. `api.standalone`
// set, and the GitHub sign-in the browser edition's API adds (web/js/git-browser.js: githubSignedIn, githubSignedInWay,
// githubSignInWay) stubbed while it is, as the Git menu reads them then: the project's git status may be read meanwhile
// and build it (web/js/git.js gitMenuItems); `on` false undoes both. A page function: page.eval(browserEdition, true).
export const browserEdition = async (on) => {
  const { api } = await import('/js/api.js');
  if (on) {
    window.__added = ['githubSignedIn', 'githubSignedInWay', 'githubSignInWay'].filter((k) => !(k in api));
    Object.assign(api, Object.fromEntries(window.__added.map((k) => [k, k === 'githubSignedIn' ? () => false : () => 'token'])));
    api.standalone = true;
  } else {
    delete api.standalone;
    for (const k of window.__added ?? []) delete api[k];
    window.__added = [];
  }
};

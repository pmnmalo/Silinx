In detail:

- **The text editor's view settings' key (#6468):** `web/js/editor-view.js` names it `EDITOR_VIEW_KEY`, made by `prefKey`
  (`silinx.editor.<language>.view`), as `test/web-prefs.test.js` checks every localStorage key of `web/js`, which failed
  on main since #6426; the test checks that it is made by `prefKey`.
- **test/web-prefs.test.js among the repository-wide tests (#6468):** it scans every file of `web/js`, so every pull
  request runs it (`REPO_WIDE` of `scripts/related-tests.mjs`): a new key not made by `prefKey` fails on the pull request
  that adds it, not on main.

In detail:

- **The text editor's view settings' key (#6468):** `web/js/editor-view.js` names it `EDITOR_VIEW_KEY`, made by `prefKey`
  (`silinx.editor.<language>.view`), as `test/web-prefs.test.js` checks every localStorage key of `web/js`, which failed
  on main since #6426; the test checks that it is made by `prefKey`.

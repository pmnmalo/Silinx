In detail:

- **The HDL editor's quick fixes in a module of their own (#6425):** createEditor (web/js/editor.js) was at #405's limit of
  300 lines; its quick fixes and lint tooltip move as they are to `web/js/editor-fixes.js` (`mountQuickFixes`), as the
  completion did (`editor-complete.js`). No change of behaviour. `test/ui/editor-fixes.test.js`.

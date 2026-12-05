In detail:
- The Design pane's context menus open in the right-click's own handler again (Fixes #7274): their module (web/js/design-menus.js, #7257) is loaded once the pane is drawn and kept, not on the first right-click, which opened its menu one load late (test/ui/convert-sch.test.js and test/ui/undo.test.js broken on main).

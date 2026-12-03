In short:

- An HDL file's text no longer moves right just after the file opens: a right-click's Rename Symbol… stays on the name.

In detail:

- **The breakpoints' gutter's place held from the start (#6882):** an editor's breakpoints' gutter (#6549) is loaded after
  the file opens (`web/js/editor-breakpoints.js`), and the text moved 14 px right when it came: a right-click in those first
  moments put the cursor two characters off, and Rename Symbol… said "There is no name to rename here." (the UI test
  'Rename Symbol from the right-click menu in Verilog' timed out on a fast Mac). The editor now holds an empty gutter of the
  same class in its place until the module replaces it (`web/js/editor.js`). Tests: UI refactor (the gutter there the
  moment the editor appears, the text where it stays; fails on the old code).

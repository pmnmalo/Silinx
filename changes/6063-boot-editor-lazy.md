In short:

- **A faster start:** the HDL and text editor loads when a file is first opened, not when the page opens.

In detail:

- **The HDL editor loaded on first use (#6063, part of #5093):** `web/js/editor.js`, with CodeMirror, left the page's
  start. Its Language Templates and a module's instantiation template move as they are to `web/js/editor-templates.js`
  (`editor.js` re-exports them), which the menus read. A text file opened, a C source's HDL, a module's C model and a
  translation import the editor when they first run. The page's static closure went from 940 modules to 931, the eager
  bundle from 4,933 KiB to 4,497 KiB minified. Tests: editor-templates (the names as before, the templates).

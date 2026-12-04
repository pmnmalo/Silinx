In detail:

- **A narrower Content-Security-Policy for style sheets (#6926):** the pages apply style sheets of their own origin
  and their own inline ones by hash (the single file's inlined CSS, the demo pages'), and only `style="…"` attributes
  inline (`style-src-attr`): a `<style>` injected into a page is not applied. The style sheets the application builds at
  run time are constructed and adopted instead of written into `<style>` elements (`web/js/adopt-style.js`): CodeMirror's
  (style-mod mounted on an adopted sheet, `web/js/style-mod-adopted.js`, by the import map's scope and the single file's
  bundle), the Board Emulator's, a drawing comparison's marks (removed with the view) and the print views' pages.
- **Trusted Types reported on the local server (#6926):** its pages carry a report-only policy that requires Trusted
  Types for every script sink and allows one policy, `silinx` (`web/js/trusted-html.js`), through which `h()`'s HTML
  goes; the other sinks are reported in the console, not blocked, until they move onto it. The UI tests' harness fails
  on an enforced violation only.

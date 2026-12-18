In detail:

- **Trusted Types, every HTML sink of the application (#7168, phase 2d):** the shell, the console, the tasks, the menus,
  the reports and the print views (their page written into its window through the policy too), and the schematic demo
  page's script: their HTML sinks through the pages' Trusted Types policy (`trustedHtml(…)`), an element emptied by
  `replaceChildren()`; the same DOM. `test/safe-output.test.js`'s gate now covers the whole of `web/js` and the pages'
  inline scripts, its per-file counts gone; the schematic's overlay, its viewer's breadcrumb and its tooltip built by
  named functions, so that no reviewed argument is a bare variable.

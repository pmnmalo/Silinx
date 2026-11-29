In short:

- **Portuguese: a System run's console lines, and more of the app's own:** Emulate and Simulate System's lines (ready,
  paused, their nodes' messages), opening a link, Check for Updates, New Project's and the wizards' lines.

In detail:

- **A System run's lines and appLog's in Portuguese (part of #6274):** the System's views logged their engines' lines as
  they came (`log`), never translated; they are drawn through the console's `appText` now (`log`'s `draw`, the line
  kept in English as the MCP's), and the System editor's messages as the drawing editors' are. The run's name, "paused
  at", "ready, N board(s) / wire(s)" and a general pattern for the rest (`web/js/i18n-system.js`). The label scans of
  test/web-i18n.test.js and test/i18n-templates.test.js read `appLog(…)` too: the untranslated lines it found have
  their Portuguese (opening a link, the previous or replaced project, Added N source file(s), the pin locations' check,
  Toolchain settings saved, the version checks). Tests: web-i18n, i18n-templates, ui/system-emu (the console's lines in
  Portuguese).

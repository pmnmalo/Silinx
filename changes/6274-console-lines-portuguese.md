In short:

- In Portuguese, more of the console's own lines are translated: a file saved, a folder renamed, the start-up's
  lines, the implementation's checks, the exercises', the labs', the logic analyzer's, the Board Emulator's.

In detail:

- **The console's own lines in Portuguese (#6274, first part):** the interface wrote many of its lines with the
  console's plain `log()`, which draws a line as it is (a tool's output), so about 140 of them stayed English in
  Portuguese. They go through `uiLog` now (web/js/console.js: the line where a process's lines go, drawn in the
  interface's language and again when the language changes, as an application's line). Their Portuguese is in
  web/js/i18n-console.js, loaded after start-up (start-up's budget, #5093) and the console drawn again when it comes.
  The label scans read `uiLog(` and the System's `say(` too (the serial terminal's lines translated), and a test
  checks that no plain `log()` writes an interface's line. The System's documents' and runs' own error texts
  (core/system-*.js) follow in a second part.

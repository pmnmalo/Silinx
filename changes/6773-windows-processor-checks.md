In short:

- On Windows, the check of a MicroPython program (the editor's, Check Syntax, a Pico's or an ESP32's Build) works: it
  said nothing, MicroPython not loaded.

In detail:

- **A Python program checked on Windows (#6773, #6775, part of #6774 and #6779):** `core/py-check.js` gave MicroPython's
  loader its WebAssembly's path as a URL's pathname, `/D:/a/…`, no file on Windows: MicroPython was not loaded there, and
  a Python program was not checked (every example's, the templates', a Pico's Build, `check_syntax`). It gives the file:
  URL now (`micropythonFiles`), which Emscripten's loader reads as such. The tests that failed on Windows only: the
  examples' files listed with Windows's `\` where the code and the tests expect `/` (project-nodes, system-tree,
  processor-board, source-symbols, format-source); the real XC16's test run on Windows, where it is skipped
  (try-c-pic24); a failed command's program named with its folder and `.exe` (`commandError` of
  `test/designs-corpus/compare-lib.mjs`). Tests: py-check (the files' URLs of a Windows checkout), quality-page
  (a Windows program's name).

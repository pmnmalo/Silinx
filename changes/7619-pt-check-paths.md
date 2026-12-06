In detail:

- **UI test app's Portuguese check passes again (#7619):** since #7576 a module's row in the Design pane names its file
  in its tip, a path (basys2/src/top.vhd), which the tests' check of untranslated text (test/ui/i18n-check.js) read as
  text to translate: a file's name was data to it, a path not. Its file names now take a path too, and the C, Arduino,
  Python, SystemVerilog and constraints files' extensions.

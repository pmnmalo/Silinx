In short:

- **Every source in the editor with its colours:** an Arduino's or a PIC24's assembly, a Zynq PS's ARM assembly,
  MicroPython and CircuitPython, the XDC, PCF, LPF, CST, CCF and QSF constraints, TOML, JSON, CSV and Makefiles are
  highlighted, their language named in the status line, Ctrl+/ comments their lines, and Python indents by 4 spaces.

In detail:

- **The editor's languages (#6407):** a table of the text sources' languages (`core/editor-langs.js`: the file's name, a
  processor's assembly by its node: an AVR's `.asm` Silinx's assembler's and its `.S` avr-gcc's, a PIC24's xc16-as's, a
  Zynq PS's ARM's), each with its name, its comments and its indentation. Their highlighting (`web/js/editor-modes.js`)
  is loaded with the first file of the language opened, the page's start unchanged: C, C++ and sketches by the Lezer C++
  grammar, Python and JSON by theirs (`@codemirror/lang-cpp`, `lang-python`, `lang-json`, new dependencies, MIT); Tcl
  (XDC, SDC, QSF), TOML, the ARM's GNU assembly and Makefiles by CodeMirror's legacy modes; the AVR's and the PIC24's
  assembly, PCF, LPF, CST, CCF and CSV by small modes of Silinx's. Toggle Comment in the context menu of every language
  with comments. THIRD-PARTY-NOTICES and NOTICE updated. `test/editor-langs.test.js`, `test/ui/editor-langs.test.js`.

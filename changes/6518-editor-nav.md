In short:

- **Go to Definition and Go to Symbol in C, assembly and Python:** F12 (or Ctrl+click) on a name goes to where it is
  defined, in the file or in another file of the same node (a sketch's header); Ctrl+Shift+O (Cmd+Shift+O on a Mac),
  or Go to Symbol… in the editor's ⋮ menu, lists the file's functions, variables, labels and classes to jump to.

In detail:

- **The editor's navigation (#6518):** `core/source-symbols.js` reads a source's symbols line by line (C's and C++'s
  functions, global variables, #define, struct, enum, union and typedef; an assembly's labels and .equ, .set and .def;
  Python's def, class and globals); `web/js/editor-nav.js` goes to a name's definition (the file's, else the node's
  other files of the same language family, opened at its line) and opens Go to Symbol…, a window over the code
  filtered as a name is typed (↑ ↓ Enter, Esc); in the context menu and the ⋮ menu too. VHDL and Verilog keep theirs.
  The view only: no MCP tool. `test/source-symbols.test.js` (every example's labels its assembler's),
  `test/ui/editor-nav.test.js` (Portuguese).

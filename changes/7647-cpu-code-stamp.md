In short:

- A processor board's drawing's C or MicroPython changed by hand is no longer overwritten silently: it is kept in a
  version and made again from the drawing, said, as a drawing's HDL is.

In detail:

- **A CPU node's drawing's code with its silinx-sync line (#7647):** the generated C or MicroPython carries a `silinx-sync`
  line as an HDL file does (#5872: `//` in C and C++, `#` in MicroPython; core/hdl-cache.js). A change made by hand is kept
  in a version and made again from the drawing, with the HDL's warning, when the drawing is edited and in the check
  before a flow. A change of the drawing's layout leaves the file as it is. A file of before gets its line quietly when
  its text is the drawing's (core/drawing-sync.js codeAgain, adoptCode).

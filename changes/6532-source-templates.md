In short:

- **Templates for every kind of source:** the editor's Templates ▾ now offers ready-made code for an Arduino sketch
  (blink without delay, a button, an interrupt, a serial echo), an AVR's and a PIC24's C and assembly, MicroPython and
  CircuitPython programs, the constraints of every family and CircuitPython's settings.toml.

In detail:

- **The Language Templates of a processor's C and assembly, Python and constraints (#6532):** `core/source-templates.js`,
  loaded when such a file is opened, each template checked clean by its language's own check (the processors' C,
  their assemblers, MicroPython's compiler, TOML's), in the toolbar's Templates ▾ and the context menu's Language
  Templates, their names in Portuguese too. A processor's C's context menu no longer offers Silinx HLS's templates.
  `test/source-templates.test.js`, `test/ui/editor-templates-langs.test.js`; the bars of `cpu-c-editor`,
  `editor-asm-check`, `editor-py-check` and `editor-data-check` with their Templates ▾.

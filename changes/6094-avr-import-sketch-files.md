In short:

- Import Source on an Arduino takes every file of a sketch: its .S assembly, .cc, .cxx and .hh too.

In detail:

- **Import Source takes what an Arduino's Compile Firmware compiles (#6094):** `.S` (gcc's preprocessed assembly, in its
  case: a lower-case `.s`, which arduino-cli does not compile, is refused), `.cc`, `.cxx` and `.hh`, as the sketch's
  build (`core/avr-compile.js` firmwareSources); the interface's and the MCP's `import_source`.

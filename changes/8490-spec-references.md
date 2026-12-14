In short:

- **The programs made from a drawing point to the specification:** the C, Arduino and MicroPython programs generated
  from a drawing name `docs/SPECIFICATION.md` for Silinx's synchronous reactive model, not `docs/SYSTEMS.md`, which no
  longer exists.

In detail:

- **`docs/SYSTEMS.md`'s references point to `docs/SPECIFICATION.md` (#8490):** the file was merged into the
  specification (#7925); the code's comments in `core/`, `server/`, `web/js/` and the packages' `src/` name it, with
  their sections as it heads them now ("The device contract", "The cable kinds", "Phases"), and the reactive model's
  generated C (`core/reactive-c.js`) and MicroPython (`core/reactive-py.js`) say it in their header. Their golden files
  (`test/fixtures/reactive-c/`, `test/fixtures/reactive-py/`), `@silinx/avr-gcc`'s oracle sketches (copies of them) and
  `@silinx/xc16`'s reactive oracle programs (`node test/xc16-reactive-programs.mjs`) written again: a comment's change
  only, the same `.hex` as XC16's recorded builds.

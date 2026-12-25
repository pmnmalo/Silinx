In short:

- **+ EMIO Line on a free pin:** clicked while the bench was being read again, it could put a Zynq's line on a pin its module
  already uses.

In detail:

- **+ EMIO Line's pin with a later read under way (#10654):** the module's pins it reads at the click are those of its own read,
  also when a save or a change on disk starts another one before it ends; it had answered with none, and the line went on
  the board's first pin.

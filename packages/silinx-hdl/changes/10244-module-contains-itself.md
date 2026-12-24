In detail:

- **A module that contains itself (#10244):** the elaboration refuses it at its first instance, with one error, when no generate is on the
  way (src/elab-instance.js, `recursionError`); past the limit of 64 levels the instances left are not elaborated, so two instances at each level no longer
  take a time that doubles with it.

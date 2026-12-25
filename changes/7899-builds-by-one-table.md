In detail:

- **A firmware's build chosen in one place (#7899):** the firmware made before a run and Build All's each chose a device's
  build by a chain of their own; they read one table now, and so do the compilers of a program (`core/device-program-build.js`) and
  the bench check's word on a firmware not built yet. A test keeps a new one from testing a build by its name. Nothing changes for
  the user.

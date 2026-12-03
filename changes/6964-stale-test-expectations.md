In detail:

- **Tests brought up to the changes of 2026-12-01 and 02 (#6964, #6966, #6968, #6770, #6779):** the release zip's
  test reads a new installation's toolchain as `config.legacy.toolchain`, `config.mode` being how ISE runs since #6800;
  New Project's 7-series boards include the Cmod A7 (#6636); the Circuit editor's Parts panel lists the project's own
  modules first (each a part); the Design pane's device row is named by its board, its device beside it (#6903); the
  gates example's HDL badge is `VHDL-2008` (#6841); `commandError`'s test of a killed command expects Windows' exit
  status 1 (Windows has no signals).

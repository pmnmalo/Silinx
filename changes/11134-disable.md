In short:

- **Verilog: `disable` ends a block or a task that another process runs,** and that process goes on after it; it did nothing. Beside the block in a `fork`, it no longer ends the whole `fork`.

In detail:

- **`disable` of a block, a `fork` or a task (#11134, IEEE 1800-2017 9.6.2):** every run of it ends, whichever process it is in and whatever it waits for, with the threads forked in it; by its name or a hierarchical one. A name that is not found is a warning.

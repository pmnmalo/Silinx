In short:

- **A simulated Pico's or Pico 2's soft reset runs its program again:** `machine.soft_reset()` typed at its REPL on
  the bench, as on the board.

In detail:

- **A soft reset at the REPL (#9829; `machine.soft_reset()`, Ctrl-D):** the simulated flash has no file system, so MicroPython's `_boot.py` stopped with
  `OSError: 28` and no `main.py` ran. The device's files are now written and its program typed again, as at its start; the
  console keeps what was said before and goes on after `MPY: soft reboot`. What is typed while it restarts goes to the
  program.

In detail:

- **The UI test of Compare and a pull's conflict no longer races the HDL check (#7178):** after each change of the
  drawing it runs the drawings' check the app runs once the folder is quiet, and waits for it, so the state diagram's HDL
  is made again before each commit on a slow page as on a fast one; its hand-written HDL change, compared by its lines in
  History…, is in a file no drawing makes (`src/timer.vhd`).

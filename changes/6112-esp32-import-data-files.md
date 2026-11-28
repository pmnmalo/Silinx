In short:

- Import Source on an ESP32 takes its program's data files (.txt, .csv, .toml), which it reads as on the board.

In detail:

- **An ESP32's Import Source takes the data files its MicroPython's file system carries (#6112):** `.toml`, `.txt` and
  `.csv` besides `.py` and `.json`, as the Pico's (#6095), now that a MicroPython node's folder's files are on its file
  system (#6098).

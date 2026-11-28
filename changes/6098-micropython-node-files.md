In short:

- A Pico's or an ESP32's MicroPython program imports the other modules of its folder (lib/ too) and reads its data files, as
  on the board.

In detail:

- **A MicroPython node's other files on its file system (#6098):** the `.py` modules (a New Source ▸ Python Program, a
  drawing's program) and the `.txt`, `.json`, `.csv`, `.toml` data of its folder, at their places (`lib/x.py` at
  `/lib/x.py`), are written before the program runs (`core/micropython-files.js`): on the Pico a LittleFS on a block device
  in its RAM mounted at `/` (its flash has no file system in the simulation), on the ESP32 its WebAssembly MicroPython's own;
  before, `import helper` failed with ImportError. The Pico's fidelity notes say its file system is in its RAM.

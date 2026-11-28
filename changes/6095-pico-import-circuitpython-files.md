In short:

- Import Source on a Pico takes CircuitPython's settings.toml and its data files (.txt, .csv).

In detail:

- **Import Source on a Pico takes the files of CircuitPython's drive (#6095):** `.toml` (its `settings.toml`), `.txt` and
  `.csv` besides `.py` and `.json`, as the System's run puts them on its CIRCUITPY drive; an ESP32's stay `.py` and `.json`.

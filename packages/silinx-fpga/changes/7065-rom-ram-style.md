In detail:

- **A memory's rom_style and ram_style (#7065):** the synthesis runs Yosys with the styles the front end writes on a
  memory. One the device cannot build (Yosys finds no mapping for it, or distributed RAM on the GW5A, whose back end has
  none: `lutram(device)`) is left out of a second run, with a warning (synth-mem-style.js, `memoryStyled`).

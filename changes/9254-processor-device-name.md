In short:

- **A single processor board renamed:** a Pico's, an Arduino's… Properties have its **Name**, and renaming it
  renames its folder, as an FPGA's.

In detail:

- **A single processor device's Name in its Properties (#9254):** it was left out, its folder looked for in the
  project's constraints and HDL sources only, which a processor board has none of; its folder is its part's name
  on the bench (`core/device-folder.js` deviceRename). Its program's path and its folder follow it.

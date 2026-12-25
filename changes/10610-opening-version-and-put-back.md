In short:

- **A project of an older version of Silinx that opens** has its version kept as it was, before its files move.

In detail:

- **The version kept when a project of an older format opens is the project as it was (#10610):** it was taken after the
  first folder had moved into the device's folder, so it held the project half moved; a first move that failed left no
  version, though the message said one was kept. One version is kept, before anything moves, on the local server and in the
  browser edition.
- **A failed move says what could not be put back (#10610):** when the files' move into the device's folder, the naming of the
  constraints files or the description's new format fails and something cannot be put back, the console's error names it,
  with why; it said that everything was left as it was.

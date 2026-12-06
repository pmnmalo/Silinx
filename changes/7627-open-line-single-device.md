In short:

- **A single device project opened says its board again:** the console's line no longer calls it a multi-device project.

In detail:

- **A single device project's line as it opens (#7627):** since #7547 the console's line as a project opened named a
  multi-device project's devices for every project of the System profile, which a single device project in its device's
  folder is too: a Raspberry Pi Pico W project said `opened (a multi-device project: picow)`. Now that line is a bench's
  of no device or of two or more (core/bench-shape.js's shapes); one device: its board's or its device's line as before.
  Tests: UI processor-board (#5756's Portuguese line, failing on main), multi-device-empty (#7547's lines, as before).

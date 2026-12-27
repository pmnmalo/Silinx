In short:

- **A board inside a circuit of the bench:** a device renamed inside a circuit placed on the bench no longer leaves its board
  and its build to another device that takes its old name: Silinx asks which board is its own.

In detail:

- **A device renamed in a sub-circuit (#11363):** the serial number of its board and its build stayed under its old name, and
  another device given that name had them. They now say the device's part, with those of the circuits it is in: a device
  renamed in a circuit placed on the bench, or whose placement is renamed, has its board asked for again and is built
  again; given its name back, it has both. In the local server and in the browser edition.

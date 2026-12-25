In short:

- **Simulation of a bus:** a bit of a bus connected to a module's `inout` keeps its value when the bus passes from one driver to another at the same value: it read `z`.

In detail:

- **An `inout` on a part of a bus in the simulation (#10880):** its two copies (#4360) run when a driver of the bus changes, though its resolved value does not.

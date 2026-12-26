In short:

- **Verilog: a `fork`'s branch sees an event that comes after a `#0`** at time 0; it waited for ever.

In detail:

- **What follows a `#0` runs once every active event of its time is done (#11135, IEEE 1800-2017 4.4.2),** a `fork`'s branches too, and before the nonblocking assignments.

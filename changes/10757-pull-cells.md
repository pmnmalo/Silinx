In short:

- **`PULLUP`, `PULLDOWN` and `KEEPER` instantiated in the source** build with the Silinx toolchain on the Spartan-3E, the Spartan-6 and the 7-series, and give the pin its pull: they stopped as a second driver
  of the net, or, on an `inout` that is only read, made the pin an output. `KEEPER` can be simulated too.

In detail:

- **An instantiated pull is its pad's (#10757):** it goes to the pin that its net reaches, on a bit of a bus or through a module too; the constraints' pull is taken over it. Two different ones on a pin are an
  error at the second one's line, as in ISE. On a net inside the device, which has no pull, the net is 1 when nothing drives it; a `PULLDOWN` there is a warning. In Portuguese too.
- **`KEEPER` has a model (#10864):** a design with one stopped with "module/entity 'KEEPER' not found". Its net keeps its last value, weakly, while nothing drives it.

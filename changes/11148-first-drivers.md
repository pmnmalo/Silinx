In short:

- VHDL simulation: a process that has not assigned a signal yet already counts as its driver, so a second driver that is never reached now shows as `X`.

In detail:

- **VHDL: a process is a driver of the signals it assigns from the start of the simulation, at their initial value (#11148),** as the standard says and GHDL does. The signal showed the other driver's value alone until the first assignment.

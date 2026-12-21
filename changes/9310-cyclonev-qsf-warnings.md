In short:

- **The Cyclone V's constraints that change nothing are said:** with the Silinx toolchain, every pin is 3.3-V LVTTL with no
  weak pull-up, so Place & Route warns, pin by pin, of an I/O standard, a weak pull-up, a current strength or another
  assignment of the QSF it cannot apply, of a line it does not read and of a clock on a name the design does not have; each
  clock is judged against its own frequency, no longer against the fastest one's.

In detail:

- **Cyclone V, the QSF's I/O assignments (#9310):** an `IO_STANDARD` other than 3.3-V LVTTL, a `WEAK_PULL_UP_RESISTOR ON`
  and any other instance assignment to a port (`CURRENT_STRENGTH_NEW`, `SLEW_RATE`…) are a warning of Place & Route naming
  the port and the assignment, since nextpnr-mistral writes every pin as 3.3-V LVTTL with its weak pull-up off.
- **Cyclone V, an assignment to a whole bus or a pattern (#9311):** `-to led` and `-to led[*]` are each bit's.
- **Cyclone V, the lines the QSF reader does not understand (#9312):** a warning each, but `set_global_assignment`.
- **Cyclone V, each clock judged against its own period (#9313):** not against nextpnr's target, the fastest clock's.
- **Cyclone V, a clock on a name that is no port (#9314):** a warning, and it constrains nothing (no longer in the SDC nor in
  `--freq`).

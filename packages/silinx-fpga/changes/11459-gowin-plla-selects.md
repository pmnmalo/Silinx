In short:

- Sipeed Tang Primer 25K: a `PLLA` written by hand can give the input clock itself, or divided, on an output (`CLKn_OUT_SEL`, `CLKn_IN_SEL`).

In detail:

- **A `PLLA`'s `CLKn_IN_SEL` and `CLKn_OUT_SEL` on the GW5A (#11459):** ignored until now, as in Apicula 0.32, so the output had the
  VCO's frequency. They are in the `.fs`, in the clocks nextpnr checks and in the simulation. Output 4's cascade (`CLK4_IN_SEL` 1) is
  in the `.fs` alone: its clock has no constraint, and the simulation warns that it is not modelled. A value with no meaning is
  refused. Test: gowin-plla-selects.

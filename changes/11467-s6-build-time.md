In short:

- A Spartan-6 design (Nexys3, Atlys, Mimas V2, EDGE Spartan 6, Cmod S6) is built in about 30 % less time, with the same result.

In detail:

- **Spartan-6 implementation (#11467):** the step that routes the critical connections again on faster LUT pins (#10332) takes about an eighth of
  the time, for the same bitstream.

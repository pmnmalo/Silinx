In detail:

- **A further Spartan-3E die's pad settings are predicted from the other dies and checked by 30 designs instead of measured
  by 430 (#10099):** `measure-die.mjs`'s stage `mix` (`predict-pads.mjs`, `gen-iob.mjs --mix`) takes the standards, drives,
  slews and pulls only when every bitstream is ISE's and every predicted bit would show if it were wrong. The shipped files
  are unchanged. Made for the XC3S1600E, which Martijn Vervoort (Quiddle11) proposed.

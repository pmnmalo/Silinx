In short:

- **Verify proves the design that is built:** the lines a synthesis skips, between `translate_off` and `translate_on`, no
  longer change its verdict nor give false latch warnings.

In detail:

- **Verify and the simulation-only lines (#9837):** Verify Equivalence and Verify Assertions read what is between
  `synthesis translate_off` and `translate_on` as logic. A register with a second always block there, as the generated
  Verilog has for asynchronous controls (#9692, #9741), gave "Latch inferred" warnings; a constant shortened there for the
  simulation gave the verdict of the shortened design. Both now read the sources as synthesis does, the reference's, the
  grading's and the regression's proofs with them. Assertions between those lines, or in a checker's instance there, are still proved; when
  other lines there change the design, a warning says from which line.

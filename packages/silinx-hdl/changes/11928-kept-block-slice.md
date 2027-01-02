In detail:

- **The block of a kept value has what the value depends on alone (#11928):** `synth-slice.js` leaves the other statements of the written text out, so
  Yosys says their warnings once. A text with a function's call, or a line of no known form, is left whole. Test: synth-slice.

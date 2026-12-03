In short:

- HLS: a pipeline's raised II names the recurrence that binds it (a biquad's feedback `y1`, no longer its shift
  register's `x1`); an array's dependence names the array (`an element of 'b'`), not an element's register.

In detail:

- **A raised II's reason (#6999):** when a pipeline's II is raised for a dependence, the warning named the first
  variable of the first try that failed, a shift register's copy (`x1 = x`) the retries then fix. It now names, of the
  variables read too early at the II below the one made, the first whose recurrence alone (the others' left out) still
  keeps that II from being made (core/c-pipe-sched.js): the biquad's `#pragma HLS PIPELINE II=1: II=2 made (a dependence
  at this clock: the next iteration reads 'y1' before this one has written it)`, as #6625's exact scheduler found
  (freeing `y1`'s recurrence gives II 1, freeing `x1`'s does not); the fixed-point square root's `s_l0` kept, as the
  exact scheduler finds too. An array of registers is named as the source names it, `reads an element of 'b'`, no
  longer by its element's register (`b_0`, a name the source does not have). Research review §2.7 updated. Tests: c-pipe-sched (the biquad co-simulated in VHDL and
  Verilog, its warning; fails on the old code), c-pipe-stages, c-ilp.

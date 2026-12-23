In short:

- Silinx HLS: arrays and streams of `float`, `double` and `ap_fixed`, and `ap_fixed` values, given to a function with `INLINE off` are right (they were made wrong, unsaid).

In detail:

- **Silinx HLS: an array or a stream of `float` or `ap_fixed`, or an `ap_fixed` value, given to a function that is a module of its own (`INLINE off`) (#10202)** goes to it
  as it is: its bits were taken as an integer and converted, wrong hardware with no message. Of `double`, refused before, it is made too.

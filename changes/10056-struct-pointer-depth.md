In short:

- **Silinx HLS: a pointer to structs with an array, or to `hls::vector`, now reaches every element**: the module made reached one
  struct only, and neither a warning nor the co-simulation said so.

In detail:

- **The depth of a pointer to structs with an array member (#10056):** `V *a`, V a struct with an array (`hls::vector<T, N>` is one),
  was made a memory of one struct whatever its `depth`. It is now a memory of `depth` structs, as `V a[N]` is, or of 1024 with a warning
  when no depth is given, as a struct of scalars is (#1684). The co-simulation now fails when the C writes an element past the memory made, naming it: it
  compared only the elements the memory has. Two designs of the HLS corpus pass vectors
  by a pointer, and their recorded cycles were those of a module that reached one vector only: modeling-using-vectors 5765 cycles (5372 recorded) and
  control-driven-channels-using-fifos 1719 (1160 recorded). The other 71 designs' hardware is the same.

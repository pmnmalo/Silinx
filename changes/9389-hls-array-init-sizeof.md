In short:

- **Silinx HLS:** a local array with fewer values than elements (`int t[4] = {5};`) starts with 0 in the others at every
  call, not at the first alone.

In detail:

- **A partly initialized local array (#9389)**, in a sequential module: the elements with no value given kept what the
  call before had left in their registers.
- **`sizeof` is a `size_t` (#9390)**, 64 bits and unsigned, in the generated HDL as in the C simulation: `b / sizeof(int)`
  of a negative `b` differed. The HDL of a loop bounded by `sizeof a / sizeof a[0]` is the same.

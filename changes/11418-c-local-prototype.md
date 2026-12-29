In detail:

- **Silinx HLS: a function's prototype inside a function (#11418):** `int g(int x);` in a block, legal C, was an internal error. It only
  declares, as the one at the top of the file does.

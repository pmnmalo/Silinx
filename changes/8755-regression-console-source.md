In detail:

- **The regression's lines in the Simulation's messages (#8755):** the console's filter takes Run Regression's lines as the
  Simulation view's (its test benches'), not the application's; messages' check of the processes' headers knows it, and a
  translation of a header is not taken for one.

In detail:

- **The uart-zynq example's Try it test runs at Max speed (#9004):** its PS's program, run by the C interpreter, goes at
  some 0.015× real time, and a run that stays below half its rate for 5 s is rightly said in the console ("slowed down
  to keep up"); the test, which asserts no warnings, passed only while its hello came within those 5 s, and failed on a
  loaded runner. At Max speed the run is unpaced, with no rate to fall below. The product is unchanged.

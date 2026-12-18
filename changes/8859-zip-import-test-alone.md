In detail:

- **The zip import's test of an ISE project runs alone (#8859):** its expected CORE Generator warning is the test
  file's constant, no longer taken from an earlier test's result (undefined when the test ran by itself); the
  nightly's failure was the ISE import of a .zip with a silinx.json taken for a Silinx project, which #8849 had
  fixed already.

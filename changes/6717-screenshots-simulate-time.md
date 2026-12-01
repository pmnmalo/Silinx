In detail:

- **The docs' Simulate Bench screenshots at 100 ms (#6717):** the system-try and zynq shots clicked Run 100 ms after
  Simulate Bench had run its Simulation Properties' time, 100 ms, so their registers and status read 200 ms. No Run is
  clicked now (scripts/docs-screenshots.mjs) and both images are made again. Simulate Bench itself was right; one Run
  for 100 ms reads "t = 100 ms" (UI test system-sim).

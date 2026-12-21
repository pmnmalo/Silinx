In detail:

- **The Vivado tests run every week (#9222):** Wednesday's run of the ISE workflow (`ise.yml`) runs
  `test/vivado/*.test.js` too, after the ISE tests, on the same self-hosted runner with Vivado's Docker image, one
  test file at a time, when the examples, the HDL and XDC Silinx writes for them or the tests changed in the week (and
  by hand, with the workflow's "The Vivado tests too"); a job of the ISE workflow, so the runner's guards and its
  window (#482) stay as they are. A failure is an issue, as the ISE tests'.

In short:

- **An open Coverage Report follows its test bench:** simulated again, it shows the new run, not the first one.

In detail:

- **A Coverage Report left open is of its test bench's last simulation (#11735).** Simulated again from its row, the report, its
  Refresh and its row showed the first simulation's counts. A simulation refused for its errors leaves the last one's.

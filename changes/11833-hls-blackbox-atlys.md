In detail:

- **ISE's test of the HLS modules with a blackbox expects the Atlys's one warning (#11833):** their eight switches take SW7, at
  1.8 V beside the others at 3.3 V as the board has them, so ISE says Place:838, as on three of the examples (#10539). The other
  devices still have no warning. A test without ISE finds the designs of the ISE tests whose UCF gives a bus two I/O standards.

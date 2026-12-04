In detail:

- **The oracle's end-to-end ISE test runs ISE again (#5417):** `test/ise/ise-flow.test.js` started the flow through the API's
  implement route. Since #6940 that route runs the Silinx toolchain only, so the nightly ISE run found no XST synthesis in the
  reports (`selectedDevice` undefined). It now starts ISE as the oracle's other tests do (`server/ise.js runImplementation`)
  and reads the reports, pins and bitstreams through the API as before. Tests: ise-flow (no oracle test calls the implement
  route); the ISE run itself is the nightly's.

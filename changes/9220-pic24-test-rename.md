In detail:

- **The PIC24 board's server test renamed out of the silinx-pic24 package's tests (#9220):** `test/pic24-program-server.test.js`
  (#8492) tested the IDE's server, but its name fell under the package's own tests (`test/pic24-*.test.js`), so the package's
  release test failed on it; it is now `test/program-pic24-server.test.js`.

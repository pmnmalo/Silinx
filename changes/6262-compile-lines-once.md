In detail:

- **XC16's and the Zynq PS compiler's output kept once (#6262):** `server/xc16-compile.js` and `server/zynq-ps-compile.js`
  collected each output line twice (the quiet job's log and `onLine`, which `runCommand` both calls), so a failure no
  parser knows said its last lines twice ("failed (exit code N): …"); `quiet.log` alone collects them now. The stand-ins
  (`test/fixtures/xc16-stub`, `arm-gcc-stub`) can fail that way; `test/xc16-compile-server.test.js` and
  `test/zynq-ps-compile-server.test.js` assert the message.

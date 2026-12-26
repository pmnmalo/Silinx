In detail:

- **server/ise.js in four modules (#10853):** ISE's scripts (`server/ise-scripts.js`), the build folder
  (`server/ise-build.js`) and the runs, here, in Docker or on an ssh host (`server/ise-run.js`) out of `server/ise.js`,
  which keeps the flow's job and the reports. Moved as they were: nothing changes in use.

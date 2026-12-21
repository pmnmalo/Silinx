In detail:

- **The Vivado scripts reach the ISE runner's machine with the config's ssh settings (#9226):**
  `scripts/xc7-vivado-compare.mjs`, `xc7-timing-vivado.mjs` and `zynq-pl-vivado.mjs` took only the config's ssh user and
  host (the Zynq script its identity and port too) and wrote their own ssh options. A key the config names but the ssh
  agent does not offer was refused (publickey) where ISE's builds got in. They now take their host and ssh from
  `server/ise-ssh.js`'s `scriptHost` (`batchSsh` on `sshSettingsFor`, as `check-open-flow.mjs` since #6689): the
  identity, the port and `sshArgs` reach ssh and rsync. `test/vivado-scripts-ssh.test.js` runs both comparison scripts
  against a stand-in ssh that records its arguments.

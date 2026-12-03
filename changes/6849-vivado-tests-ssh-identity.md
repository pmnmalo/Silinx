In detail:

- **The Vivado and ISE tests keep the user's ssh identity (#6849):** the configuration `test/vivado/examples.test.js`
  builds with (`vivadoExamplesConfig`), and ISE's of `test/ise/examples.test.js` and `test/ise/xise-interop.test.js`
  (`iseExamplesConfig`), wrote the host, the user and the remote folder only: ssh offered every key of the agent and the
  host refused the builds ("Too many authentication failures"). They now keep the user's `ssh.identity` (its leading `~`
  expanded, ssh being run with no shell) and `sshArgs`, and the port when the host is the configuration's
  (`userSshKeys` in `test/ise-examples-config.mjs`), read before the test replaces the user's configuration. Tests:
  ise-examples-config (fails on the old code).

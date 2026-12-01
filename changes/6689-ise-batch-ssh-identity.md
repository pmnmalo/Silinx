In detail:

- **The Quality comparison's trce and the open-flow check in SSH mode use the ISE settings' identity file (#6689):**
  `compare-ise.mjs` (its trce of Silinx's routings) and `check-open-flow.mjs` wrote ssh and rsync options of their own,
  without the ssh settings' identity file, port or extra arguments, so the ISE host refused them (`Permission denied
  (publickey…)`) where ISE's builds got in. Both now take them from the ISE runner's own (`batchSsh`, `server/ise-ssh.js`,
  on `sshParts`), with their keepalives after them; `check-open-flow.mjs` takes the configuration's when
  `SILINX_ISE_HOST` names its host. Test: ise-ssh (the arguments, rsync's `-e` as ssh receives it, both scripts through it).

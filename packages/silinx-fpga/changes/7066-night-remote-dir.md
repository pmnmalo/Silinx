In detail:

- **Night 1's remote script takes an absolute work folder (#7066):** `research/s6/night1-remote.sh`'s `RW` may be an
  absolute path, which Docker mounts as it is, for a machine whose Docker shares another folder than the home; in the
  home as before otherwise; `SILINX_ISE_SSH`, more ssh options (the machine's port and key) on every ssh and rsync.
  Tests: s6-research.
